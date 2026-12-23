-- Dec 23: the rider's choice between a shorter, rougher route and the usual longer one, for the day's places it was made for.
alter table travel.legs add column if not exists route_choice text;
alter table travel.legs add column if not exists route_for text;
