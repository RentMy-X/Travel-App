-- Days the rider accepted as over the daily limit (at most 100 km over). Holds the route km that was accepted.
alter table travel.legs add column if not exists over_ok_km int;
