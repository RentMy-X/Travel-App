-- Dec 26: fixed days, and "New towns" with an Undo after a change to a bigger bike. An addition, so the app that is live keeps working while this runs.
begin;
-- The rider has to be in this place on exactly these days (or day numbers, on a trip without dates).
alter table travel.stays add column if not exists fixed boolean not null default false;
-- The daily limit before a change to a bigger one, on a trip where the app chose no towns (towns_km null), until the rider has answered "New towns?".
alter table travel.trips add column if not exists towns_from int;
-- How the days were before "New towns", for Undo. `sig`: the trip as it was left then; once anything else changes, there is nothing to undo.
create table if not exists travel.trip_undo (
  trip_id bigint primary key,
  before jsonb not null,
  sig text not null,
  created_at timestamptz not null default now(),
  rider_id bigint not null default travel.me() references travel.riders(id) on delete cascade,
  constraint trip_undo_trip_fkey foreign key (trip_id, rider_id) references travel.trips (id, rider_id) on delete cascade
);
create index if not exists trip_undo_rider on travel.trip_undo (rider_id);
grant select, insert, update, delete on travel.trip_undo to travel_app;
alter table travel.trip_undo enable row level security;
drop policy if exists own on travel.trip_undo;
create policy own on travel.trip_undo to travel_app using (rider_id = (select travel.me())) with check (rider_id = (select travel.me()));
commit;
