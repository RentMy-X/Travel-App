-- Daily riding limit per motorcycle (the trip uses the limit of its bike). Starts at the old general limit.
alter table travel.vehicles add column if not exists max_day_km int;
update travel.vehicles set max_day_km = coalesce((select value::int from travel.settings where key = 'max_day_km'), 400)
where kind = 'motorcycle' and max_day_km is null;
