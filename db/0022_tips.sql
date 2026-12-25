-- Dec 25: tips from riders ("Add a tip"). Additions only, so the app that is live keeps working while this runs.
-- client_id comes from the phone, so a tip that is sent twice (bad signal) is saved once.
-- type null = only the spot is saved, the rider still adds the details.
-- added_by, status and approved_* are for when other riders join (Jesse, Dec 25): a rider sees their own tips at once,
-- everybody else's only once an admin approved them. Until then every tip is the owner's own.
create table if not exists travel.tips (
  id bigserial primary key,
  client_id uuid not null unique,
  added_by text not null default 'owner',
  status text not null default 'new' check (status in ('new', 'approved', 'rejected')),
  approved_by text,
  approved_at timestamptz,
  lat double precision not null,
  lon double precision not null,
  radius_m int not null default 300,           -- a fuel tip is about the stations within this distance
  accuracy_m int,                              -- how sure the phone was of its position
  source text not null default 'gps' check (source in ('gps', 'place')), -- added on the spot, or later by place
  place text,
  type text check (type in ('fuel', 'road', 'border', 'food', 'sleep', 'view', 'warning', 'other')),
  fuel_status text check (fuel_status in ('closed', 'nofuel', 'open', 'good')),
  note text not null default '',
  spotted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((type = 'fuel') = (fuel_status is not null) or type is null)
);
-- One small photo per tip (shrunk on the phone to about 200 KB), apart from the tips so that lists stay quick.
create table if not exists travel.tip_photos (
  tip_id bigint primary key references travel.tips(id) on delete cascade,
  data bytea not null
);
grant select, insert, update, delete on travel.tips, travel.tip_photos to travel_app;
grant usage, select on sequence travel.tips_id_seq to travel_app;
-- The closed station Jesse reported on Dec 25 moves here from the code (the map data calls it "Jakkalsdrift"; nothing else is near).
insert into travel.tips (client_id, lat, lon, radius_m, source, place, type, fuel_status, note, spotted_at)
values ('00000000-0000-4000-8000-000000000001', -28.3996, 27.036, 2000, 'place', 'Jakkalsdraai, N1 near Winburg', 'fuel', 'closed', 'Closed down.', '2026-12-25 19:00+00')
on conflict (client_id) do nothing;
