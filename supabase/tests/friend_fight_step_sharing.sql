begin;
select plan(14);

-- Alex (1111) races friend rounds with Jo (2222), Kim (3333), Fay (4444), Lee (5555) and
-- Sam (6666), and a group fight with Pat (7777). Each block or unfriend below runs the same SQL
-- as blockProfile, blockFeedAuthor, blockFeedbackAuthor and changeFriendship.
insert into auth.users (id) values
    ('11111111-1111-4111-8111-111111111111'),
    ('22222222-2222-4222-8222-222222222222'),
    ('33333333-3333-4333-8333-333333333333'),
    ('44444444-4444-4444-8444-444444444444'),
    ('55555555-5555-4555-8555-555555555555'),
    ('66666666-6666-4666-8666-666666666666'),
    ('77777777-7777-4777-8777-777777777777');

insert into private.profile_friendships (user_low, user_high, requester_id, state, accepted_at)
select '11111111-1111-4111-8111-111111111111', friend, friend, 'accepted', now()
from unnest(array[
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333333',
    '44444444-4444-4444-8444-444444444444',
    '55555555-5555-4555-8555-555555555555',
    '66666666-6666-4666-8666-666666666666'
]::uuid[]) as friend;

create function pg_temp.round(round_id uuid, other uuid, month date, round_state public.fight_state, is_friends boolean)
returns void
language sql
as $$
    insert into public.fights (
        id, owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy, friends
    ) values (
        round_id, other, 'Steps', round_state, month::timestamp at time zone 'UTC',
        (month + interval '1 month')::timestamp at time zone 'UTC', 'UTC', 'highest_total', 'shared', is_friends
    );
    insert into public.fight_members (fight_id, user_id, state) values
        (round_id, '11111111-1111-4111-8111-111111111111', 'accepted'),
        (round_id, other, 'accepted');
$$;

-- October is live for every friend. Jo and Lee also have a final September round.
select pg_temp.round('a0000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', '2026-10-01', 'live', true);
select pg_temp.round('a0000000-0000-4000-8000-000000000003', '33333333-3333-4333-8333-333333333333', '2026-10-01', 'live', true);
select pg_temp.round('a0000000-0000-4000-8000-000000000004', '44444444-4444-4444-8444-444444444444', '2026-10-01', 'live', true);
select pg_temp.round('a0000000-0000-4000-8000-000000000005', '55555555-5555-4555-8555-555555555555', '2026-10-01', 'live', true);
select pg_temp.round('a0000000-0000-4000-8000-000000000006', '66666666-6666-4666-8666-666666666666', '2026-10-01', 'live', true);
select pg_temp.round('b0000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', '2026-09-01', 'final', true);
select pg_temp.round('b0000000-0000-4000-8000-000000000005', '55555555-5555-4555-8555-555555555555', '2026-09-01', 'final', true);
select pg_temp.round('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '77777777-7777-4777-8777-777777777777', '2026-10-01', 'live', false);

insert into public.data_sources (id, user_id, provider, source_label, connection_route) values
    ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '11111111-1111-4111-8111-111111111111', 'apple_health', 'Apple Health', 'healthkit');

insert into public.step_days (user_id, day, steps) values
    ('11111111-1111-4111-8111-111111111111', '2026-09-15', 9000),
    ('11111111-1111-4111-8111-111111111111', '2026-10-17', 8000),
    ('11111111-1111-4111-8111-111111111111', '2026-10-24', 7000),
    ('33333333-3333-4333-8333-333333333333', '2026-10-17', 6000);

insert into public.metric_days (
    user_id, source_id, metric, day, value, unit, input_hash, normalization_version, calculation_version
)
select '11111111-1111-4111-8111-111111111111', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'steps', day, 1000, 'steps',
    repeat('a', 64), 1, 1
from unnest(array['2026-09-15', '2026-10-17', '2026-10-24']::date[]) as day;

create function pg_temp.as_user(uid uuid)
returns void
language plpgsql
as $$
begin
    perform set_config(
        'request.jwt.claims',
        json_build_object('sub', uid::text, 'role', 'authenticated')::text,
        true
    );
    perform set_config('request.jwt.claim.sub', uid::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
end;
$$;

-- The days of `owner` (Alex unless given) that `reader` reads from step_days or metric_days.
-- pgTAP stays outside the role switch, because the server reader cannot use its schema.
create function pg_temp.read_days(
    reader text,
    source text,
    owner uuid default '11111111-1111-4111-8111-111111111111'
)
returns text
language plpgsql
as $$
declare
    days text;
begin
    execute format('set local role %I', reader);
    execute format(
        'select string_agg(day::text, '','' order by day) from public.%I where user_id = %L',
        source,
        owner
    ) into days;
    reset role;
    return days;
end;
$$;

select pg_temp.as_user('22222222-2222-4222-8222-222222222222');
select is(
    pg_temp.read_days('authenticated', 'step_days'),
    '2026-09-15,2026-10-17,2026-10-24',
    'a friend reads every day of their rounds'
);

-- Jo: blockProfile deletes the friendship, blocks, and cancels the live round.
delete from private.profile_friendships
where user_low = '11111111-1111-4111-8111-111111111111' and user_high = '22222222-2222-4222-8222-222222222222';
insert into private.profile_blocks (blocker_id, blocked_id) values
    ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222');
-- Kim: blockFeedAuthor keeps the friendship.
insert into private.feed_blocks (blocker_id, blocked_id) values
    ('11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333');
-- Fay blocks Alex in Bugs & requests.
insert into private.feedback_blocks (blocker_id, blocked_id) values
    ('44444444-4444-4444-8444-444444444444', '11111111-1111-4111-8111-111111111111');
-- Lee: a plain unfriend.
delete from private.profile_friendships
where user_low = '11111111-1111-4111-8111-111111111111' and user_high = '55555555-5555-4555-8555-555555555555';
-- endFriendFight for each of them.
update public.fights set state = 'cancelled'
where friends and state = 'live' and id in (
    'a0000000-0000-4000-8000-000000000002',
    'a0000000-0000-4000-8000-000000000003',
    'a0000000-0000-4000-8000-000000000004',
    'a0000000-0000-4000-8000-000000000005'
);
-- Pat, met only in the group fight, is blocked too.
insert into private.profile_blocks (blocker_id, blocked_id) values
    ('11111111-1111-4111-8111-111111111111', '77777777-7777-4777-8777-777777777777');

select pg_temp.as_user('22222222-2222-4222-8222-222222222222');
select is(pg_temp.read_days('authenticated', 'step_days'), null, 'a blocked friend reads no Steps days');
select is(pg_temp.read_days('authenticated', 'metric_days'), null, 'nor metric days');
select is(pg_temp.read_days('fitfight_backend_reader', 'step_days'), null, 'nor does the server reader for them');

select pg_temp.as_user('33333333-3333-4333-8333-333333333333');
select is(pg_temp.read_days('authenticated', 'step_days'), null, 'a friend hidden on the Feed reads no days');

select pg_temp.as_user('44444444-4444-4444-8444-444444444444');
select is(pg_temp.read_days('authenticated', 'step_days'), null, 'a friend who blocked in Bugs & requests reads none');

select pg_temp.as_user('55555555-5555-4555-8555-555555555555');
select is(
    pg_temp.read_days('authenticated', 'step_days'),
    null,
    'an unfriended friend reads no days, not even from a final round'
);

select pg_temp.as_user('66666666-6666-4666-8666-666666666666');
select is(
    pg_temp.read_days('authenticated', 'step_days'),
    '2026-10-17,2026-10-24',
    'a current friend still reads the live round'
);
select is(pg_temp.read_days('authenticated', 'metric_days'), '2026-10-17,2026-10-24', 'and its metric days');
select is(
    pg_temp.read_days('fitfight_backend_reader', 'step_days'),
    '2026-10-17,2026-10-24',
    'and so does the server reader for them'
);

select pg_temp.as_user('77777777-7777-4777-8777-777777777777');
select is(
    pg_temp.read_days('authenticated', 'step_days'),
    '2026-10-17,2026-10-24',
    'a blocked racer still reads the group fight days'
);

select pg_temp.as_user('11111111-1111-4111-8111-111111111111');
select is(
    pg_temp.read_days('authenticated', 'step_days', '33333333-3333-4333-8333-333333333333'),
    null,
    'the blocker no longer reads the hidden friend either'
);

-- Lee refriends. The cancelled round stays hidden until ensureFriendFights reopens it.
insert into private.profile_friendships (user_low, user_high, requester_id, state, accepted_at) values (
    '11111111-1111-4111-8111-111111111111',
    '55555555-5555-4555-8555-555555555555',
    '55555555-5555-4555-8555-555555555555',
    'accepted',
    now()
);
select pg_temp.as_user('55555555-5555-4555-8555-555555555555');
select is(
    pg_temp.read_days('authenticated', 'step_days'),
    '2026-09-15',
    'a refriended friend reads the final round but not the cancelled one'
);
update public.fights set state = 'live' where id = 'a0000000-0000-4000-8000-000000000005';
select is(
    pg_temp.read_days('authenticated', 'step_days'),
    '2026-09-15,2026-10-17,2026-10-24',
    'and the reopened round once it is live again'
);

select * from finish();
rollback;
