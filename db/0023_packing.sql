-- Dec 26: the new packing list. Adds columns and a table, renames and re-groups items on the rider's own list. Nothing on a trip is
-- changed here: trips with ticks keep their list as it is, the app moves trips not packed for yet to the new list (lib/packing.ts syncList).
begin;

-- The Default list: what every new rider starts with. Changed only by an admin, never touches the list of a rider who has one.
create table if not exists travel.default_items (
  id bigserial primary key,
  name text not null,
  category text not null default 'Shoes and extras',
  modes text[] not null default '{}',
  activities text[] not null default '{}',
  accommodations text[] not null default '{}',
  qty int not null default 1,
  default_location text not null default 'bag' check (default_location in ('bag', 'bike', 'vehicle')),
  bike_ok boolean not null default true,        -- false: only with a support vehicle
  border boolean not null default false,        -- only on trips that cross a border
  important boolean not null default false,     -- reminder on the morning of departure
  sort int not null default 1000
);
create unique index if not exists default_items_name on travel.default_items (lower(name));
grant select, insert, update, delete on travel.default_items to travel_app;
grant usage, select on sequence travel.default_items_id_seq to travel_app;

alter table travel.packing_items add column if not exists border boolean not null default false;
alter table travel.packing_items add column if not exists important boolean not null default false;
alter table travel.packing_items add column if not exists sort int not null default 1000;
alter table travel.packing_items add column if not exists default_id bigint references travel.default_items(id) on delete set null;
alter table travel.trip_items add column if not exists important boolean not null default false;
alter table travel.trip_items add column if not exists checked boolean not null default false;    -- ticked in the morning reminder
alter table travel.trip_items add column if not exists taken_off boolean not null default false;  -- the rider took it off this trip
alter table travel.trips add column if not exists new_list boolean not null default false;
alter table travel.trips add column if not exists morning_done date;                              -- the departure day the reminder was answered for
alter table travel.clothing_rules add column if not exists days_per_item numeric check (days_per_item > 0);

-- old: the name the item has on the list now, when it differs.
create temporary table d (sort int, name text, old text, category text, loc text, cond text, important boolean) on commit drop;
insert into d values
 (1, 'ID', 'ID / driver''s licence', 'Documents', 'bike', '', true),
 (2, 'Driver''s licence', null, 'Documents', 'bike', '', true),
 (3, 'Wallet & bank cards', null, 'Documents', 'bike', '', true),
 (4, 'Cash', null, 'Documents', 'bike', '', false),
 (5, 'Medical aid card', null, 'Documents', 'bike', '', false),
 (6, 'Passport', null, 'Documents', 'bike', 'border', true),
 (7, 'Required vehicle papers for border crossing', 'Vehicle licence papers', 'Documents', 'bike', 'border', true),
 (10, 'Phone charger', null, 'Electronics', 'bag', '', false),
 (11, 'Power bank', null, 'Electronics', 'bike', '', false),
 (12, 'Torch', null, 'Electronics', 'bag', '', false),
 (20, 'Toiletry bag', null, 'Toiletries and health', 'bag', '', false),
 (21, 'Toothbrush & toothpaste', null, 'Toiletries and health', 'bag', '', false),
 (22, 'Deodorant', null, 'Toiletries and health', 'bag', '', false),
 (23, 'Shower gel/soap', null, 'Toiletries and health', 'bag', '', false),
 (24, 'Shampoo', null, 'Toiletries and health', 'bag', '', false),
 (25, 'Hairbrush', null, 'Toiletries and health', 'bag', '', false),
 (26, 'Facecloth & bag', null, 'Toiletries and health', 'bag', '', false),
 (27, 'Medication', null, 'Toiletries and health', 'bike', '', true),
 (28, 'Sunscreen', null, 'Toiletries and health', 'bike', '', false),
 (29, 'Lip balm', null, 'Toiletries and health', 'bike', '', false),
 (30, 'Toilet paper', null, 'Toiletries and health', 'bike', '', false),
 (31, 'Small first-aid kit', null, 'Toiletries and health', 'bike', '', false),
 (40, 'Sunglasses', null, 'Shoes and extras', 'bike', '', false),
 (41, 'Comfortable shoes/sneakers', null, 'Shoes and extras', 'bag', '', false),
 (42, 'Open sandals', null, 'Shoes and extras', 'bag', '', false),
 (43, 'Hat(s)', null, 'Shoes and extras', 'bag', '', false),
 (44, 'Belt(s)', null, 'Shoes and extras', 'bag', '', false),
 (45, 'Spare bike key', null, 'Shoes and extras', 'bag', '', false),
 (46, 'Water and snacks', null, 'Shoes and extras', 'bike', '', false),
 (50, 'Puncture repair kit', null, 'Tools', 'bike', '', false),
 (51, 'Basic tool kit', null, 'Tools', 'bike', '', false),
 (52, 'Tyre inflator', null, 'Tools', 'bag', '', false),
 (53, 'Chain lube', null, 'Tools', 'bag', '', false),
 (54, 'Torque wrench', null, 'Tools', 'bag', 'support', false),
 (55, 'Socket set', null, 'Tools', 'bag', 'support', false),
 (56, 'Rear wheel lifter', 'Bike Rear-wheel Lifter', 'Tools', 'bag', 'support', false),
 (57, 'Complete tool box', null, 'Tools', 'bag', 'support', false),
 (58, 'Battery booster pack', null, 'Tools', 'bag', 'support', false),
 (60, 'Tent', null, 'Camping', 'bag', 'camping', false),
 (61, 'Sleeping bag', null, 'Camping', 'bag', 'camping', false),
 (62, 'Inflatable sleeping pad', null, 'Camping', 'bag', 'camping', false),
 (63, 'Pillow', null, 'Camping', 'bag', 'camping', false),
 (64, 'Headlamp', null, 'Camping', 'bag', 'camping', false),
 (65, 'Gas stove', 'Butane gas stove', 'Camping', 'bag', 'camping', false),
 (66, 'Gas', null, 'Camping', 'bag', 'camping', false),
 (67, 'Lighter', null, 'Camping', 'bag', 'camping', false),
 (68, 'Camp cooking set', null, 'Camping', 'bag', 'camping', false),
 (69, 'Mug and cutlery', null, 'Camping', 'bag', 'camping', false);

insert into travel.default_items (sort, name, category, modes, accommodations, default_location, bike_ok, border, important)
select sort, name, category,
  case when category = 'Tools' then '{motorcycle,moto_support}'::text[] when name like 'Required vehicle%' then '{car,motorcycle,moto_support}' else '{}' end,
  case when cond = 'camping' then '{Camping}'::text[] else '{}' end, loc, cond <> 'support', cond = 'border', important
from d order by sort on conflict do nothing;

-- The rider's own list. Sleeping bag was on it twice: the later one goes off.
update travel.packing_items p set active = false where lower(name) = 'sleeping bag'
  and exists (select 1 from travel.packing_items x where lower(x.name) = 'sleeping bag' and x.id < p.id);
-- Riding gear is each rider's own responsibility (Jesse, Dec 26).
update travel.packing_items set active = false where category = 'Riding gear';
-- Items that are on the Default list take its name, group and conditions. An item that was switched off stays off.
update travel.packing_items p set name = i.name, category = i.category, modes = i.modes, kinds = '{}', accommodations = i.accommodations,
  default_location = i.default_location, bike_ok = i.bike_ok, border = i.border, important = i.important, sort = i.sort, default_id = i.id
from d join travel.default_items i on i.sort = d.sort
where lower(p.name) = lower(coalesce(d.old, d.name)) and p.default_id is null
  and not exists (select 1 from travel.packing_items x where lower(x.name) = lower(p.name) and x.id < p.id);
-- The rider's own items come along on every trip; what was only for trips with a support vehicle stays so.
update travel.packing_items set kinds = '{}' where default_id is null;
update travel.packing_items set bike_ok = false, modes = '{}' where default_id is null and modes = '{moto_support}';
update travel.packing_items set category = case
    when name = 'Sleep Mask' then 'Toiletries and health' when category = 'Chargers' then 'Electronics'
    when category = 'Toiletries' then 'Toiletries and health' when category in ('General', 'Clothing') then 'Shoes and extras' else category end
where default_id is null;
-- Default items the rider doesn't have yet.
insert into travel.packing_items (name, category, modes, accommodations, default_location, bike_ok, border, important, sort, default_id)
select i.name, i.category, i.modes, i.accommodations, i.default_location, i.bike_ok, i.border, i.important, i.sort, i.id
from travel.default_items i where not exists (select 1 from travel.packing_items p where p.default_id = i.id or lower(p.name) = lower(i.name))
order by i.sort;

-- Clothing as days per item instead of items per day. per_day is kept in step, so the app that is live gives the same amounts.
update travel.clothing_rules set days_per_item = case when per_day < 1 then round(1 / per_day) else round(1 / per_day, 2) end
where per_day > 0 and days_per_item is null;
update travel.clothing_rules set days_per_item = 2, per_day = 0.5 where name = 'Pants / trousers' and per_day = 1; -- Jesse's own value
update travel.clothing_rules set name = 'Beanie' where name = 'Beanie & warm gloves';
commit;
