-- Icon colour per motorcycle (Jesse, Dec 22).
alter table travel.vehicles add column if not exists icon_color text not null default 'orange';
