-- Jan 1: how often the sign-up page is opened, per day and country (Jesse). Nothing about the visitor is kept.
-- An addition: the app that is live keeps working while this runs, and the new version works without it (then nothing is counted).
begin;
create table if not exists travel.page_visits (
  day date not null,
  country text not null check (country ~ '^([A-Z]{2})?$'), -- empty: not known
  n integer not null check (n > 0),
  primary key (day, country)
);
grant select, insert, update on travel.page_visits to travel_app;
alter table travel.page_visits enable row level security;
drop policy if exists door on travel.page_visits;
create policy door on travel.page_visits to travel_app using (current_setting('travel.door', true) = 'open') with check (current_setting('travel.door', true) = 'open');
commit;
