-- Dec 27: riders say what a road is really like (tar or gravel), and which they like best; and how used a group is to gravel. Additions only, so the app that is live keeps working while this runs.
begin;
create table if not exists travel.road_fixes (
  id bigserial primary key,
  rider_id bigint default travel.me() references travel.riders(id) on delete set null,
  surface text not null check (surface in ('tar', 'gravel')),
  line jsonb not null,                         -- [[lat, lon], ...], a point about every 100 m
  place text not null,                         -- "Lundazi to Chama", for the admin
  km int not null,
  status text not null default 'new' check (status in ('new', 'approved', 'rejected')),
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists road_fixes_rider on travel.road_fixes (rider_id);

-- As with tips: only an admin can approve, an admin's own answers are approved at once, and a changed answer waits for a new check.
create or replace function travel.check_road_fix() returns trigger language plpgsql set search_path = '' as $$
begin
  if travel.me() is null then return new; end if;
  if tg_op = 'UPDATE' and new.rider_id is not null and new.rider_id is distinct from old.rider_id then
    raise insufficient_privilege using message = 'an answer about a road stays with the rider who gave it';
  end if;
  if travel.is_admin() then
    if new.rider_id = travel.me() then new.status := 'approved'; new.approved_by := null; new.approved_at := now(); end if;
  elsif tg_op = 'INSERT' or (new.surface, new.line, new.place, new.km, new.status, new.approved_by, new.approved_at)
      is distinct from (old.surface, old.line, old.place, old.km, old.status, old.approved_by, old.approved_at) then
    new.status := 'new'; new.approved_by := null; new.approved_at := null;
  end if;
  return new;
end $$;
drop trigger if exists check_road_fix on travel.road_fixes;
create trigger check_road_fix before insert or update on travel.road_fixes for each row execute function travel.check_road_fix();

grant select, insert, update, delete on travel.road_fixes to travel_app;
grant usage, select on sequence travel.road_fixes_id_seq to travel_app;
revoke all on function travel.check_road_fix() from public;
alter table travel.road_fixes enable row level security;
drop policy if exists see on travel.road_fixes; drop policy if exists add on travel.road_fixes; drop policy if exists change on travel.road_fixes; drop policy if exists remove on travel.road_fixes;
create policy see on travel.road_fixes for select to travel_app using (rider_id = (select travel.me()) or status = 'approved' or (select travel.is_admin()));
create policy add on travel.road_fixes for insert to travel_app with check (rider_id = (select travel.me()));
create policy change on travel.road_fixes for update to travel_app using (rider_id = (select travel.me()) or (select travel.is_admin())) with check (rider_id = (select travel.me()) or (select travel.is_admin()));
create policy remove on travel.road_fixes for delete to travel_app using (rider_id = (select travel.me()));

-- As in 0025, with the answers about roads: approved ones stay without a name, like tips.
create or replace function travel.remove_rider(who bigint) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if who is null or travel.me() is null or not (who = travel.me() or travel.is_admin()) then return false; end if;
  perform 1 from travel.riders where is_admin order by id for update;
  if not exists (select 1 from travel.riders where is_admin and not blocked and joined_at is not null and id <> who) then return false; end if;
  delete from travel.tips where rider_id = who and status <> 'approved';
  update travel.tips set rider_id = null, added_by = 'removed' where rider_id = who;
  delete from travel.road_fixes where rider_id = who and status <> 'approved';
  update travel.road_fixes set rider_id = null where rider_id = who;
  delete from travel.trips where rider_id = who;
  delete from travel.vehicles where rider_id = who;
  delete from travel.riders where id = who;
  return found;
end $$;

-- Mostly tar or mostly gravel, for a whole trip or for one day ("usual": this day doesn't follow the trip). In this file so that
-- the database needs one visit only.
alter table travel.trips add column if not exists road_pref text check (road_pref in ('tar', 'gravel'));
alter table travel.legs add column if not exists road_pref text check (road_pref in ('usual', 'tar', 'gravel'));

-- The lowest level on gravel in a group, for that trip only. The rider's own level is in travel.settings (gravel_level).
alter table travel.trips add column if not exists group_level text check (group_level in ('beginner', 'intermediate', 'experienced'));
commit;
