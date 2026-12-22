-- Trip titles as "Start - Furthest point - Start" (there and back / circular) or "Start - End" (one way). Jesse, Dec 22.
-- The previous name is kept in old_name so it can be put back.
alter table travel.trips add column if not exists old_name text;
with info as (
  select t.id, t.direction, t.name,
    (select l.from_place from travel.legs l where l.trip_id = t.id order by l.seq limit 1) as sp,
    (select l.to_place from travel.legs l where l.trip_id = t.id order by l.seq desc limit 1) as ep
  from travel.trips t
), named as (
  select i.id, i.name,
    split_part(i.sp->>'name', ',', 1) as start_name,
    split_part(i.ep->>'name', ',', 1) as end_name,
    (select split_part(l.to_place->>'name', ',', 1) from travel.legs l where l.trip_id = i.id
      order by power((l.to_place->>'lat')::float - (i.sp->>'lat')::float, 2)
             + power(((l.to_place->>'lon')::float - (i.sp->>'lon')::float) * cos(radians((i.sp->>'lat')::float)), 2) desc
      limit 1) as far_name,
    i.direction
  from info i where i.sp is not null
)
update travel.trips t set
  old_name = coalesce(t.old_name, t.name),
  name = case when n.name like 'Copy of %' then 'Copy of ' else '' end ||
    case when n.direction = 'oneway' then n.start_name || ' - ' || n.end_name
         else n.start_name || ' - ' || n.far_name || ' - ' || n.start_name end
from named n where n.id = t.id;
