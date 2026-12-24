-- Dec 24: ferry days. The rider's ferry-or-road choice (for the day's places) and how much of the day the ferry takes (for the route length).
alter table travel.legs add column if not exists ferry_choice text;
alter table travel.legs add column if not exists ferry_choice_for text;
alter table travel.legs add column if not exists ferry_time text;
alter table travel.legs add column if not exists ferry_time_for int;
