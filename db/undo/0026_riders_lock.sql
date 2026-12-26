-- Way back from 0026: the version of the app before logins works again. Refuses once another rider has joined: their data must be set aside first.
begin;
do $$
declare t text;
begin
  if exists (select 1 from travel.riders where id <> travel.first_rider()) then raise exception 'There are other riders. Set their data aside first.'; end if;
  foreach t in array array['trips', 'vehicles', 'options', 'settings', 'packing_items', 'clothing_rules', 'check_templates', 'skipped_stations',
                           'legs', 'stays', 'weather_days', 'trip_items', 'trip_checks', 'town_work', 'tips'] loop
    execute format('alter table travel.%I alter column rider_id set default coalesce(travel.me(), travel.first_rider())', t);
  end loop;
  foreach t in array array['trips', 'vehicles', 'options', 'settings', 'packing_items', 'clothing_rules', 'check_templates', 'skipped_stations', 'legs', 'stays', 'weather_days',
                           'trip_items', 'trip_checks', 'town_work', 'tips', 'tip_photos', 'default_items', 'riders', 'sessions', 'links', 'tries', 'usage'] loop
    execute format('alter table travel.%I disable row level security', t);
  end loop;
end $$;
alter table travel.settings drop constraint settings_rider_key, add primary key (key);
create unique index settings_rider_key on travel.settings (rider_id, key);
alter table travel.options add constraint options_type_value_key unique (type, value);
commit;
