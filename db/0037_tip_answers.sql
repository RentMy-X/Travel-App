-- Riders agree with or dispute an approved tip (Jesse, Dec 30). Run it before the app that uses it goes live: the app from before keeps working.
begin;
create table if not exists travel.tip_answers (
  tip_id bigint not null references travel.tips(id) on delete cascade,
  rider_id bigint not null default travel.me() references travel.riders(id) on delete cascade,
  agrees boolean not null,
  reason text check (reason in ('gone', 'place', 'details', 'other')),
  note text not null default '' check (length(note) <= 500),
  settled_at timestamptz,                      -- an admin looked at this dispute and kept the tip
  answered_at timestamptz not null default now(),
  primary key (tip_id, rider_id),              -- one answer per rider, which they can change
  check (agrees = (reason is null))            -- a dispute has a reason, an agreement has none
);
create index if not exists tip_answers_rider on travel.tip_answers (rider_id);

-- Only about an approved tip of somebody else. Only an admin settles a dispute; a changed answer has to be looked at again.
create or replace function travel.check_tip_answer() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if travel.me() is null then return new; end if;
  if tg_op = 'UPDATE' and (new.tip_id, new.rider_id) is distinct from (old.tip_id, old.rider_id) then
    raise insufficient_privilege using message = 'an answer stays with its tip and its rider';
  end if;
  if new.rider_id <> travel.me() then
    if tg_op = 'INSERT' or not travel.is_admin() or (new.agrees, new.reason, new.note, new.answered_at) is distinct from (old.agrees, old.reason, old.note, old.answered_at) then
      raise insufficient_privilege using message = 'only the rider changes their own answer';
    end if;
    return new;
  end if;
  if not exists (select 1 from travel.tips where id = new.tip_id and status = 'approved' and rider_id is distinct from new.rider_id) then
    raise insufficient_privilege using message = 'this tip can''t be answered';
  end if;
  if tg_op = 'INSERT' or (new.agrees, new.reason, new.note) is distinct from (old.agrees, old.reason, old.note) then new.settled_at := null; new.answered_at := now();
  elsif not travel.is_admin() then new.settled_at := old.settled_at; end if;
  return new;
end $$;
drop trigger if exists check_tip_answer on travel.tip_answers;
create trigger check_tip_answer before insert or update on travel.tip_answers for each row execute function travel.check_tip_answer();

-- Answers are about the tip as it was: they go when its rider changes it.
create or replace function travel.forget_tip_answers() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from travel.tip_answers where tip_id = new.id;
  return null;
end $$;
drop trigger if exists forget_tip_answers on travel.tips;
create trigger forget_tip_answers after update on travel.tips for each row
  when ((new.status = 'new' and old.status <> 'new') or (new.lat, new.lon, new.type, new.fuel_status, new.note) is distinct from (old.lat, old.lon, old.type, old.fuel_status, old.note)) execute function travel.forget_tip_answers();

-- As in 0025, but an admin can stop sharing a tip of their own too, when riders dispute it. Until they change it: then it is approved again.
create or replace function travel.check_tip() returns trigger language plpgsql set search_path = '' as $$
begin
  if travel.me() is null then return new; end if;
  if travel.is_admin() then
    if new.rider_id = travel.me() then
      if tg_op = 'UPDATE' and old.status = 'approved' and new.status = 'rejected' then return new; end if;
      new.status := case when new.type is null then 'new' else 'approved' end;
      new.approved_by := null; new.approved_at := case when new.type is null then null else now() end;
    end if;
  elsif tg_op = 'INSERT' or (new.lat, new.lon, new.radius_m, new.place, new.type, new.fuel_status, new.note, new.spotted_at, new.source, new.status, new.approved_by, new.approved_at)
      is distinct from (old.lat, old.lon, old.radius_m, old.place, old.type, old.fuel_status, old.note, old.spotted_at, old.source, old.status, old.approved_by, old.approved_at) then
    new.status := 'new'; new.approved_by := null; new.approved_at := null;
  end if;
  return new;
end $$;

-- For every rider: numbers only, never who answered what.
create or replace function travel.tip_answer_totals() returns table (tip_id bigint, agree int, total int) language sql stable security definer set search_path = '' as $$
  select a.tip_id, (count(*) filter (where a.agrees))::int, count(*)::int from travel.tip_answers a join travel.tips t on t.id = a.tip_id
  where travel.me() is not null and (t.status = 'approved' or t.rider_id = travel.me()) group by a.tip_id
$$;

-- When the rider was thanked for an approved tip or answer about a road (Jesse, Dec 30). For an update after this one; empty: not yet.
alter table travel.tips add column if not exists thanked_at timestamptz;
alter table travel.road_fixes add column if not exists thanked_at timestamptz;

alter table travel.tip_answers enable row level security;
drop policy if exists see on travel.tip_answers; drop policy if exists add on travel.tip_answers; drop policy if exists change on travel.tip_answers; drop policy if exists remove on travel.tip_answers;
create policy see on travel.tip_answers for select to travel_app using (rider_id = (select travel.me()) or (select travel.is_admin()));
create policy add on travel.tip_answers for insert to travel_app with check (rider_id = (select travel.me()));
create policy change on travel.tip_answers for update to travel_app using (rider_id = (select travel.me()) or (select travel.is_admin())) with check (rider_id = (select travel.me()) or (select travel.is_admin()));
create policy remove on travel.tip_answers for delete to travel_app using (rider_id = (select travel.me()));
grant select, insert, update, delete on travel.tip_answers to travel_app;
revoke all on function travel.check_tip_answer(), travel.forget_tip_answers(), travel.tip_answer_totals() from public;
grant execute on function travel.tip_answer_totals() to travel_app;
commit;
