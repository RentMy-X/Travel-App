-- Dec 22: fuel stations the rider skipped (never suggested again, on any trip) and stations chosen per day.
create table if not exists travel.skipped_stations (
  id bigserial primary key,
  lat double precision not null,
  lon double precision not null,
  label text not null,
  skipped_at timestamptz not null default now()
);
grant select, insert, update, delete on travel.skipped_stations to travel_app;
grant usage, select on sequence travel.skipped_stations_id_seq to travel_app;
alter table travel.legs add column if not exists fuel_pins jsonb not null default '[]'::jsonb;
