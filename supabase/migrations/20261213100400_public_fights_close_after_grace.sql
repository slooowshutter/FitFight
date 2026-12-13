-- Public fights always close 24 hours after the end (Marc, 13 Dec 2026). Strangers join them, and
-- one who stops syncing below first place held the result forever. 20261016140000 turned the
-- 24-hour ending off for every open fight people made, public ones included. Private fights and
-- friend rounds keep waiting for everyone.

-- Every open round of a public series, older rounds still waiting included. The closer reads the
-- setting on its next tick, so a public fight already more than 24 hours past its end finalizes
-- then with everyone's last synced totals, and the usual results notifications.
begin;

set local lock_timeout = '5s';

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
