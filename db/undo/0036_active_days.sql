-- Takes back db/0036. The saved totals of riders who have left are lost.
begin;
drop trigger if exists save_active_days on travel.usage;
drop function if exists travel.on_usage(), travel.save_active_days(date);
drop table if exists travel.active_days;
commit;
