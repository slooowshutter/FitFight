begin;
select plan(94);

select has_schema('private', 'private schema exists');
select has_table('public', 'profiles', 'profiles exists');
select has_table('public', 'friendships', 'friendships exists');
select has_table('public', 'fights', 'fights exists');
select has_table('public', 'fight_members', 'fight_members exists');
select has_table('public', 'fight_invites', 'fight_invites exists');
select has_table('public', 'fight_series', 'fight_series exists');
select has_table('public', 'fight_series_members', 'fight_series_members exists');
select has_table('private', 'fight_join_attempts', 'join attempts stay private');
select has_table('public', 'data_sources', 'data_sources exists');
select has_table('public', 'step_days', 'step_days exists');
select has_table('private', 'metric_observations', 'observations stay private');
select has_table(
    'private',
    'healthkit_sync_diagnostics',
    'latest HealthKit diagnostics stay private'
);
select has_table(
    'private',
    'healthkit_activity_days',
    'collected Apple Health activity days stay private'
);
select has_table(
    'private',
    'healthkit_workouts',
    'collected Apple Health workouts stay private'
);
select has_table('public', 'feedback_posts', 'feedback posts exist');
select has_table('public', 'feedback_votes', 'feedback votes exist');
select has_table('public', 'feedback_comments', 'feedback comments exist');
select has_table('public', 'feedback_post_media', 'feedback post media exist');

select ok(
    (select relrowsecurity from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = 'profiles'),
    'profiles has RLS'
);
select ok(
    (select relrowsecurity from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = 'fights'),
    'fights has RLS'
);
select ok(
    (select relrowsecurity from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = 'fight_members'),
    'fight_members has RLS'
);
select ok(
    (select relrowsecurity from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = 'data_sources'),
    'data_sources has RLS'
);
select ok(
    (select relrowsecurity from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'private' and c.relname = 'metric_observations'),
    'metric_observations has RLS'
);
select ok(
    (select relrowsecurity from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = 'step_days'),
    'step_days has RLS'
);

select is(
    has_table_privilege('anon', 'public.fights', 'SELECT'),
    false,
    'anon cannot read fights'
);
select is(
    has_table_privilege('anon', 'private.metric_observations', 'SELECT'),
    false,
    'anon cannot read observations'
);
select is(
    has_table_privilege('authenticated', 'private.metric_observations', 'SELECT'),
    false,
    'authenticated cannot read observations'
);
select is(
    has_table_privilege('anon', 'private.healthkit_sync_diagnostics', 'SELECT'),
    false,
    'anon cannot read HealthKit diagnostics'
);
select is(
    has_table_privilege('authenticated', 'private.healthkit_sync_diagnostics', 'SELECT'),
    false,
    'authenticated clients cannot read HealthKit diagnostics'
);
select ok(
    (select relrowsecurity from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'private' and c.relname = 'healthkit_activity_days'),
    'healthkit_activity_days has RLS'
);
select ok(
    (select relrowsecurity from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'private' and c.relname = 'healthkit_workouts'),
    'healthkit_workouts has RLS'
);
select is(
    has_table_privilege('anon', 'private.healthkit_activity_days', 'SELECT'),
    false,
    'anon cannot read collected Apple Health activity'
);
select is(
    has_table_privilege('authenticated', 'private.healthkit_activity_days', 'SELECT'),
    false,
    'authenticated clients cannot read collected Apple Health activity'
);
select is(
    has_table_privilege('anon', 'private.healthkit_workouts', 'SELECT'),
    false,
    'anon cannot read collected Apple Health workouts'
);
select is(
    has_table_privilege('authenticated', 'private.healthkit_workouts', 'SELECT'),
    false,
    'authenticated clients cannot read collected Apple Health workouts'
);
select has_table(
    'private',
    'server_error_logs',
    'API failure traces stay private'
);
select ok(
    (select relrowsecurity from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'private' and c.relname = 'server_error_logs'),
    'server_error_logs has RLS'
);
select is(
    has_table_privilege('anon', 'private.server_error_logs', 'SELECT'),
    false,
    'anon cannot read server error logs'
);
select is(
    has_table_privilege('authenticated', 'private.server_error_logs', 'SELECT'),
    false,
    'authenticated clients cannot read server error logs'
);
select is(
    has_table_privilege('anon', 'private.server_error_logs', 'INSERT'),
    false,
    'anon cannot write server error logs'
);
select is(
    has_table_privilege('authenticated', 'private.server_error_logs', 'INSERT'),
    false,
    'authenticated clients cannot write server error logs'
);
select ok(
    (select relrowsecurity from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = 'feedback_posts'),
    'feedback_posts has RLS'
);
select ok(
    (select relrowsecurity from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = 'feedback_votes'),
    'feedback_votes has RLS'
);
select ok(
    (select relrowsecurity from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = 'feedback_comments'),
    'feedback_comments has RLS'
);
select ok(
    (select relrowsecurity from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = 'feedback_post_media'),
    'feedback_post_media has RLS'
);
select is(
    has_table_privilege('authenticated', 'public.feedback_posts', 'SELECT'),
    true,
    'signed-in users can read feedback posts'
);
select is(
    has_table_privilege('authenticated', 'public.feedback_posts', 'INSERT'),
    false,
    'clients cannot insert feedback posts'
);
select is(
    has_table_privilege('authenticated', 'public.feedback_comments', 'SELECT'),
    true,
    'signed-in users can read feedback comments'
);
select is(
    has_table_privilege('authenticated', 'public.feedback_comments', 'INSERT'),
    false,
    'clients cannot insert feedback comments'
);
select is(
    has_table_privilege('authenticated', 'public.feedback_post_media', 'SELECT'),
    true,
    'signed-in users can read feedback attachments'
);
select is(
    has_table_privilege('authenticated', 'public.feedback_post_media', 'INSERT'),
    false,
    'clients cannot insert feedback attachments'
);
select is(
    has_table_privilege('authenticated', 'public.feedback_votes', 'SELECT'),
    false,
    'clients cannot read feedback votes'
);
select is(
    has_table_privilege('anon', 'public.feedback_posts', 'SELECT'),
    false,
    'anonymous clients cannot read feedback posts'
);
select is(
    has_table_privilege('authenticated', 'public.fights', 'INSERT'),
    false,
    'clients cannot insert fights directly'
);
select is(
    has_table_privilege('authenticated', 'public.fights', 'UPDATE'),
    false,
    'clients cannot update server-owned fights'
);
select is(
    has_table_privilege('authenticated', 'public.fight_members', 'UPDATE'),
    false,
    'clients cannot update membership or scores directly'
);
select is(
    has_table_privilege('authenticated', 'public.data_sources', 'INSERT'),
    false,
    'clients cannot insert data sources directly'
);
select is(
    has_column_privilege('authenticated', 'public.profiles', 'handle', 'UPDATE'),
    true,
    'users can set their handle'
);
select is(
    has_table_privilege('authenticated', 'private.metric_observations', 'INSERT'),
    false,
    'authenticated still cannot write private observations'
);
select is(
    has_column_privilege('authenticated', 'public.fight_invites', 'token_hash', 'SELECT'),
    false,
    'clients cannot read invite token hashes'
);
select is(
    has_table_privilege('authenticated', 'public.fight_series', 'INSERT'),
    false,
    'clients cannot insert fight series'
);
select is(
    has_table_privilege('authenticated', 'private.fight_join_attempts', 'SELECT'),
    false,
    'authenticated cannot read join attempts'
);
select is(
    has_table_privilege('anon', 'public.fight_series', 'SELECT'),
    false,
    'anon cannot read fight series'
);
select is(
    has_column_privilege('authenticated', 'public.profiles', 'display_name', 'UPDATE'),
    true,
    'users can update their display name'
);

select ok(
    exists (
        select 1 from information_schema.columns
        where table_schema = 'public'
            and table_name = 'fight_members'
            and column_name = 'last_synced_at'
    ),
    'fight_members stores last sync time'
);
select ok(
    exists (
        select 1 from information_schema.columns
        where table_schema = 'public'
            and table_name = 'fight_members'
            and column_name = 'final_steps_complete'
    ),
    'fight_members exposes Fight-scoped final Steps completeness'
);
select is(
    (
        select column_default
        from information_schema.columns
        where table_schema = 'public'
            and table_name = 'fight_members'
            and column_name = 'final_steps_complete'
    ),
    'false',
    'final Steps completeness defaults to false'
);

select ok(
    exists (select 1 from pg_constraint where conname = 'fights_metric_known')
        and not exists (select 1 from pg_constraint where conname = 'fights_metric_steps_only'),
    'fights count Steps or a known Apple Health distance or Strava metric'
);
select ok(
    exists (
        select 1 from pg_indexes
        where schemaname = 'public'
            and indexname = 'fights_series_starts_at_idx'
    ),
    'recurring fights are unique per series window'
);
select is(
    (
        select is_nullable
        from information_schema.columns
        where table_schema = 'public'
            and table_name = 'fight_series'
            and column_name = 'join_code'
    ),
    'NO',
    'every fight series has a join code'
);
select ok(
    exists (select 1 from pg_constraint where conname = 'metric_observations_metric_steps_only'),
    'observations are locked to steps'
);

select ok(
    to_regprocedure('public.delete_own_account()') is null,
    'account deletion is not exposed as an RPC'
);
select is(
    has_table_privilege('anon', 'private.provider_uploads', 'SELECT'),
    false,
    'anon cannot read provider uploads'
);
select is(
    has_table_privilege('authenticated', 'private.provider_uploads', 'SELECT'),
    false,
    'authenticated clients cannot read provider uploads'
);
select is(
    (select file_size_limit from storage.buckets where id = 'provider-inbox'),
    536870912::bigint,
    'provider inbox accepts large HealthKit archives'
);

-- Strava connection and Fights that count other metrics (20261021120000, 20261021130000).
select is(
    (
        select count(*)::integer from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'private' and c.relkind = 'r' and c.relrowsecurity
            and c.relname in (
                'strava_connections', 'strava_records', 'strava_activities', 'strava_webhook_events',
                'strava_app_state', 'strava_share_consents'
            )
    ),
    6,
    'every Strava table exists with RLS'
);
select is(
    (
        select count(*)::integer from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        cross join (values ('anon'), ('authenticated'), ('service_role'), ('fitfight_backend_reader'))
            as reader(role_name)
        where n.nspname = 'private' and c.relkind = 'r' and c.relname like 'strava\_%'
            and (has_table_privilege(reader.role_name, c.oid, 'SELECT,INSERT,UPDATE,DELETE')
                or has_any_column_privilege(reader.role_name, c.oid, 'SELECT,INSERT,UPDATE'))
    ),
    0,
    'clients, the Data API and the API reader cannot touch any Strava table'
);
select ok(
    not exists (select from pg_roles where rolname = 'fitfight_analytics')
        or not has_table_privilege('fitfight_analytics', 'private.strava_records', 'SELECT'),
    'the analytics role, where it exists, cannot read Strava records'
);
select is(
    (select count(*)::integer from private.strava_app_state),
    1,
    'Strava app state is one row'
);
select ok(
    has_column_privilege('fitfight_backend_reader', 'private.fight_score_snapshots', 'metric_checkpoints', 'SELECT'),
    'the API reader can read metric chart history'
);

insert into auth.users (id) values
    ('92000000-0000-4000-8000-000000000001'),
    ('92000000-0000-4000-8000-000000000002'),
    ('92000000-0000-4000-8000-000000000003');
insert into public.fights (
    id, owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy
) values (
    '92000000-0000-4000-8000-0000000000a1', '92000000-0000-4000-8000-000000000001', 'Steps', 'live',
    now() - interval '1 day', now() + interval '6 days', 'UTC', 'highest_total', 'shared'
);
select lives_ok(
    $$ insert into public.fights (
              id, owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy,
              metric, metric_source, metric_aggregation, sport_group, sport_types
          ) values (
              '92000000-0000-4000-8000-0000000000a2', '92000000-0000-4000-8000-000000000002',
              'Ride distance', 'live', now() - interval '1 day', now() + interval '6 days', 'UTC',
              'highest_total', 'shared', 'distance', 'strava', 'total', 'rides', '{Ride,GravelRide}'
          ) $$,
    'a Strava ride distance Fight is a known metric'
);
select lives_ok(
    $$ insert into public.fights (
              id, owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy,
              metric, sport_group
          ) values (
              '92000000-0000-4000-8000-0000000000a3', '92000000-0000-4000-8000-000000000002',
              'Ride distance', 'live', now() - interval '1 day', now() + interval '6 days', 'UTC',
              'highest_total', 'shared', 'distance', 'rides'
          ) $$,
    'an Apple Health ride distance Fight is a known metric'
);
select throws_ok(
    $$ insert into public.fights (
              owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy,
              metric, metric_source, metric_aggregation, sport_group
          ) values (
              '92000000-0000-4000-8000-000000000002', 'Fastest ride', 'live', now(), now() + interval '6 days',
              'UTC', 'highest_total', 'shared', 'distance', 'strava', 'fastest', 'all'
          ) $$,
    '23514',
    null,
    'a Strava Fight cannot pair fastest with distance'
);
select throws_ok(
    $$ insert into public.fights (
              owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy,
              metric, metric_source, metric_aggregation, sport_group, sport_types
          ) values (
              '92000000-0000-4000-8000-000000000002', 'Fastest run', 'live', now(), now() + interval '6 days',
              'UTC', 'highest_total', 'shared', 'best_effort', 'strava', 'fastest', 'runs', '{Run}'
          ) $$,
    '23514',
    null,
    'a fastest Fight names its distance'
);
select throws_ok(
    $$ insert into public.fights (
              owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy,
              metric, metric_source, sport_group, sport_types
          ) values (
              '92000000-0000-4000-8000-000000000002', 'Rides', 'live', now(), now() + interval '6 days',
              'UTC', 'highest_total', 'shared', 'distance', 'strava', 'all', '{Ride}'
          ) $$,
    '23514',
    null,
    'All sports keeps no frozen sport list, so new Strava types join on their own'
);
select throws_ok(
    $$ insert into public.fights (
              owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy, metric
          ) values (
              '92000000-0000-4000-8000-000000000002', 'Distance', 'live', now(), now() + interval '6 days',
              'UTC', 'highest_total', 'shared', 'distance'
          ) $$,
    '23514',
    null,
    'an Apple Health distance Fight names its sport'
);

insert into public.fight_members (fight_id, user_id, state, score_state) values
    ('92000000-0000-4000-8000-0000000000a1', '92000000-0000-4000-8000-000000000001', 'accepted', null),
    ('92000000-0000-4000-8000-0000000000a2', '92000000-0000-4000-8000-000000000002', 'accepted', 'counting'),
    ('92000000-0000-4000-8000-0000000000a2', '92000000-0000-4000-8000-000000000003', 'accepted', 'counting'),
    ('92000000-0000-4000-8000-0000000000a3', '92000000-0000-4000-8000-000000000002', 'accepted', null),
    ('92000000-0000-4000-8000-0000000000a3', '92000000-0000-4000-8000-000000000003', 'accepted', null);
select throws_ok(
    $$ update public.fight_members set score_state = 'paused'
          where fight_id = '92000000-0000-4000-8000-0000000000a2'
              and user_id = '92000000-0000-4000-8000-000000000003' $$,
    '23514',
    null,
    'a member score state is one of the known values'
);
insert into public.step_days (user_id, day, steps) values
    ('92000000-0000-4000-8000-000000000003', current_date, 4000);

set local request.jwt.claims = '{"sub":"92000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local request.jwt.claim.sub = '92000000-0000-4000-8000-000000000002';
set local role authenticated;
select is(
    (select count(*)::integer from public.fights),
    0,
    'build 113 reads no Fight that counts something other than Steps'
);
select is(
    (select count(*)::integer from public.fight_members),
    0,
    'build 113 reads no lineup of a Fight that counts something other than Steps'
);
select is(
    (select count(*)::integer from public.step_days where user_id = '92000000-0000-4000-8000-000000000003'),
    0,
    'Apple Health steps never reach a member through a Fight that does not count Steps'
);
reset role;

set local request.jwt.claims = '{"sub":"92000000-0000-4000-8000-000000000001","role":"authenticated"}';
set local request.jwt.claim.sub = '92000000-0000-4000-8000-000000000001';
set local role authenticated;
select is(
    (select count(*)::integer from public.fights),
    1,
    'build 113 still reads its Steps Fights'
);
reset role;

set local request.jwt.claims = '{"sub":"92000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local request.jwt.claim.sub = '92000000-0000-4000-8000-000000000002';
set local role fitfight_backend_reader;
-- pgTAP is not visible to the reader role, so record the count and assert it as postgres.
select set_config('fitfight.test_reader_lineup', (select count(*) from public.fight_members)::text, true);
reset role;
select is(
    current_setting('fitfight.test_reader_lineup')::integer,
    4,
    'the API reader still reads every lineup the caller races in'
);

update public.fights set state = 'final' where id = '92000000-0000-4000-8000-0000000000a2';
update public.fights set sport_types = '{Ride}', manual_activities = 'include'
    where id = '92000000-0000-4000-8000-0000000000a2';
select is(
    (
        select (sport_types, manual_activities)::text from public.fights
        where id = '92000000-0000-4000-8000-0000000000a2'
    ),
    '("{Ride,GravelRide}",exclude)',
    'a finished Fight keeps its metric rules'
);

select * from finish();
rollback;
