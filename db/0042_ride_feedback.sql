-- Jan 1: a riding day of the beta test only counts with the rider's feedback on that day, and an admin can take a day off the count (Jesse).
-- An addition: the app that is live keeps working while this runs (it still asks travel.beta_test). The new version needs it: without it the app works, but shows no beta test.
begin;
alter table travel.beta_days
  add column if not exists gpx boolean not null default false,   -- the rider saved this day's route as a file
  add column if not exists answers jsonb,                         -- the feedback on this day, as in travel.beta_feedback. Empty: the day doesn't count
  add column if not exists sent_at timestamptz,
  add column if not exists off_reason text,                       -- an admin took the day off the count, and why. Empty again once the rider sends new feedback
  add column if not exists off_at timestamptz;
-- How far testers are: a rider gets only their own line, an admin everybody's. `said`: the days they answered "Did you ride?" for. No places.
create or replace function travel.beta_progress(last_day date) returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(x order by x.name, x.id), '[]') from (
    select r.id, r.name, r.free_offer is distinct from false as offer, r.joined_at as joined,
      exists (select 1 from travel.beta_days b where b.rider_id = r.id and b.rode and b.day <= last_day) or exists (select 1 from travel.trips t join travel.legs l on l.trip_id = t.id
        where t.rider_id = r.id and t.start_date < '2099-01-01' and (t.created_at at time zone 'Africa/Johannesburg')::date <= last_day
          and l.fuel is not null and l.mode in ('motorcycle', 'moto_support')) as planned,
      coalesce((select json_agg(json_build_object('day', b.day, 'rode', b.rode, 'opened', b.opened, 'gpx', b.gpx, 'answers', b.answers, 'off', b.off_reason,
          'offOn', (b.off_at at time zone 'Africa/Johannesburg')::date) order by b.day)
        from travel.beta_days b where b.rider_id = r.id and b.rode is not null and b.day <= last_day), '[]') as said,
      coalesce((select json_object_agg(f.form, f.answers) from travel.beta_feedback f where f.rider_id = r.id), '{}') as feedback
    from travel.riders r
    where (r.id = travel.me() or travel.is_admin()) and r.joined_at is not null and not r.blocked and not r.is_admin and not r.beta_out
  ) x
$$;
-- An admin takes a day with feedback off the count, or (no reason) puts it back. False: not an admin, or no such day.
create or replace function travel.beta_day_off(who bigint, which date, reason text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not travel.is_admin() then return false; end if;
  update travel.beta_days set off_reason = nullif(btrim(reason), ''), off_at = case when nullif(btrim(reason), '') is null then null else now() end
    where rider_id = who and day = which and rode and answers is not null;
  return found;
end $$;
revoke all on function travel.beta_progress(date), travel.beta_day_off(bigint, date, text) from public;
grant execute on function travel.beta_progress(date), travel.beta_day_off(bigint, date, text) to travel_app;
commit;
