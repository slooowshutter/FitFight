-- Public fights close no later than 24 hours after the end. Strangers join them, and
-- one who stops syncing below first place held the result forever. 20261016140000 turned the
-- 24-hour ending off for every open fight people made, public ones included. Private fights and
-- friend rounds keep waiting for everyone.

-- Every open round of a public series, older rounds still waiting included. The closer reads the
-- setting on its next tick, so a public fight already more than 24 hours past its end finalizes
-- then with everyone's last synced totals, and the usual results notifications.
begin;

set local lock_timeout = '5s';

-- Old servers still insert false during rollout. A new public round can also inherit
-- false from the last private round, whose final result must stay untouched.
create function private.enforce_public_round_deadline()
returns trigger language plpgsql set search_path = '' as $$
declare
    is_public boolean;
begin
    select visibility = 'joinable' into is_public
    from public.fight_series where id = new.series_id for share;
    if is_public then
        new.closes_after_grace := true;
    end if;
    return new;
end;
$$;

revoke execute on function private.enforce_public_round_deadline() from public;
create trigger enforce_public_round_deadline
    before insert or update of closes_after_grace, series_id on public.fights
    for each row when (new.series_id is not null and not new.closes_after_grace
        and new.state not in ('final', 'cancelled'))
    execute function private.enforce_public_round_deadline();

create function private.apply_public_series_deadline()
returns trigger language plpgsql set search_path = '' as $$
begin
    update public.fights set closes_after_grace = true
    where series_id = new.id and not closes_after_grace and state not in ('final', 'cancelled');
    return new;
end;
$$;

revoke execute on function private.apply_public_series_deadline() from public;
create trigger apply_public_series_deadline
    after update of visibility on public.fight_series
    for each row when (new.visibility = 'joinable' and old.visibility <> new.visibility)
    execute function private.apply_public_series_deadline();

-- The update changes a setting, not a result: no broadcasts, history or timestamps.
set local session_replication_role = replica;

update public.fights as fight
set closes_after_grace = true
where not fight.closes_after_grace
    and fight.state in ('draft', 'inviting', 'scheduled', 'live', 'awaiting_final_sync')
    and exists (
        select 1 from public.fight_series as series
        where series.id = fight.series_id and series.visibility = 'joinable'
    );

set local session_replication_role = origin;

commit;
