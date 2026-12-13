-- Friends posts also stay hidden after "Hide this person" in Bugs & requests or a profile block, by either
-- person, not only after a Feed hide. The Bugs & requests hide keeps the friendship, so before this the hidden
-- friend still saw the author's friends posts, their photos and comments. Same function as
-- 20261015170000_feed_friends_audience.sql with only the friends hide check changed. No data changes.

begin;
set local lock_timeout = '5s';

create or replace function private.current_user_can_see_fight_post(_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.fight_posts as post
        where post.id = _post_id
            and (
                post.app_wide
                or (
                    post.to_friends
                    and (
                        post.author_id = (select auth.uid())
                        or (
                            exists (
                                select 1
                                from private.profile_friendships as friendship
                                where friendship.user_low = least((select auth.uid()), post.author_id)
                                    and friendship.user_high = greatest((select auth.uid()), post.author_id)
                                    and friendship.state = 'accepted'
                            )
                            and not exists (
                                select 1
                                from (
                                    select blocker_id, blocked_id from private.profile_blocks
                                    union all select blocker_id, blocked_id from private.feed_blocks
                                    union all select blocker_id, blocked_id from private.feedback_blocks
                                ) as blocked
                                where (blocked.blocker_id = post.author_id and blocked.blocked_id = (select auth.uid()))
                                    or (blocked.blocker_id = (select auth.uid()) and blocked.blocked_id = post.author_id)
                            )
                        )
                    )
                )
                or (
                    post.audience = 'main'
                    and not post.to_friends
                    and (
                        post.author_id = (select auth.uid())
                        or exists (
                            select 1
                            from public.fight_members as me
                            join public.fight_members as them
                                on them.fight_id = me.fight_id
                            join public.fights as shared
                                on shared.id = me.fight_id
                            where me.user_id = (select auth.uid())
                                and them.user_id = post.author_id
                                and me.state in ('accepted', 'deferred')
                                and them.state in ('accepted', 'deferred')
                                and shared.host_id is null
                        )
                    )
                )
                or (
                    post.audience = 'fight'
                    and (
                        private.current_user_is_roster_member(post.fight_id)
                        or exists (
                            select 1
                            from public.fights as posted
                            join public.fights as sibling
                                on sibling.series_id = posted.series_id
                            where posted.id = post.fight_id
                                and posted.series_id is not null
                                and private.current_user_is_roster_member(sibling.id)
                        )
                    )
                )
                or exists (
                    select 1
                    from public.fight_post_channels as channel
                    join public.fights as posted
                        on posted.id = channel.fight_id
                    where channel.post_id = post.id
                        and (
                            private.current_user_is_roster_member(channel.fight_id)
                            or (
                                posted.series_id is not null
                                and exists (
                                    select 1
                                    from public.fights as sibling
                                    where sibling.series_id = posted.series_id
                                        and private.current_user_is_roster_member(sibling.id)
                                )
                            )
                        )
                )
            )
    );
$$;

commit;
