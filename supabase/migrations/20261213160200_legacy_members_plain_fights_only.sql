-- App Store build 113 (1.0.0) still adds and accepts members straight in the database where
-- these rules remain (production). Keep its adds to its own kind of fight: never a friend
-- round, a Fight Marc round, or a round of a repeating series the server makes. Without this,
-- the owner of a friend round could add a second account of theirs and read the friend's steps.
-- Staging already dropped both rules, so each change only runs where its rule still exists.
-- The series check is positive, so a series hidden by row security refuses the add.
do $$
begin
    if exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'fight_members'
            and policyname = 'fight_members_insert_legacy_owner'
    ) then
        alter policy fight_members_insert_legacy_owner on public.fight_members
            with check (
                ((user_id = (select auth.uid()) and state = 'accepted' and accepted_at is not null)
                    or (user_id <> (select auth.uid()) and state = 'invited' and accepted_at is null))
                and exists (
                    select 1 from public.fights as fight
                    where fight.id = fight_id and fight.owner_id = (select auth.uid())
                        and fight.state = 'live' and fight.ends_at > now()
                        and not fight.friends and fight.host_id is null
                        and (fight.series_id is null or exists (
                            select 1 from public.fight_series as series
                            where series.id = fight.series_id and not series.recurring
                        ))
                )
            );
    end if;

    -- An invite planted in a friend or Fight Marc round before this change cannot be accepted.
    -- The server never leaves invites there. It does in ordinary repeating fights, and build 113
    -- still accepts those.
    if exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'fight_members'
            and policyname = 'fight_members_update_legacy_invitee'
    ) then
        alter policy fight_members_update_legacy_invitee on public.fight_members
            using (
                user_id = (select auth.uid()) and state = 'invited'
                and exists (
                    select 1 from public.fights as fight
                    where fight.id = fight_id and not fight.friends and fight.host_id is null
                )
            );
    end if;
end;
$$;
