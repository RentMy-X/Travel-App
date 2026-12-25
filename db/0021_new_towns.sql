-- Dec 25: "Suggest new towns?" after a bike or pace change. An addition, so the app that is live keeps working while this runs.
-- The daily limit (km) the app chose the overnight towns for, or that the rider last kept them for. Null: the app chose no towns.
alter table travel.trips add column if not exists towns_km int;
-- Towns the rider picked from a list on a long day are the rider's own choice, so they stay. Until today the app itself only
-- chose towns on trips made with Plan a trip.
update travel.stays s set keep = true from travel.trips t where t.id = s.trip_id and s.added and not s.keep and t.plan_key is null;
