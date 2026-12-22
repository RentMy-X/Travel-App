-- Why the last automatic fuel planning of a day failed (shown on the day until it is planned).
alter table travel.legs add column if not exists fuel_error text;
