-- Dec 30: each day's totals of active riders are kept for good (Jesse), also when a rider leaves. Only two numbers per day, nothing of a rider.
-- An addition: the app that is live keeps working while and after this runs, and the new version also works before it. Can be run twice.
begin;
create table if not exists travel.active_days (
  day date primary key,
  active int not null check (active >= 0),   -- riders who opened the app that day
  riders int not null check (riders >= 0)    -- all riders who had joined by then
);
-- The app can only read it, behind the same door as the logins (src/lib/riders.ts). The rows are written by the function below.
revoke all on travel.active_days from public;
grant select on travel.active_days to travel_app;
alter table travel.active_days enable row level security;
drop policy if exists door on travel.active_days;
create policy door on travel.active_days for select to travel_app using (current_setting('travel.door', true) = 'open');

-- Saves the days before `today` that aren't saved yet. Admins and blocked riders don't count, as on the screen.
create or replace function travel.save_active_days(today date) returns void language sql security definer set search_path = '' as $$
  insert into travel.active_days (day, active, riders)
  select d::date,
    (select count(*) from travel.usage u join travel.riders r on r.id = u.rider_id
      where u.day = d::date and r.joined_at is not null and not r.blocked and not r.is_admin and (r.joined_at at time zone 'Africa/Johannesburg')::date <= d::date),
    (select count(*) from travel.riders r where r.joined_at is not null and not r.blocked and not r.is_admin and (r.joined_at at time zone 'Africa/Johannesburg')::date <= d::date)
  from generate_series(coalesce((select max(day) + 1 from travel.active_days), date '2026-12-26')::timestamp, (today - 1)::timestamp, interval '1 day') d
  on conflict (day) do nothing
$$;
-- It runs when a rider is the first to open the app on a new day. Whoever removes a rider has opened the app that day, so by then the days before are saved.
create or replace function travel.on_usage() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Never later than today, so a wrong day can't save days that aren't over.
  perform travel.save_active_days(least(new.day, (now() at time zone 'Africa/Johannesburg')::date));
  return null;
end $$;
drop trigger if exists save_active_days on travel.usage;
create trigger save_active_days after insert on travel.usage for each row execute function travel.on_usage();
revoke all on function travel.save_active_days(date), travel.on_usage() from public;

select travel.save_active_days((now() at time zone 'Africa/Johannesburg')::date);
commit;
