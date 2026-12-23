-- Dec 23: the rider's answer to the twisty-day suggestion ("accept" lowers that day's limit), for the route length it was given for.
alter table travel.legs add column if not exists twisty_choice text;
alter table travel.legs add column if not exists twisty_for int;
