-- Dec 26: rider logins, step 1 of 2. Everything in the app gets an owner; what is there now becomes the first rider's (Jesse, the admin).
-- Additions only, so the version that is live keeps working while this runs: rows it saves go to the first rider.
-- Step 2 (0026_riders_lock.sql) switches the lock on, once the new version of the app is live.
begin;

-- ---------- Riders ----------
create table if not exists travel.riders (
  id bigserial primary key,
  name text not null,
  email text,                                  -- only to log in; the app sends no email
  password text,                               -- scrambled (scrypt), see src/lib/riders.ts
  is_admin boolean not null default false,
  blocked boolean not null default false,
  welcome text not null default 'beta' check (welcome in ('beta', 'bike', 'tour', 'done')), -- the next step for a new rider: the Beta notice, first bike, Welcome Tour, nothing
  created_at timestamptz not null default now(),
  joined_at timestamptz                        -- null: invited, link not used yet
);
create unique index if not exists riders_email on travel.riders (lower(email));

-- Who is logged in on which phone. Only a scrambled copy of the key in the cookie is kept.
create table if not exists travel.sessions (
  token text primary key,
  rider_id bigint not null references travel.riders(id) on delete cascade,
  created_at timestamptz not null default now(),
  seen_on date not null default current_date
);
create index if not exists sessions_rider on travel.sessions (rider_id);

-- Links that work once: an invitation (7 days) or a new password (24 hours). Only a scrambled copy is kept.
create table if not exists travel.links (
  token text primary key,
  rider_id bigint not null references travel.riders(id) on delete cascade,
  kind text not null check (kind in ('invite', 'reset')),
  made_by bigint references travel.riders(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- Wrong passwords, to slow down guessing. Old rows are cleared by the app.
create table if not exists travel.tries (who text not null, at timestamptz not null default now());
create index if not exists tries_who on travel.tries (who, at);

-- One row per rider per day the app was used, only for the totals on the admin page.
create table if not exists travel.usage (
  rider_id bigint not null references travel.riders(id) on delete cascade,
  day date not null,
  pdfs int not null default 0,
  primary key (rider_id, day)
);

insert into travel.riders (name, is_admin, welcome, joined_at)
select 'Jesse', true, 'done', now() where not exists (select 1 from travel.riders);

-- ---------- Who is asking ----------
-- The app says who the rider is at the start of every transaction (src/lib/db.ts).
create or replace function travel.me() returns bigint language sql stable set search_path = '' as
$$ select nullif(current_setting('travel.rider', true), '')::bigint $$;
create or replace function travel.first_rider() returns bigint language sql stable security definer set search_path = '' as
$$ select min(id) from travel.riders $$;
create or replace function travel.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from travel.riders where id = travel.me() and is_admin and not blocked) $$;

-- ---------- An owner on every record ----------
do $$
declare t text;
begin
  foreach t in array array['trips', 'vehicles', 'options', 'settings', 'packing_items', 'clothing_rules', 'check_templates', 'skipped_stations',
                           'legs', 'stays', 'weather_days', 'trip_items', 'trip_checks', 'town_work'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'travel' and table_name = t and column_name = 'rider_id') then
      execute format('alter table travel.%I add column rider_id bigint not null default coalesce(travel.me(), travel.first_rider()) references travel.riders(id) on delete cascade', t);
      execute format('create index %I on travel.%I (rider_id)', t || '_rider', t);
    end if;
  end loop;
end $$;
-- A tip that was approved stays when its rider goes, without an owner.
alter table travel.tips add column if not exists rider_id bigint default coalesce(travel.me(), travel.first_rider()) references travel.riders(id) on delete set null;
create index if not exists tips_rider on travel.tips (rider_id);

-- What belongs together must have the same owner: a day can't be put in someone else's trip, or on someone else's bike.
alter table travel.trips add constraint trips_owner unique (id, rider_id);
alter table travel.vehicles add constraint vehicles_owner unique (id, rider_id);
alter table travel.packing_items add constraint packing_items_owner unique (id, rider_id);
alter table travel.clothing_rules add constraint clothing_rules_owner unique (id, rider_id);
do $$
declare t text;
begin
  foreach t in array array['legs', 'stays', 'weather_days', 'trip_items', 'trip_checks', 'town_work'] loop
    execute format('alter table travel.%I drop constraint %I, add constraint %I foreign key (trip_id, rider_id) references travel.trips (id, rider_id) on delete cascade', t, t || '_trip_id_fkey', t || '_trip_fkey');
  end loop;
end $$;
alter table travel.legs
  drop constraint legs_vehicle_id_fkey, add constraint legs_vehicle_fkey foreign key (vehicle_id, rider_id) references travel.vehicles (id, rider_id),
  drop constraint legs_support_vehicle_id_fkey, add constraint legs_support_vehicle_fkey foreign key (support_vehicle_id, rider_id) references travel.vehicles (id, rider_id);
alter table travel.trip_items
  drop constraint trip_items_item_id_fkey, add constraint trip_items_item_fkey foreign key (item_id, rider_id) references travel.packing_items (id, rider_id) on delete set null (item_id),
  drop constraint trip_items_rule_id_fkey, add constraint trip_items_rule_fkey foreign key (rule_id, rider_id) references travel.clothing_rules (id, rider_id) on delete set null (rule_id);

-- One setting and one choice of a name per rider (the old rule, one for everybody, goes in step 2).
create unique index if not exists settings_rider_key on travel.settings (rider_id, key);
create unique index if not exists options_rider_value on travel.options (rider_id, type, value);

-- ---------- Tips ----------
-- Only an admin can approve. A tip that is added or changed by anyone else waits for the check, also when it was approved before;
-- an admin's own tips are approved at once. In the database, so that no screen can get around it.
create or replace function travel.check_tip() returns trigger language plpgsql set search_path = '' as $$
begin
  if travel.me() is null then return new; end if;
  if travel.is_admin() then
    if new.rider_id = travel.me() then
      new.status := case when new.type is null then 'new' else 'approved' end;
      new.approved_by := null; new.approved_at := case when new.type is null then null else now() end;
    end if;
  elsif tg_op = 'INSERT' or (new.lat, new.lon, new.radius_m, new.place, new.type, new.fuel_status, new.note, new.spotted_at, new.source, new.status, new.approved_by, new.approved_at)
      is distinct from (old.lat, old.lon, old.radius_m, old.place, old.type, old.fuel_status, old.note, old.spotted_at, old.source, old.status, old.approved_by, old.approved_at) then
    new.status := 'new'; new.approved_by := null; new.approved_at := null;
  end if;
  return new;
end $$;
drop trigger if exists check_tip on travel.tips;
create trigger check_tip before insert or update on travel.tips for each row execute function travel.check_tip();
-- Another photo needs a new check too.
create or replace function travel.check_tip_photo() returns trigger language plpgsql set search_path = '' as $$
begin
  if travel.me() is not null and not travel.is_admin() then update travel.tips set status = 'new' where id = new.tip_id; end if;
  return new;
end $$;
drop trigger if exists check_tip_photo on travel.tip_photos;
create trigger check_tip_photo after insert or update on travel.tip_photos for each row execute function travel.check_tip_photo();

-- ---------- What the app may ask for across riders ----------
-- Totals for the admin page: numbers only, no names, places or routes.
create or replace function travel.activity(days int) returns json language sql stable security definer set search_path = '' as $$
  with planned as (
    select distinct on (coalesce(t.family_id, t.id)) t.id, t.end_date - t.start_date + 1 as days
    from travel.trips t where t.created_at > now() - make_interval(days => days) order by coalesce(t.family_id, t.id), t.version desc
  )
  select case when travel.is_admin() then json_build_object(
    'trips', (select count(*) from planned),
    'km', (select coalesce(sum((l.fuel->>'route_km')::numeric), 0)::int from travel.legs l join planned p on p.id = l.trip_id),
    'ridden', (select count(distinct coalesce(family_id, id)) from travel.trips where end_date < current_date and end_date >= current_date - days),
    'tripDays', (select round(avg(p.days), 1) from planned p),
    'activeDays', (select count(distinct day) from travel.usage where day > current_date - days),
    'riders', (select count(distinct rider_id) from travel.usage where day > current_date - days),
    'pdfs', (select coalesce(sum(pdfs), 0) from travel.usage where day > current_date - days),
    'tips', (select count(*) from travel.tips where type is not null and created_at > now() - make_interval(days => days))) end
$$;

-- What a new rider starts with. The packing list comes from the Default list, the rest is the app's own starting set.
create or replace function travel.start_lists() returns void language plpgsql set search_path = '' as $$
begin
  if travel.me() is null or exists (select 1 from travel.packing_items where rider_id = travel.me()) then return; end if;
  insert into travel.packing_items (name, category, modes, activities, accommodations, qty, default_location, bike_ok, border, important, sort, default_id, rider_id)
    select name, category, modes, activities, accommodations, qty, default_location, bike_ok, border, important, sort, id, travel.me() from travel.default_items order by sort, id;
  insert into travel.options (type, value, sort) values
    ('kind', 'Business', 1), ('kind', 'Leisure', 2), ('kind', 'Mixed', 3),
    ('activity', 'Meetings', 1), ('activity', 'Formal dinner', 2), ('activity', 'Gym', 3), ('activity', 'Swimming', 4), ('activity', 'Hiking', 5), ('activity', 'Off-road riding', 6),
    ('accommodation', 'Hotel', 1), ('accommodation', 'Guesthouse / B&B', 2), ('accommodation', 'Camping', 3), ('accommodation', 'Friends / family', 4), ('accommodation', 'Self-catering', 5);
  insert into travel.clothing_rules (name, per_day, days_per_item, fixed, min_qty, max_qty, cond, cond_value, sort) values
    ('Pants / trousers', 0.5, 2, 0, 1, null, 'always', null, 1), ('Shirts / tops', 1.4925, 0.67, 0, 1, null, 'always', null, 2),
    ('Underwear', 1, 1, 0, 1, null, 'always', null, 3), ('Socks (pairs)', 1, 1, 0, 1, null, 'always', null, 4), ('Sleepwear', 0, null, 1, 1, null, 'always', null, 5),
    ('Shorts', 0.5, 2, 0, 1, null, 'hot', '25', 6), ('Warm jacket / fleece', 0, null, 1, 1, 1, 'cold', '12', 7), ('Jersey / long-sleeve layer', 0.3333, 3, 0, 1, 3, 'cold', '15', 8),
    ('Beanie', 0, null, 1, 1, 1, 'cold', '5', 9), ('Rain jacket', 0, null, 1, 1, 1, 'rain', '40', 10), ('Swimwear', 0, null, 1, 1, 1, 'activity', 'Swimming', 11),
    ('Gym kit (sets)', 0.5, 2, 0, 1, null, 'activity', 'Gym', 12), ('Formal outfit', 0, null, 1, 1, 1, 'activity', 'Formal dinner', 13),
    ('Blazer / suit jacket', 0, null, 1, 1, 1, 'kind', 'Business', 14), ('Smart shoes', 0, null, 1, 1, 1, 'kind', 'Business', 15);
  insert into travel.check_templates (text, modes, sort) values
    ('Passport valid 6+ months past return date', '{air}', 1), ('Visa / entry requirements checked', '{air}', 2), ('Online check-in done, boarding pass on phone', '{air}', 3),
    ('Luggage weight within limit', '{air}', 4), ('Liquids in 100 ml bottles, in clear bag', '{air}', 5),
    ('Driver''s licence', '{car,motorcycle,moto_support}', 10), ('Vehicle licence disc valid', '{car,motorcycle,moto_support}', 11),
    ('Tyre pressure checked (incl. spare)', '{car,moto_support}', 12), ('Oil and water checked', '{car,moto_support}', 13), ('Jack, wheel spanner and tools in vehicle', '{car,moto_support}', 14),
    ('Motorcycle tyre pressure checked', '{motorcycle,moto_support}', 20), ('Chain tension and lube', '{motorcycle,moto_support}', 21), ('Bike oil level checked', '{motorcycle,moto_support}', 22),
    ('Lights, indicators and brakes working', '{motorcycle,moto_support}', 23), ('Fuel tank full', '{car,motorcycle,moto_support}', 30), ('Route loaded in GPS app', '{car,motorcycle,moto_support}', 31),
    ('Someone knows your route and ETA', '{motorcycle,moto_support}', 32), ('House locked, alarm set', '{}', 40);
end $$;

-- Delete a rider with everything they have, for good: asked by the rider or by an admin. Approved tips stay, without a name.
-- The last admin can't go, or nobody could invite or approve any more.
create or replace function travel.remove_rider(who bigint) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if who is null or travel.me() is null or not (who = travel.me() or travel.is_admin()) then return false; end if;
  perform 1 from travel.riders where is_admin order by id for update;
  if not exists (select 1 from travel.riders where is_admin and not blocked and joined_at is not null and id <> who) then return false; end if;
  delete from travel.tips where rider_id = who and status <> 'approved';
  update travel.tips set rider_id = null, added_by = 'removed' where rider_id = who;
  delete from travel.trips where rider_id = who;
  delete from travel.vehicles where rider_id = who;
  delete from travel.riders where id = who;
  return found;
end $$;

-- Only the app's own server role may use any of this.
grant select, insert, update, delete on travel.riders, travel.sessions, travel.links, travel.tries, travel.usage to travel_app;
grant usage, select on sequence travel.riders_id_seq to travel_app;
revoke all on function travel.me(), travel.first_rider(), travel.is_admin(), travel.activity(int), travel.start_lists(), travel.remove_rider(bigint), travel.check_tip(), travel.check_tip_photo() from public;
grant execute on function travel.me(), travel.first_rider(), travel.is_admin(), travel.activity(int), travel.start_lists(), travel.remove_rider(bigint) to travel_app;
commit;
