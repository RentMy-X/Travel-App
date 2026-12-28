-- Dec 28: which rider accepted the safety warning, when, and in which words. Run this before the new version of the app goes live.
-- An addition: the app that is live keeps working while this runs.
begin;
create table if not exists travel.agreements (
  rider_id bigint not null references travel.riders(id) on delete cascade,
  version int not null,                        -- NOTICE.version in src/lib/notice.ts
  wording text not null,                       -- the whole text as the rider saw it, with the button
  accepted_at timestamptz not null default now(),
  primary key (rider_id, version)
);
-- The app can add an acceptance and read it, never change it or take it away. It goes when the rider's account is deleted.
grant select, insert on travel.agreements to travel_app;
-- Behind the same door as the logins: src/lib/riders.ts.
alter table travel.agreements enable row level security;
drop policy if exists door on travel.agreements;
create policy door on travel.agreements to travel_app using (current_setting('travel.door', true) = 'open') with check (current_setting('travel.door', true) = 'open');
commit;
