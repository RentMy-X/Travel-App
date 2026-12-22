-- Dec 22: trip versions (Reset). A new version points at the first trip of its family; My Trips shows only the newest.
alter table travel.trips add column if not exists family_id bigint;
alter table travel.trips add column if not exists version int not null default 1;
