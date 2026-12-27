-- Dec 27: slow travel. The rider's own most km a day, for a whole trip (pace 'own') or for one day. Additions only, so the app that is live keeps working while this runs.
begin;
alter table travel.trips add column if not exists own_km int check (own_km between 50 and 2000);
alter table travel.legs add column if not exists own_km int check (own_km between 50 and 2000);
alter table travel.trips drop constraint if exists trips_pace_check;
alter table travel.trips add constraint trips_pace_check check (pace in ('leisurely', 'longer', 'own') and (pace <> 'own' or own_km is not null));
commit;
