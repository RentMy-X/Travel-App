-- Dec 28: riders who fill in the Google Form for the beta test arrive on the Admin page (Sign-ups).
-- An addition: the app that is live keeps working while this runs, and the new version works without it (the row is simply not there).
begin;
create table if not exists travel.signups (
  id bigserial primary key,
  response_id text not null unique,            -- Google's own number for the answers, so that the same ones never come in twice
  name text,
  phone text,                                  -- as the rider typed it
  answers jsonb,                               -- [[question, answer], ...] in the order of the form
  status text not null default 'new' check (status in ('new', 'waiting', 'declined', 'deleted')),
  invited_id bigint references travel.riders(id) on delete set null, -- the invitation, and later the login, made from it
  sent_at timestamptz not null,
  deleted_at timestamptz,                      -- deleted here: nothing personal is left, only the number, until Google's copy is gone too
  check (status = 'deleted' or (name is not null and answers is not null)),
  check (status <> 'deleted' or (name is null and phone is null and answers is null))
);
-- The key that the form's script shows. Only a scrambled copy is kept; one row at most.
create table if not exists travel.signup_key (
  only_one boolean primary key default true check (only_one),
  key text not null,
  made_at timestamptz not null default now(),
  seen_at timestamptz                          -- when the form last reported, every hour if all is well
);
grant select, insert, update, delete on travel.signups, travel.signup_key to travel_app;
grant usage, select on sequence travel.signups_id_seq to travel_app;
-- Behind the same door as the logins (db/0026_riders_lock.sql): only the code for sign-ups and logins gets in.
do $$
declare t text;
begin
  foreach t in array array['signups', 'signup_key'] loop
    execute format('alter table travel.%I enable row level security', t);
    execute format('drop policy if exists door on travel.%I', t);
    execute format('create policy door on travel.%I to travel_app using (current_setting(''travel.door'', true) = ''open'') with check (current_setting(''travel.door'', true) = ''open'')', t);
  end loop;
end $$;
commit;
