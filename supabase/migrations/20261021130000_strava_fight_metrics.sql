begin;

-- Fights that count something other than Apple Health Steps: Strava metrics (direct Strava connection,
-- approved 20 Oct 2026) and Apple Health distance (rides, runs and walks, swims). Installed builds only
-- understand Steps, so the API sends other Fights only to clients that send X-FitFight-Client-Features:
-- fight-metrics, and build 113's direct database reads see Steps Fights only (policies below).

alter table public.fights
    add column metric_source text not null default 'apple_health',
    add column metric_aggregation text not null default 'total',
    add column sport_group text,
    -- The Strava sport_type values frozen at creation; null with sport_group 'all', which admits new types.
    add column sport_types text[],
    add column effort_distance text,
    add column manual_activities text not null default 'exclude';

alter table public.fights drop constraint fights_metric_steps_only;
-- Every term is null-safe: a CHECK that evaluates to null passes.
-- outcome_rule stays 'highest_total' for every new Fight, so old enum decoders stay safe. The ranking
-- direction comes from metric_aggregation: 'fastest' means the lowest time wins.
alter table public.fights
    add constraint fights_metric_known check (
        (metric_source = 'apple_health' and metric_aggregation = 'total'
            and sport_types is null and effort_distance is null
            and ((metric = 'steps' and sport_group is null)
                or (metric = 'distance' and sport_group is not null
                    and sport_group in ('rides', 'runs_walks', 'swims'))))
        or (metric_source = 'strava'
            and sport_group is not null
            and sport_group in (
                'rides', 'ebike_rides', 'runs', 'walks_hikes', 'swims', 'water', 'winter', 'skating',
                'gym_other', 'all'
            )
            and (sport_group = 'all') = (sport_types is null)
            and (sport_types is null or cardinality(sport_types) > 0)
            and (
                (metric_aggregation = 'total' and effort_distance is null
                    and metric in ('distance', 'moving_time', 'elevation_gain', 'activity_count', 'calories'))
                or (metric_aggregation = 'longest' and effort_distance is null
                    and metric in ('distance', 'moving_time'))
                or (metric_aggregation = 'fastest' and metric = 'best_effort' and effort_distance is not null
                    and effort_distance in ('1k', '1mile', '5k', '10k', 'half_marathon', 'marathon'))
            ))
    ),
    add constraint fights_manual_activities check (manual_activities in ('exclude', 'include'));

-- score_state is null for Steps and Apple Health distance Fights. In a Strava Fight it says whether the
-- member's total counts and is shown: 'counting' after Share, 'not_sharing' after Stop sharing,
-- 'disconnected' after a Strava disconnect, 'removed' when a counted activity left after the result.
alter table public.fight_members
    add column score_state text,
    add column garmin_sourced boolean not null default false,
    add constraint fight_members_score_state check (
        score_state is null or score_state in ('counting', 'not_sharing', 'disconnected', 'removed')
    );

-- Chart history for every metric other than Steps, in the metric's base unit. step_checkpoints stays
-- null for these Fights, so installed Steps decoders never see decimals.
-- counted_activity_ids: the Strava activities a Strava snapshot counted. After the result, a member's
-- number is removed exactly when one of the final snapshot's activities stops counting (plan D11). It is
-- never granted to the API reader.
alter table private.fight_score_snapshots
    add column metric_checkpoints jsonb,
    add column counted_activity_ids bigint[],
    add constraint fight_metric_checkpoints_array
        check (metric_checkpoints is null or jsonb_typeof(metric_checkpoints) = 'array');
grant select (metric_checkpoints) on private.fight_score_snapshots to fitfight_backend_reader;

-- Per-Fight consent to show a member's Strava total to the Fight's joined members. Append-only: the
-- latest row per (fight_id, user_id) is the current state. consent_version names the exact words shown.
create table private.strava_share_consents (
    id uuid primary key default gen_random_uuid(),
    fight_id uuid not null references public.fights (id) on delete cascade,
    user_id uuid not null references public.profiles (user_id) on delete cascade,
    action text not null,
    consent_version integer not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint strava_share_consents_action check (action in ('share', 'stop')),
    constraint strava_share_consents_version check (consent_version >= 1)
);
create index strava_share_consents_latest_idx
    on private.strava_share_consents (fight_id, user_id, created_at desc);
create index strava_share_consents_user_idx on private.strava_share_consents (user_id);
alter table private.strava_share_consents enable row level security;
revoke all on private.strava_share_consents
    from public, anon, authenticated, service_role, fitfight_backend_reader;
create trigger maintain_row_timestamps before update on private.strava_share_consents
    for each row execute function private.maintain_row_timestamps();

do $$
begin
    if exists (select from pg_roles where rolname = 'fitfight_analytics') then
        revoke all on private.strava_share_consents from fitfight_analytics;
    end if;
end
$$;

-- Finished Fights keep their rules, including the new metric columns.
create or replace function private.protect_final_fight()
returns trigger
language plpgsql
as $$
begin
    if old.state = 'final' and not private.allow_score_correction() then
        new.state := 'final';
        new.metric := old.metric;
        new.metric_definition_version := old.metric_definition_version;
        new.outcome_rule := old.outcome_rule;
        new.goal_policy := old.goal_policy;
        new.default_goal_value := old.default_goal_value;
        new.tie_rule := old.tie_rule;
        new.starts_at := old.starts_at;
        new.ends_at := old.ends_at;
        new.scoring_engine_version := old.scoring_engine_version;
        new.rules_version := old.rules_version;
        new.stake_minor := old.stake_minor;
        new.stake_kind := old.stake_kind;
        new.time_zone := old.time_zone;
        new.name := old.name;
        new.final_sync_grace_seconds := old.final_sync_grace_seconds;
        new.action_text := old.action_text;
        new.series_id := old.series_id;
        new.metric_source := old.metric_source;
        new.metric_aggregation := old.metric_aggregation;
        new.sport_group := old.sport_group;
        new.sport_types := old.sport_types;
        new.effort_distance := old.effort_distance;
        new.manual_activities := old.manual_activities;
    end if;
    return new;
end;
$$;

create or replace function private.protect_final_fight_snapshots()
returns trigger
language plpgsql
as $$
begin
    if old.is_final and not private.allow_score_correction() then
        new.value := old.value;
        new.input_hash := old.input_hash;
        new.calculation_version := old.calculation_version;
        new.cutoff_at := old.cutoff_at;
        new.is_final := true;
        new.source_id := old.source_id;
        new.step_checkpoints := old.step_checkpoints;
        new.metric_checkpoints := old.metric_checkpoints;
        new.counted_activity_ids := old.counted_activity_ids;
    end if;
    return new;
end;
$$;

-- A finalized member's Strava state changes only through an audited score correction (after-result
-- removal sets 'removed' under fitfight.allow_score_correction = on).
create or replace function private.protect_finalized_member_scores()
returns trigger
language plpgsql
as $$
begin
    if old.finalized_at is not null and not private.allow_score_correction() then
        new.current_value := old.current_value;
        new.rank := old.rank;
        new.outcome_minor := old.outcome_minor;
        new.final_value := old.final_value;
        new.finalized_at := old.finalized_at;
        new.input_revision := old.input_revision;
        new.calculation_version := old.calculation_version;
        new.scoring_engine_version := old.scoring_engine_version;
        new.selected_source_id := old.selected_source_id;
        new.source_label := old.source_label;
        new.score_state := old.score_state;
        new.garmin_sourced := old.garmin_sourced;
    end if;
    return new;
end;
$$;

create function private.fight_scores_steps(_fight_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (select 1 from public.fights where id = _fight_id and metric = 'steps');
$$;
revoke all on function private.fight_scores_steps(uuid) from public;
grant execute on function private.fight_scores_steps(uuid) to authenticated;

-- Build 113 reads with its own token. The API's reader keeps today's policies; `authenticated` gets
-- Steps-only twins, so an old build never lists a Fight it would show in steps.
alter policy fights_select_involved on public.fights to fitfight_backend_reader;
create policy fights_select_involved_steps
    on public.fights
    for select
    to authenticated
    using (
        metric = 'steps'
        and (owner_id = (select auth.uid()) or private.current_user_can_see_fight(id))
    );

alter policy fight_members_select_self_or_roster_peer on public.fight_members to fitfight_backend_reader;
create policy fight_members_select_steps
    on public.fight_members
    for select
    to authenticated
    using (
        private.fight_scores_steps(fight_id)
        and (user_id = (select auth.uid()) or private.current_user_is_roster_member(fight_id))
    );

-- Hosted staging never ran #241's edit of 20260904221828, so this policy may not exist there
-- (supabase/migration-tests/staging-fight-write-cutoff.sql). ALTER on a missing policy would abort.
do $$
begin
    if exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'fight_members'
            and policyname = 'fight_members_update_legacy_invitee'
    ) then
        execute $policy$
            alter policy fight_members_update_legacy_invitee on public.fight_members
                using (user_id = (select auth.uid()) and state = 'invited' and private.fight_scores_steps(fight_id))
                with check (
                    user_id = (select auth.uid())
                    and private.fight_scores_steps(fight_id)
                    and ((state = 'accepted' and accepted_at is not null) or state = 'declined')
                )
        $policy$;
    end if;
end
$$;

-- Apple Health steps must not reach anyone through a Fight that does not count Steps.
create or replace function private.current_user_shares_accepted_fight_day(_other uuid, _day date)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.fight_members as me
        join public.fight_members as them
            on them.fight_id = me.fight_id
        join public.fights as fight
            on fight.id = me.fight_id
        where me.user_id = auth.uid()
            and them.user_id = _other
            and me.state in ('accepted', 'deferred')
            and them.state = 'accepted'
            and fight.metric = 'steps'
            and _day >= (fight.starts_at at time zone fight.time_zone)::date
            and _day <= ((fight.ends_at - interval '1 microsecond') at time zone fight.time_zone)::date
    );
$$;

commit;
