-- Dec 26: "Keep it a short day". The rider's answer to "A short day, then a long one": the places of the two days it was
-- given for, so that the question comes back once one of them changes. Numbered before 0025 and 0026, the rider logins (PR 20).
-- An addition, so the app that is live keeps working while this runs.
alter table travel.legs add column if not exists short_ok text;
