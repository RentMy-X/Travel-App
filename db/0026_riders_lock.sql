-- Dec 26: rider logins, step 2 of 2: the lock in the database itself. Run only once the version of the app with logins is live;
-- the version before it finds nothing any more after this. Way back: db/undo/0026_riders_lock.sql, then db/undo/0025_riders.sql.
begin;
-- Rows must say whose they are: nothing goes to the first rider by itself any more.
do $$
declare t text;
begin
  foreach t in array array['trips', 'vehicles', 'options', 'settings', 'packing_items', 'clothing_rules', 'check_templates', 'skipped_stations',
                           'legs', 'stays', 'weather_days', 'trip_items', 'trip_checks', 'town_work'] loop
    execute format('alter table travel.%I alter column rider_id set default travel.me()', t);
    execute format('alter table travel.%I enable row level security', t);
    execute format('drop policy if exists own on travel.%I', t);
    execute format('create policy own on travel.%I to travel_app using (rider_id = (select travel.me())) with check (rider_id = (select travel.me()))', t);
  end loop;
end $$;

-- One setting and one choice of a name per rider, no longer one for everybody.
alter table travel.settings drop constraint if exists settings_pkey, add primary key using index settings_rider_key;
alter table travel.options drop constraint if exists options_type_value_key;

-- Tips: your own, and approved ones of others. An admin also sees finished tips that wait for the check.
alter table travel.tips alter column rider_id set default travel.me();
update travel.tips set status = 'approved', approved_at = now() where type is not null and status = 'new' and rider_id = travel.first_rider();
alter table travel.tips enable row level security;
drop policy if exists see on travel.tips; drop policy if exists add on travel.tips; drop policy if exists change on travel.tips; drop policy if exists remove on travel.tips;
create policy see on travel.tips for select to travel_app using (rider_id = (select travel.me()) or status = 'approved' or (type is not null and (select travel.is_admin())));
create policy add on travel.tips for insert to travel_app with check (rider_id = (select travel.me()));
create policy change on travel.tips for update to travel_app using (rider_id = (select travel.me()) or (type is not null and (select travel.is_admin()))) with check (rider_id = (select travel.me()) or (select travel.is_admin()));
create policy remove on travel.tips for delete to travel_app using (rider_id = (select travel.me()));
alter table travel.tip_photos enable row level security;
drop policy if exists see on travel.tip_photos; drop policy if exists own on travel.tip_photos;
create policy see on travel.tip_photos for select to travel_app using (exists (select 1 from travel.tips t where t.id = tip_id));
create policy own on travel.tip_photos to travel_app using (exists (select 1 from travel.tips t where t.id = tip_id and t.rider_id = travel.me()))
  with check (exists (select 1 from travel.tips t where t.id = tip_id and t.rider_id = travel.me()));

-- The Default list: everybody starts from it, only an admin changes it.
alter table travel.default_items enable row level security;
drop policy if exists see on travel.default_items; drop policy if exists change on travel.default_items;
create policy see on travel.default_items for select to travel_app using (true);
create policy change on travel.default_items to travel_app using ((select travel.is_admin())) with check ((select travel.is_admin()));

-- Logins and links: only the code that handles logins opens this door (src/lib/riders.ts), never a page or a trip.
do $$
declare t text;
begin
  foreach t in array array['riders', 'sessions', 'links', 'tries', 'usage'] loop
    execute format('alter table travel.%I enable row level security', t);
    execute format('drop policy if exists door on travel.%I', t);
    execute format('create policy door on travel.%I to travel_app using (current_setting(''travel.door'', true) = ''open'') with check (current_setting(''travel.door'', true) = ''open'')', t);
  end loop;
end $$;
commit;
