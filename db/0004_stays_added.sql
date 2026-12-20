-- Stays added later with "Add an overnight stop" (these may be moved by the app's balancing suggestion).
alter table travel.stays add column if not exists added boolean not null default false;
