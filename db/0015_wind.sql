-- Dec 22: last headwind check per riding day (only days in the next few days are checked).
alter table travel.legs add column if not exists wind jsonb;
