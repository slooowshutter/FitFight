-- A friend round shares daily Steps only while it is not cancelled, the pair are still friends and
-- neither has blocked the other: the rounds GET /api/v1/fights lists for friends. Unfriending and
-- every block only cancel the live round and leave both members accepted, so without this a former
-- friend could read the other's days straight from the database. Group fights keep sharing with
-- every accepted racer, blocked or not, as the app shows them.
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
            and _day >= (fight.starts_at at time zone fight.time_zone)::date
            and _day <= ((fight.ends_at - interval '1 microsecond') at time zone fight.time_zone)::date
            and (
                not fight.friends
                or (
                    fight.state <> 'cancelled'
                    and exists (
                        select 1
                        from private.profile_friendships as friendship
                        where friendship.user_low = least(auth.uid(), _other)
                            and friendship.user_high = greatest(auth.uid(), _other)
                            and friendship.state = 'accepted'
                    )
                    and not exists (
                        select 1
                        from (
                            select blocker_id, blocked_id from private.profile_blocks
                            union all select blocker_id, blocked_id from private.feed_blocks
                            union all select blocker_id, blocked_id from private.feedback_blocks
                        ) as blocks
                        where (blocks.blocker_id = auth.uid() and blocks.blocked_id = _other)
                            or (blocks.blocker_id = _other and blocks.blocked_id = auth.uid())
                    )
                )
            )
    );
$$;
