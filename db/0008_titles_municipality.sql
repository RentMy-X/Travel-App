-- Leave municipality wording out of trip titles.
update travel.trips set name = regexp_replace(name, ' (Local|Metropolitan|District) Municipality', '', 'g') where name ~ ' (Local|Metropolitan|District) Municipality';
