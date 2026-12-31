-- Dec 31: the 6 free months are for the first 75 riders who join from South Africa and the first 75 from other countries (Jesse).
-- An addition: the app that is live keeps working while this runs, and the new version works without it (then everybody has the offer).
begin;
-- Group 1 on the Admin page: true. Group 2: false, invited after their group was full. Empty: somebody from before the limit, or an admin.
alter table travel.riders add column if not exists free_offer boolean;
-- Everybody who joined or was invited until now did so while the offer was open.
update travel.riders set free_offer = true where free_offer is null and not is_admin;
-- A line here means: full. It stays full, also when a rider leaves.
create table if not exists travel.offer_full (
  part text primary key check (part in ('za', 'other')),
  full_at timestamptz not null default now()
);
grant select, insert on travel.offer_full to travel_app;
alter table travel.offer_full enable row level security;
drop policy if exists door on travel.offer_full;
create policy door on travel.offer_full to travel_app using (current_setting('travel.door', true) = 'open') with check (current_setting('travel.door', true) = 'open');
-- As in 0038, and also says whether the tester can earn the free months.
create or replace function travel.beta_test(last_day date) returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(x order by x.name, x.id), '[]') from (
    select r.id, r.name, r.free_offer is distinct from false as offer, d.ridden, d.opened,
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
