-- Dec 30: riders who left the beta test, or were removed from it. Their login keeps working: blocking is separate.
-- An addition: the app that is live keeps working while this runs, and the new version works without it (nobody is in the group then).
begin;
alter table travel.riders add column if not exists beta_out boolean not null default false;
-- As in 0033, without the riders who are out of the test.
create or replace function travel.beta_test(last_day date) returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(x order by x.name, x.id), '[]') from (
    select r.id, r.name, d.ridden, d.opened,
      d.ridden > 0 or exists (select 1 from travel.trips t join travel.legs l on l.trip_id = t.id
        where t.rider_id = r.id and t.start_date < '2099-01-01' and (t.created_at at time zone 'Africa/Johannesburg')::date <= last_day
          and l.fuel is not null and l.mode in ('motorcycle', 'moto_support')) as planned,
      coalesce((select json_object_agg(f.form, f.answers) from travel.beta_feedback f where f.rider_id = r.id), '{}') as feedback
    from travel.riders r
    cross join lateral (select count(*)::int as ridden, (count(*) filter (where b.opened))::int as opened from travel.beta_days b where b.rider_id = r.id and b.rode and b.day <= last_day) d
    where (r.id = travel.me() or travel.is_admin()) and r.joined_at is not null and not r.blocked and not r.is_admin and not r.beta_out
  ) x
$$;
commit;
