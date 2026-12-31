-- The new packing list (Jesse, Dec 31): weather and activities are two separate choices, and an item can have several activities.
-- Only adds columns, nothing that riders have is changed. Run it before the app that uses it goes live: the app from before keeps working.
begin;
-- Clothing: activities next to the weather (cond), the heading it stands under, and what other items already have.
alter table travel.clothing_rules
  add column if not exists activities text[] not null default '{}',   -- packed when at least one of them is planned; empty: whatever is planned
  add column if not exists category text not null default 'Clothing',
  add column if not exists important boolean not null default false,
  add column if not exists default_location text not null default 'bag' check (default_location in ('bag', 'bike', 'vehicle'));
-- Other items: the weather next to the activities. cond_value: the temperature in °C, or the chance of rain.
alter table travel.packing_items
  add column if not exists cond text not null default 'always' check (cond in ('always', 'cold', 'hot', 'rain')),
  add column if not exists cond_value text;
alter table travel.default_items
  add column if not exists cond text not null default 'always' check (cond in ('always', 'cold', 'hot', 'rain')),
  add column if not exists cond_value text;
commit;
