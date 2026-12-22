-- Jesse, Dec 22: the title is what the rider typed; the route is shown under it by the app. Put back the old names, without the app-added "(Leisure)".
update travel.trips set name = trim(regexp_replace(old_name, ' \((Leisure|Business|Mixed)\)$', '')) where old_name is not null;
