begin;

-- The direct Strava connection, approved 20 Oct 2026 (docs/backend.md#strava). Strava data never enters
-- private.activity_raw or private.activity_metrics: it lives only in these private.strava_* tables, which
-- only the backend reads. FitFight keeps every row (Marc, 21 Oct 2026): a disconnect clears the tokens and
-- keeps the data, and an activity deleted on Strava is marked removed, never deleted. Account deletion
-- removes these rows by cascade, as it does every other row the person owns.

-- One Strava login per person. Tokens are one AES-256-GCM sealed JSON object (access and refresh token),
-- keyed by STRAVA_TOKEN_ENCRYPTION_KEY, as in private.whoop_connections.
create table private.strava_connections (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null unique references public.profiles (user_id) on delete cascade,
    source_id uuid references public.data_sources (id) on delete set null,
    strava_athlete_id bigint unique,
    oauth_state text unique,
    oauth_state_expires_at timestamptz,
    tokens_ciphertext text,
    tokens_iv text,
    tokens_tag text,
    access_token_expires_at timestamptz,
    granted_scopes text[] not null default '{}',
    connected_at timestamptz,
    -- Next /athlete/activities page of the first history listing; null when not listing.
    history_page integer,
    history_listed_at timestamptz,
    profile_refreshed_at timestamptz,
    last_synced_at timestamptz,
    -- An error code only, never a Strava response body.
    last_error text,
    disconnected_at timestamptz,
    disconnect_reason text,
    -- The sealed tokens stay only until Strava's /oauth/revoke succeeds after a user disconnect.
    revoke_pending boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint strava_connections_tokens check (
        (tokens_ciphertext is null) = (tokens_iv is null)
        and (tokens_iv is null) = (tokens_tag is null)
        and (tokens_ciphertext is null) = (access_token_expires_at is null)
    ),
    constraint strava_connections_revoke_needs_tokens check (not revoke_pending or tokens_ciphertext is not null),
    constraint strava_connections_history_page check (history_page is null or history_page >= 1),
    constraint strava_connections_disconnect check (
        (disconnected_at is null) = (disconnect_reason is null)
        and (disconnect_reason is null or disconnect_reason in (
            'user_disconnect', 'strava_deauthorized', 'refresh_refused', 'moved_to_another_account'
        ))
    )
);

-- Raw records: everything FitFight pulls, scrubbed of GPS, home location and other athletes before hashing.
-- One row per distinct payload. An identical re-fetch updates fetched_at. A changed payload supersedes the
-- current row first, then inserts the new one; a payload that returns to an earlier version clears that
-- row's superseded_at instead.
create table private.strava_records (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles (user_id) on delete cascade,
    source_id uuid not null references public.data_sources (id) on delete cascade,
    record_type text not null,
    record_key text not null,
    strava_activity_id bigint,
    payload jsonb not null,
    payload_hash text not null,
    fetched_at timestamptz not null,
    superseded_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint strava_records_type check (record_type in (
        'athlete', 'athlete_stats', 'athlete_zones', 'athlete_clubs', 'gear', 'routes_list',
        'starred_segments_list', 'activity_summary', 'activity_detail', 'activity_zones', 'activity_streams'
    )),
    constraint strava_records_key check (length(record_key) between 1 and 200),
    constraint strava_records_hash check (payload_hash ~ '^[0-9a-f]{64}$'),
    constraint strava_records_activity check (
        (record_type in ('activity_summary', 'activity_detail', 'activity_zones', 'activity_streams'))
            = (strava_activity_id is not null)
    ),
    constraint strava_records_unique unique (source_id, record_type, record_key, payload_hash)
);
create unique index strava_records_current
    on private.strava_records (source_id, record_type, record_key) where superseded_at is null;
create index strava_records_activity_idx on private.strava_records (strava_activity_id);
create index strava_records_fetched_at_idx on private.strava_records (fetched_at);
create index strava_records_user_idx on private.strava_records (user_id);

-- Normalized current state of each activity: the scoring input and the fetch ledger.
create table private.strava_activities (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles (user_id) on delete cascade,
    source_id uuid not null references public.data_sources (id) on delete cascade,
    strava_activity_id bigint not null,
    -- The owner's view only. Never shown to anyone else.
    name text,
    -- Strava's raw sport_type string. New Strava types arrive without a migration.
    sport_type text not null,
    start_date timestamptz not null,
    start_date_local timestamp not null,
    -- IANA name parsed from Strava's "(GMT-08:00) America/Los_Angeles".
    time_zone text,
    distance_m numeric not null default 0,
    moving_time_s integer not null default 0,
    elapsed_time_s integer not null default 0,
    elevation_gain_m numeric not null default 0,
    calories numeric,
    kilojoules numeric,
    -- Stats the athlete hid on Strava, for example calories or pace. Hidden stats never count.
    hidden_stats text[] not null default '{}',
    -- Seconds per standard distance: 1k, 1mile, 5k, 10k, half_marathon, marathon.
    best_efforts jsonb not null default '{}',
    manual boolean not null,
    flagged boolean not null,
    trainer boolean,
    commute boolean,
    visibility text not null,
    device_name text,
    garmin boolean not null default false,
    summary_fetched_at timestamptz not null,
    detail_fetched_at timestamptz,
    zones_fetched_at timestamptz,
    streams_fetched_at timestamptz,
    zones_unavailable boolean not null default false,
    -- Set when Strava answers 404 for the activity. The row stays (never delete) and never counts again.
    removed_at timestamptz,
    removed_reason text,
    -- The daily relist marks every activity it sees; one it misses is re-fetched and removed on a 404.
    last_seen_in_list_at timestamptz not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint strava_activities_unique unique (source_id, strava_activity_id),
    constraint strava_activities_visibility check (visibility in ('everyone', 'followers_only', 'only_me')),
    constraint strava_activities_nonnegative check (
        distance_m >= 0 and moving_time_s >= 0 and elapsed_time_s >= 0 and elevation_gain_m >= 0
        and (calories is null or calories >= 0) and (kilojoules is null or kilojoules >= 0)
    ),
    constraint strava_activities_best_efforts check (jsonb_typeof(best_efforts) = 'object'),
    constraint strava_activities_removed check (
        (removed_at is null) = (removed_reason is null)
        and (removed_reason is null or removed_reason in ('deleted_on_strava', 'missing_from_list'))
    )
);
create index strava_activities_user_start_idx
    on private.strava_activities (user_id, start_date) where removed_at is null;
create index strava_activities_activity_idx on private.strava_activities (strava_activity_id);

-- Push events from Strava's webhook. The route stores an event only for the stored subscription and a
-- connected athlete. payload_hash absorbs Strava's up to three deliveries of the same event.
create table private.strava_webhook_events (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles (user_id) on delete cascade,
    subscription_id bigint not null,
    owner_id bigint not null,
    object_id bigint not null,
    object_type text not null,
    aspect_type text not null,
    updates jsonb not null default '{}',
    event_time timestamptz not null,
    payload_hash text not null unique,
    processed_at timestamptz,
    outcome text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint strava_webhook_events_object_type check (object_type in ('activity', 'athlete')),
    constraint strava_webhook_events_aspect_type check (aspect_type in ('create', 'update', 'delete')),
    constraint strava_webhook_events_updates check (jsonb_typeof(updates) = 'object'),
    constraint strava_webhook_events_hash check (payload_hash ~ '^[0-9a-f]{64}$')
);
create index strava_webhook_events_recent_idx
    on private.strava_webhook_events (object_id, aspect_type, created_at desc);
create index strava_webhook_events_pending_idx
    on private.strava_webhook_events (created_at) where processed_at is null;
create index strava_webhook_events_user_idx on private.strava_webhook_events (user_id);

-- One row for the whole app: the push subscription and Strava's last reported request limits and usage.
create table private.strava_app_state (
    id uuid primary key default gen_random_uuid(),
    singleton boolean not null default true unique check (singleton),
    webhook_subscription_id bigint,
    webhook_callback_host text,
    overall_limit_15m integer,
    overall_limit_day integer,
    overall_usage_15m integer,
    overall_usage_day integer,
    read_limit_15m integer,
    read_limit_day integer,
    read_usage_15m integer,
    read_usage_day integer,
    observed_at timestamptz,
    blocked_until timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint strava_app_state_webhook check ((webhook_subscription_id is null) = (webhook_callback_host is null)),
    constraint strava_app_state_nonnegative check (
        coalesce(overall_limit_15m, 0) >= 0 and coalesce(overall_limit_day, 0) >= 0
        and coalesce(overall_usage_15m, 0) >= 0 and coalesce(overall_usage_day, 0) >= 0
        and coalesce(read_limit_15m, 0) >= 0 and coalesce(read_limit_day, 0) >= 0
        and coalesce(read_usage_15m, 0) >= 0 and coalesce(read_usage_day, 0) >= 0
    )
);
insert into private.strava_app_state default values;

alter table private.strava_connections enable row level security;
alter table private.strava_records enable row level security;
alter table private.strava_activities enable row level security;
alter table private.strava_webhook_events enable row level security;
alter table private.strava_app_state enable row level security;

revoke all on private.strava_connections, private.strava_records, private.strava_activities,
    private.strava_webhook_events, private.strava_app_state
    from public, anon, authenticated, service_role, fitfight_backend_reader;

create trigger maintain_row_timestamps before update on private.strava_connections
    for each row execute function private.maintain_row_timestamps();
create trigger maintain_row_timestamps before update on private.strava_records
    for each row execute function private.maintain_row_timestamps();
create trigger maintain_row_timestamps before update on private.strava_activities
    for each row execute function private.maintain_row_timestamps();
create trigger maintain_row_timestamps before update on private.strava_webhook_events
    for each row execute function private.maintain_row_timestamps();
create trigger maintain_row_timestamps before update on private.strava_app_state
    for each row execute function private.maintain_row_timestamps();

-- The production admin dashboard's read-only user (docs/status.md) can read tables by default. It never
-- reads Strava data: it sees only when people connected, for the "Strava connections N of 10" card.
do $$
begin
    if exists (select from pg_roles where rolname = 'fitfight_analytics') then
        revoke all on private.strava_connections, private.strava_records, private.strava_activities,
            private.strava_webhook_events, private.strava_app_state from fitfight_analytics;
        grant select (user_id, connected_at, access_token_expires_at, disconnected_at)
            on private.strava_connections to fitfight_analytics;
    end if;
end
$$;

commit;
