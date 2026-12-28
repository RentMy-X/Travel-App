-- Dec 28: our own names for towns, the same for all riders ("Gqeberha (Port Elizabeth)"). Admins keep the list on the Admin page.
-- An addition, so the app that is live keeps working while this runs, and the new version works without it (src/lib/startNames.ts).
begin;
create table if not exists travel.town_names (
  id bigserial primary key,
  map_name text not null,                      -- what the map called the town; shown again when it is taken off the list
  name text not null,                          -- the new name, shown first
  old_name text,                               -- the old name, in brackets
  also text[] not null default '{}',           -- other names the app has shown for it, still in saved trips
  lat double precision not null,
  lon double precision not null,
  active boolean not null default true,        -- false: taken off the list; kept, so that saved trips can be put right
  updated_at timestamptz not null default now()
);
insert into travel.town_names (map_name, name, old_name, lat, lon, also)
select * from (values
  ('Robert Sobukwe Town', 'Robert Sobukwe Town', 'Graaff-Reinet', -32.25::float8, 24.53::float8, array['Graaff-Reinet (Dr Beyers Naudé)']::text[]),
  ('Gqeberha', 'Gqeberha', 'Port Elizabeth', -33.96::float8, 25.6::float8, '{}'::text[]),
  ('Kariega', 'Kariega', 'Uitenhage', -33.76::float8, 25.4::float8, '{}'::text[]),
  ('Komani', 'Komani', 'Queenstown', -31.9::float8, 26.88::float8, '{}'::text[]),
  ('Makhanda', 'Makhanda', 'Grahamstown', -33.31::float8, 26.53::float8, '{}'::text[]),
  ('Qonce', 'Qonce', 'King William''s Town', -32.88::float8, 27.39::float8, '{}'::text[]),
  ('Mthatha', 'Mthatha', 'Umtata', -31.59::float8, 28.78::float8, '{}'::text[]),
  ('Mbombela', 'Mbombela', 'Nelspruit', -25.47::float8, 30.97::float8, '{}'::text[]),
  ('eMalahleni', 'eMalahleni', 'Witbank', -25.87::float8, 29.23::float8, '{}'::text[]),
  ('Polokwane', 'Polokwane', 'Pietersburg', -23.9::float8, 29.45::float8, '{}'::text[]),
  ('Mokopane', 'Mokopane', 'Potgietersrus', -24.19::float8, 29.01::float8, '{}'::text[]),
  ('Modimolle', 'Modimolle', 'Nylstroom', -24.7::float8, 28.41::float8, '{}'::text[]),
  ('Bela-Bela', 'Bela-Bela', 'Warmbaths', -24.88::float8, 28.28::float8, '{}'::text[]),
  ('Mookgophong', 'Mookgophong', 'Naboomspruit', -24.52::float8, 28.71::float8, '{}'::text[]),
  ('Musina', 'Musina', 'Messina', -22.35::float8, 30.04::float8, '{}'::text[]),
  ('Makhado', 'Makhado', 'Louis Trichardt', -23.04::float8, 29.9::float8, '{}'::text[]),
  ('Lephalale', 'Lephalale', 'Ellisras', -23.68::float8, 27.71::float8, '{}'::text[]),
  ('Mahikeng', 'Mahikeng', 'Mafikeng', -25.85::float8, 25.64::float8, '{}'::text[]),
  ('eMkhondo', 'eMkhondo', 'Piet Retief', -27.01::float8, 30.81::float8, '{}'::text[]),
  ('KwaDukuza', 'KwaDukuza', 'Stanger', -29.34::float8, 31.29::float8, '{}'::text[]),
  ('eMakhazeni', 'eMakhazeni', 'Belfast', -25.69::float8, 30.04::float8, '{}'::text[]),
  ('eNtokozweni', 'eNtokozweni', 'Machadodorp', -25.66::float8, 30.25::float8, '{}'::text[]),
  ('Emgwenya', 'Emgwenya', 'Waterval Boven', -25.64::float8, 30.33::float8, '{}'::text[]),
  ('Mashishing', 'Mashishing', 'Lydenburg', -25.1::float8, 30.45::float8, '{}'::text[]),
  ('Mbizana', 'Mbizana', 'Bizana', -30.86::float8, 29.85::float8, '{}'::text[]),
  ('Ntabankulu', 'Ntabankulu', 'Tabankulu', -30.96::float8, 29.3::float8, '{}'::text[])
) v where not exists (select 1 from travel.town_names);

-- Every rider reads the list; only an admin changes it.
grant select, insert, update on travel.town_names to travel_app;
grant usage, select on sequence travel.town_names_id_seq to travel_app;
alter table travel.town_names enable row level security;
drop policy if exists see on travel.town_names; drop policy if exists add on travel.town_names; drop policy if exists change on travel.town_names;
create policy see on travel.town_names for select to travel_app using (true);
create policy add on travel.town_names for insert to travel_app with check ((select travel.is_admin()));
create policy change on travel.town_names for update to travel_app using ((select travel.is_admin())) with check ((select travel.is_admin()));
commit;
