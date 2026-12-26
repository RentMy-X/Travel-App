-- Dec 26: long trips are planned in parts. Every night the app finds is kept here until the trip has all its towns, so that it
-- carries on after a lost connection or a busy map service. An addition, so the app that is live keeps working while this runs.
create table if not exists travel.town_work (
  trip_id bigint primary key references travel.trips(id) on delete cascade,
  sig text not null,                       -- what is being planned (places, limit); something else starts over
  roads jsonb not null default '{}',       -- per ride: its road and length
  nights jsonb not null default '{}',      -- per ride: the towns found so far
  progress jsonb,                          -- how far it is, for a screen that is opened again halfway
  owner text,                              -- the request that is working on it now, until `lease`
  lease timestamptz,
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on travel.town_work to travel_app;
