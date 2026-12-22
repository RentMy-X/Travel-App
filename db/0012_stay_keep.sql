-- Stops the rider wants kept when the overnight stops are planned again (Dec 22).
alter table travel.stays add column if not exists keep boolean not null default false;
