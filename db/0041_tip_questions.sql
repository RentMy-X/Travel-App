-- Jan 1 2027: an admin asks a rider about a tip before it is approved, and the rider answers in the app (Jesse). Every message is kept.
-- An addition: the app that is live keeps working while this runs, and the new version works without it (then nobody can ask).
begin;
create table if not exists travel.tip_messages (
  id bigint generated always as identity primary key,
  tip_id bigint not null,                                                     -- not a reference: the record stays when the rider deletes the tip
  rider_id bigint not null references travel.riders(id) on delete cascade,    -- whose tip it is, not who wrote this
  about text not null,                                                        -- what the tip was about when this was sent
  from_admin boolean not null,
  author text not null,
  body text not null check (length(body) between 1 and 1000),
  sent_at timestamptz not null default now()
);
create index if not exists tip_messages_tip on travel.tip_messages (tip_id, id);
create index if not exists tip_messages_rider on travel.tip_messages (rider_id);

-- Only about a finished tip that waits for the check. An admin asks about somebody else's; the rider answers a question about their own.
-- Whose tip, who wrote it and when are filled in here, so that no screen can make them up.
create or replace function travel.check_tip_message() returns trigger language plpgsql security definer set search_path = '' as $$
declare owner bigint;
begin
  if travel.me() is null then return new; end if;
  select rider_id into owner from travel.tips where id = new.tip_id and status = 'new' and type is not null;
  if owner is null or (case when new.from_admin then not travel.is_admin() or owner = travel.me()
    else owner <> travel.me() or not coalesce((select m.from_admin from travel.tip_messages m where m.tip_id = new.tip_id order by m.id desc limit 1), false) end) then
    raise insufficient_privilege using message = 'no message about this tip';
  end if;
  new.rider_id := owner; new.sent_at := now();
  select name into new.author from travel.riders where id = travel.me();
  return new;
end $$;
drop trigger if exists check_tip_message on travel.tip_messages;
create trigger check_tip_message before insert on travel.tip_messages for each row execute function travel.check_tip_message();
revoke all on function travel.check_tip_message() from public;

alter table travel.tip_messages enable row level security;
drop policy if exists see on travel.tip_messages; drop policy if exists add on travel.tip_messages;
create policy see on travel.tip_messages for select to travel_app using (rider_id = (select travel.me()) or (select travel.is_admin()));
create policy add on travel.tip_messages for insert to travel_app with check (case when from_admin then (select travel.is_admin()) else rider_id = (select travel.me()) end);
-- A record: it can't be changed or taken away by the app.
revoke all on travel.tip_messages from travel_app;
grant select, insert on travel.tip_messages to travel_app;

-- An admin can edit a finished tip that waits for the check, so its photo too.
drop policy if exists admin on travel.tip_photos;
create policy admin on travel.tip_photos to travel_app using ((select travel.is_admin()) and exists (select 1 from travel.tips t where t.id = tip_id and t.type is not null and t.status = 'new'))
  with check ((select travel.is_admin()) and exists (select 1 from travel.tips t where t.id = tip_id and t.type is not null and t.status = 'new'));
commit;
