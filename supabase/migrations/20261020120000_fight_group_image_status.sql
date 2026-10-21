begin;
set local lock_timeout = '5s';

-- The snapshot's group_image says who is on the ready image (its runners) and whether a new one is
-- drawing or when the waiting one is due, so the reader also sees a visible fight's open row.
grant select (runners, due_at) on private.fight_group_images to fitfight_backend_reader;
create policy fight_group_images_backend_open_visible
    on private.fight_group_images for select to fitfight_backend_reader
    using (status in ('waiting', 'running') and private.current_user_can_see_fight(fight_id));

commit;
