-- Dec 22: fuel stops are now chosen for busy places and known brands. Plan again every upcoming day that has fuel stops
-- (the route, via points and overnight stops stay; the Overview and Route planning plan them again when opened).
update travel.legs l set fuel = null, fuel_error = null
from travel.trips t
where t.id = l.trip_id and t.end_date >= current_date and jsonb_array_length(coalesce(l.fuel->'stops', '[]'::jsonb)) > 0;
