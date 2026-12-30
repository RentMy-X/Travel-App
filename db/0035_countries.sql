-- Dec 30: riders per continent on the Admin page ("Where riders live"), also after the sign-up answers are deleted.
-- An addition: the app that is live keeps working while this runs, and the new version works without it (the row is simply not there).
begin;
alter table travel.riders add column if not exists country text check (country ~ '^[A-Z]{2}$');  -- chosen by an admin, or kept when the answers were deleted
alter table travel.signups add column if not exists country text check (country ~ '^[A-Z]{2}$'); -- chosen by an admin
-- How many people signed up per country, of those whose answers are deleted. Nothing else about them is kept.
create table if not exists travel.signup_counts (
  country text primary key check (country ~ '^([A-Z]{2})?$'), -- empty: not known
  n integer not null check (n > 0)
);
grant select, insert, update on travel.signup_counts to travel_app;
alter table travel.signup_counts enable row level security;
drop policy if exists door on travel.signup_counts;
create policy door on travel.signup_counts to travel_app using (current_setting('travel.door', true) = 'open') with check (current_setting('travel.door', true) = 'open');
-- Jesse never filled in the form.
update travel.riders set country = 'ZA' where id = travel.first_rider() and country is null;
commit;
