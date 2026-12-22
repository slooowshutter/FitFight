-- One permanent boundary per database, recorded only once a compatible build is public.
create table private.step_scoring_release (
    id integer primary key default 1 check (id = 1),
    build integer not null check (build > 0),
    created_at timestamptz not null default date_trunc('milliseconds', clock_timestamp()),
    updated_at timestamptz not null default now()
);

alter table private.step_scoring_release enable row level security;
alter table private.step_scoring_release force row level security;
revoke all on private.step_scoring_release from public, anon, authenticated, service_role, fitfight_backend_reader;
create trigger maintain_row_timestamps before update on private.step_scoring_release
    for each row execute function private.maintain_row_timestamps();

-- Old builds still advance complete_through, even when none of their windows can score.
alter table public.data_sources add column source_steps_through timestamptz;
