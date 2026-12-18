-- App-wide settings. laundry_days: clothing is packed for at most this many days; longer trips assume laundry.
create table if not exists travel.settings (key text primary key, value text not null);
insert into travel.settings (key, value) values ('laundry_days', '7') on conflict do nothing;
grant select, insert, update, delete on travel.settings to travel_app;
