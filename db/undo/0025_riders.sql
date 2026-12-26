-- Way back from 0025 (after undo/0026): takes the owners and logins out again. The trips, bikes and lists themselves stay as they are.
begin;
do $$ begin
  if exists (select 1 from travel.riders where id <> travel.first_rider()) then raise exception 'There are other riders. Set their data aside first.'; end if;
end $$;
drop trigger check_tip on travel.tips;
drop trigger check_tip_photo on travel.tip_photos;
drop function travel.check_tip(), travel.check_tip_photo(), travel.activity(int), travel.start_lists(), travel.remove_rider(bigint);
do $$
declare t text; p record;
begin
  for p in select tablename, policyname from pg_policies where schemaname = 'travel' loop execute format('drop policy %I on travel.%I', p.policyname, p.tablename); end loop;
  foreach t in array array['legs', 'stays', 'weather_days', 'trip_items', 'trip_checks', 'town_work'] loop
    execute format('alter table travel.%I drop constraint %I, add constraint %I foreign key (trip_id) references travel.trips(id) on delete cascade', t, t || '_trip_fkey', t || '_trip_id_fkey');
  end loop;
end $$;
alter table travel.legs drop constraint legs_vehicle_fkey, add constraint legs_vehicle_id_fkey foreign key (vehicle_id) references travel.vehicles(id),
  drop constraint legs_support_vehicle_fkey, add constraint legs_support_vehicle_id_fkey foreign key (support_vehicle_id) references travel.vehicles(id);
alter table travel.trip_items drop constraint trip_items_item_fkey, add constraint trip_items_item_id_fkey foreign key (item_id) references travel.packing_items(id) on delete set null,
  drop constraint trip_items_rule_fkey, add constraint trip_items_rule_id_fkey foreign key (rule_id) references travel.clothing_rules(id) on delete set null;
do $$
declare t text;
begin
  foreach t in array array['trips', 'vehicles', 'options', 'settings', 'packing_items', 'clothing_rules', 'check_templates', 'skipped_stations',
                           'legs', 'stays', 'weather_days', 'trip_items', 'trip_checks', 'town_work', 'tips'] loop
    execute format('alter table travel.%I drop column rider_id cascade', t);
  end loop;
end $$;
drop table travel.sessions, travel.links, travel.tries, travel.usage, travel.riders;
drop function travel.is_admin(), travel.first_rider(), travel.me();
commit;
