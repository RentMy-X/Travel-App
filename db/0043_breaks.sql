-- Jan 1: "Time for breaks" on one riding day, in minutes (Jesse). An addition, so the app that is live keeps working while this runs. The new version needs it before it goes live.
alter table travel.legs add column if not exists break_min int check (break_min in (30, 60, 120));
