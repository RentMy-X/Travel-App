-- Icon per motorcycle: superbike, adventure or offroad (Jesse, Dec 22).
alter table travel.vehicles add column if not exists icon text not null default 'superbike';
