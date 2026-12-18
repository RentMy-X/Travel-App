-- Travel App schema. Everything lives in its own "travel" schema.
create schema if not exists travel;
set search_path = travel;

-- Learned choice lists: trip kinds, activities, accommodation types.
create table if not exists options (
  id bigserial primary key,
  type text not null check (type in ('kind','activity','accommodation')),
  value text not null,
  sort int not null default 100,
  unique (type, value)
);

create table if not exists vehicles (
  id bigserial primary key,
  name text not null,
  kind text not null check (kind in ('car','motorcycle')),
  refuel_km int not null,          -- plan a stop around here
  max_km int not null,             -- never go further than this between stops
  active boolean not null default true
);

create table if not exists trips (
  id bigserial primary key,
  name text not null,
  kind text not null,
  direction text not null check (direction in ('return','sameday','circular','oneway')),
  mode text not null check (mode in ('air','car','motorcycle','moto_support','mixed')),
  start_date date not null,
  end_date date not null,
  activities text[] not null default '{}',
  status text not null default 'planning' check (status in ('planning','reviewed')),
  review_notes text,
  created_at timestamptz not null default now()
);

-- A place: {name, lat, lon}
create table if not exists legs (
  id bigserial primary key,
  trip_id bigint not null references trips(id) on delete cascade,
  seq int not null,
  day date not null,
  mode text not null check (mode in ('air','car','motorcycle','moto_support')),
  vehicle_id bigint references vehicles(id),
  support_vehicle_id bigint references vehicles(id),
  from_place jsonb not null,
  to_place jsonb not null,
  via jsonb not null default '[]',
  fuel jsonb,                       -- cached fuel plan
  fuel_at timestamptz
);

create table if not exists stays (
  id bigserial primary key,
  trip_id bigint not null references trips(id) on delete cascade,
  seq int not null,
  place jsonb not null,
  check_in date not null,
  check_out date not null,
  accommodation text
);

-- Weather per trip day, from MET Norway (forecast) or past-years average (seasonal).
create table if not exists weather_days (
  trip_id bigint not null references trips(id) on delete cascade,
  day date not null,
  place text not null,
  tmin numeric, tmax numeric, precip_mm numeric, rain_chance numeric, wind_ms numeric,
  symbol text,
  source text not null check (source in ('forecast','seasonal')),
  fetched_at timestamptz not null default now(),
  primary key (trip_id, day)
);

-- Master packing list. Empty condition arrays mean "always".
create table if not exists packing_items (
  id bigserial primary key,
  name text not null,
  category text not null default 'General',
  modes text[] not null default '{}',
  kinds text[] not null default '{}',
  activities text[] not null default '{}',
  accommodations text[] not null default '{}',
  qty int not null default 1,
  default_location text not null default 'bag' check (default_location in ('bag','bike','vehicle')),
  bike_ok boolean not null default true, -- false: too big or heavy for a motorcycle
  times_packed int not null default 0,
  times_unused int not null default 0,
  active boolean not null default true
);

-- Clothing quantity rules.
create table if not exists clothing_rules (
  id bigserial primary key,
  name text not null,
  per_day numeric not null default 0,
  fixed int not null default 0,
  min_qty int not null default 0,
  max_qty int,
  cond text not null default 'always' check (cond in ('always','cold','hot','rain','activity','kind','mode')),
  cond_value text,                 -- temp threshold, activity name, kind or mode
  sort int not null default 100,
  active boolean not null default true
);

create table if not exists trip_items (
  id bigserial primary key,
  trip_id bigint not null references trips(id) on delete cascade,
  item_id bigint references packing_items(id) on delete set null,
  rule_id bigint references clothing_rules(id) on delete set null,
  name text not null,
  category text not null default 'General',
  qty numeric not null default 1,
  location text not null default 'bag' check (location in ('bag','bike','vehicle')),
  source text not null default 'list' check (source in ('list','clothing','added','forgot')),
  packed boolean not null default false,
  unused boolean not null default false,
  qty_manual boolean not null default false, -- set when Jesse changes a clothing amount by hand
  removed boolean not null default false,    -- clothing removed from this trip; kept so the rules don't add it back
  sort int not null default 100,
  unique (trip_id, rule_id)
);

create table if not exists check_templates (
  id bigserial primary key,
  text text not null,
  modes text[] not null default '{}',
  sort int not null default 100,
  active boolean not null default true
);

create table if not exists trip_checks (
  id bigserial primary key,
  trip_id bigint not null references trips(id) on delete cascade,
  text text not null,
  done boolean not null default false,
  sort int not null default 100
);

create index if not exists legs_trip on legs(trip_id);
create index if not exists stays_trip on stays(trip_id);
create index if not exists items_trip on trip_items(trip_id);
create index if not exists checks_trip on trip_checks(trip_id);

-- Lock the schema away from the public API roles.
revoke all on schema travel from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname='anon') then execute 'revoke all on schema travel from anon, authenticated'; end if;
end $$;

-- ---------- Seed ----------
insert into options(type,value,sort) values
 ('kind','Business',1),('kind','Leisure',2),('kind','Mixed',3),
 ('activity','Meetings',1),('activity','Formal dinner',2),('activity','Gym',3),('activity','Swimming',4),('activity','Hiking',5),('activity','Off-road riding',6),
 ('accommodation','Hotel',1),('accommodation','Guesthouse / B&B',2),('accommodation','Camping',3),('accommodation','Friends / family',4),('accommodation','Self-catering',5)
on conflict do nothing;

insert into vehicles(name,kind,refuel_km,max_km)
select * from (values ('Land Rover','car',400,500),('Ford Ranger','car',400,500),('CFMoto 250 Dual','motorcycle',200,250)) v(name,kind,refuel_km,max_km)
where not exists (select 1 from vehicles);

insert into packing_items(name,category,modes,kinds,activities,accommodations,default_location)
select * from (values
 ('ID / driver''s licence','Documents','{}'::text[],'{}'::text[],'{}'::text[],'{}'::text[],'bag'),
 ('Wallet & bank cards','Documents','{}','{}','{}','{}','bag'),
 ('Passport','Documents','{air}','{}','{}','{}','bag'),
 ('Vehicle licence papers','Documents','{car,motorcycle,moto_support}','{}','{}','{}','bag'),
 ('Phone charger','Chargers','{}','{}','{}','{}','bag'),
 ('Power bank','Chargers','{}','{}','{}','{}','bag'),
 ('Laptop + charger','Chargers','{}','{Business}','{}','{}','bag'),
 ('Toiletry bag','Toiletries','{}','{}','{}','{}','bag'),
 ('Toothbrush & toothpaste','Toiletries','{}','{}','{}','{}','bag'),
 ('Deodorant','Toiletries','{}','{}','{}','{}','bag'),
 ('Medication','Toiletries','{}','{}','{}','{}','bag'),
 ('Sunscreen','Toiletries','{}','{}','{}','{}','bag'),
 ('Sunglasses','General','{}','{}','{}','{}','bag'),
 ('Helmet','Riding gear','{motorcycle,moto_support}','{}','{}','{}','bike'),
 ('Riding jacket & pants','Riding gear','{motorcycle,moto_support}','{}','{}','{}','bike'),
 ('Riding gloves','Riding gear','{motorcycle,moto_support}','{}','{}','{}','bike'),
 ('Riding boots','Riding gear','{motorcycle,moto_support}','{}','{}','{}','bike'),
 ('Puncture repair kit','Tools','{motorcycle,moto_support}','{}','{}','{}','bike'),
 ('Sleeping bag','Camping','{}','{}','{}','{Camping}','vehicle'),
 ('Tent','Camping','{}','{}','{}','{Camping}','vehicle'),
 ('Headlamp','Camping','{}','{}','{}','{Camping}','vehicle')
) v where not exists (select 1 from packing_items);

insert into clothing_rules(name,per_day,fixed,min_qty,max_qty,cond,cond_value,sort)
select * from (values
 ('Pants / trousers',1.0,0,1,null::int,'always',null::text,1),
 ('Shirts / tops',1.5,0,1,null,'always',null,2),
 ('Underwear',1.0,0,1,null,'always',null,3),
 ('Socks (pairs)',1.0,0,1,null,'always',null,4),
 ('Sleepwear',0,1,1,null,'always',null,5),
 ('Shorts',0.5,0,1,null,'hot','25',6),
 ('Warm jacket / fleece',0,1,1,1,'cold','12',7),
 ('Jersey / long-sleeve layer',0.3,0,1,3,'cold','15',8),
 ('Beanie & warm gloves',0,1,1,1,'cold','5',9),
 ('Rain jacket',0,1,1,1,'rain','40',10),
 ('Swimwear',0,1,1,1,'activity','Swimming',11),
 ('Gym kit (sets)',0.5,0,1,null,'activity','Gym',12),
 ('Formal outfit',0,1,1,1,'activity','Formal dinner',13),
 ('Blazer / suit jacket',0,1,1,1,'kind','Business',14),
 ('Smart shoes',0,1,1,1,'kind','Business',15)
) v where not exists (select 1 from clothing_rules);

insert into check_templates(text,modes,sort)
select * from (values
 ('Passport valid 6+ months past return date','{air}'::text[],1),
 ('Visa / entry requirements checked','{air}',2),
 ('Online check-in done, boarding pass on phone','{air}',3),
 ('Luggage weight within limit','{air}',4),
 ('Liquids in 100 ml bottles, in clear bag','{air}',5),
 ('Driver''s licence valid','{car,motorcycle,moto_support}',10),
 ('Vehicle licence disc valid','{car,motorcycle,moto_support}',11),
 ('Tyre pressure checked (incl. spare)','{car,moto_support}',12),
 ('Oil and water checked','{car,moto_support}',13),
 ('Jack, wheel spanner and tools in vehicle','{car,moto_support}',14),
 ('Motorcycle tyre pressure checked','{motorcycle,moto_support}',20),
 ('Chain tension and lube','{motorcycle,moto_support}',21),
 ('Bike oil level checked','{motorcycle,moto_support}',22),
 ('Lights, indicators and brakes working','{motorcycle,moto_support}',23),
 ('Fuel tank full','{car,motorcycle,moto_support}',30),
 ('Route loaded in GPS app','{car,motorcycle,moto_support}',31),
 ('Someone knows your route and ETA','{motorcycle,moto_support}',32),
 ('House locked, alarm set','{}',40)
) v where not exists (select 1 from check_templates);
