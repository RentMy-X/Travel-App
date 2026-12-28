-- Dec 28: who finishes the beta test (a trip planned, two days ridden, feedback given), for the 6 free months.
-- An addition: the app that is live keeps working while this runs, and the new version works without it (nothing is asked then).
begin;
-- A riding day of a tester. No places or routes: only whether they rode, by their own answer, and whether they had that day's route open.
create table if not exists travel.beta_days (
  rider_id bigint not null default travel.me() references travel.riders(id) on delete cascade,
  day date not null,
  opened boolean not null default false,
  rode boolean,                                -- null: not answered yet
  primary key (rider_id, day)
);
-- The answers to a questionnaire (src/lib/betaForms.ts): [{"k": key, "q": the question as it was asked, "a": answer or answers}, ...]
create table if not exists travel.beta_feedback (
  rider_id bigint not null default travel.me() references travel.riders(id) on delete cascade,
  form text not null,
  answers jsonb not null,
  sent_at timestamptz not null default now(),
  primary key (rider_id, form)
);
grant select, insert, update, delete on travel.beta_days, travel.beta_feedback to travel_app;
do $$
declare t text;
begin
  foreach t in array array['beta_days', 'beta_feedback'] loop
    execute format('alter table travel.%I enable row level security', t);
    execute format('drop policy if exists own on travel.%I', t);
    execute format('create policy own on travel.%I to travel_app using (rider_id = (select travel.me())) with check (rider_id = (select travel.me()))', t);
  end loop;
end $$;
-- How far testers are: a rider gets only their own line, an admin everybody's. Of the trips it says only whether there is one.
create or replace function travel.beta_test(last_day date) returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(x order by x.name, x.id), '[]') from (
    select r.id, r.name, d.ridden, d.opened,
      d.ridden > 0 or exists (select 1 from travel.trips t join travel.legs l on l.trip_id = t.id
        where t.rider_id = r.id and t.start_date < '2099-01-01' and (t.created_at at time zone 'Africa/Johannesburg')::date <= last_day
          and l.fuel is not null and l.mode in ('motorcycle', 'moto_support')) as planned,
      coalesce((select json_object_agg(f.form, f.answers) from travel.beta_feedback f where f.rider_id = r.id), '{}') as feedback
    from travel.riders r
    cross join lateral (select count(*)::int as ridden, (count(*) filter (where b.opened))::int as opened from travel.beta_days b where b.rider_id = r.id and b.rode and b.day <= last_day) d
    where (r.id = travel.me() or travel.is_admin()) and r.joined_at is not null and not r.blocked and not r.is_admin
  ) x
$$;
revoke all on function travel.beta_test(date) from public;
grant execute on function travel.beta_test(date) to travel_app;
commit;
