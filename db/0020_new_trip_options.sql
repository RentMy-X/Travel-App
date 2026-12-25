-- Dec 25: new-trip options (Plan a trip, three steps). All additions, so the app that is live keeps working while this runs.
-- pace: 'leisurely' = 60% of the bike's daily limit, 'longer' (or null, older trips) = the full limit.
alter table travel.trips add column if not exists pace text check (pace in ('leisurely', 'longer'));
-- Riding with others: only used to split shared gear on the packing list.
alter table travel.trips add column if not exists is_group boolean not null default false;
-- Camping yes or no (null = never asked, older trips): camping gear goes on the packing list.
alter table travel.trips add column if not exists camping boolean;
-- A trip without dates runs on placeholder days from 2100-01-01 (see UNDATED_START in src/lib/dates.ts); the month is only a note.
alter table travel.trips add column if not exists month int check (month between 1 and 12);
-- True until the app has filled in the overnight towns.
alter table travel.trips add column if not exists suggest_stops boolean not null default false;
-- Fingerprint of the answers on Plan a trip, so that a double tap doesn't make the trip twice.
alter table travel.trips add column if not exists plan_key text;
-- Group gear: shared with the group, and whether someone else carries it (then it doesn't count as the rider's own packing).
alter table travel.trip_items add column if not exists shared boolean not null default false;
alter table travel.trip_items add column if not exists other_carries boolean not null default false;
