# Travel App

Jesse's personal trip planner. Phone-first web app (add it to the home screen).

- **New trip wizard:** name (required) → kind → direction → mode → places → dates → accommodation → activities.
- **Weather:** YR / MET Norway forecast up to ~9 days ahead; further out, the average of the same dates over the last 5 years (Open-Meteo archive), replaced by the forecast automatically as the date nears.
- **Clothing:** amounts from editable rules (days one item lasts, or a fixed number; smallest and largest; conditions on cold, heat, rain or activity).
- **Packing list:** every rider has their own list (`packing_items`), which starts from the Default list (`default_items`, changed only by an admin, see `src/lib/admin.ts`). Items can be limited to border, camping or support-vehicle trips; border items follow the planned route (`syncList` in `src/lib/trips.ts`). Important items come back as a reminder on the morning of departure.
- **Fuel stops:** route from OSRM (OpenStreetMap), fuel stations from Overpass, stops chosen from each vehicle's refuel distance and maximum range.
- **Gravel:** the day's gravel road and road with an unknown surface, for Africa south of the equator (`src/lib/surface.ts`, `src/lib/gravel.ts`). Both count at 30, 40 or 50 km/h for the riding hours, by the rider's level in Settings (`gravel_level`, beginner until they choose) or, on a trip in a group, the lowest level in the group (`trips.group_level`, `src/lib/levels.ts`). The screens don't mention the speeds. The data is `data/roads.bin`, made from [Overture Maps](https://overturemaps.org) (OpenStreetMap data, ODbL) by `scripts/roads/build.py`: run it again for newer roads, and raise `SURFACE_V` so that saved days are measured again. A rider can correct a road (`road_fixes`); others see that after an admin's check.
- **Tar or gravel:** a rider can ask for mostly tar or mostly gravel, for a trip (`trips.road_pref`) or a day (`legs.road_pref`), in the same area. The map service can't do that, so `src/lib/finder.ts` looks for the road itself in `data/roads.bin`, and `liked` in `src/lib/fuel.ts` uses it when it is really better than the usual road. Borders are only crossed where the usual road does, and small roads in national parks are avoided, because many parks don't allow motorcycles. Its riding time counts tar in towns at town speeds (`TOWN_KMH`); where the towns are comes from `src/data/towns.json`, made by `scripts/roads/towns.py`.
- **Send to Beeline:** a day's road as a GPX file with one track (`src/lib/gpx.ts`, `/api/legs/[id]/gpx`), looked up again in full detail. Beeline has no link for other apps, so the rider opens the file there. Fuel stops don't come along. If Beeline can't load a long day, the same road in two parts.
- **Trip alerts:** a small Android app (`android/`, with its own README) that speaks a day's fuel stops behind the navigation app. It reads `/api/alerts` and `/api/legs/[id]/alerts`.
- **Slow travel:** a rider can fill in their own most km a day, for a trip (`trips.pace = 'own'` with `trips.own_km`) or for one day (`legs.own_km`, `src/lib/ownDay.ts`, which ends the day in a closer town). What comes off for a border, a visit or twisty road comes off the bike's limit, and the lower of the two counts; the riding hours still count too. Up to a tenth over isn't marked, and a day without a town in reach says so. Those days stay off motorways (`calmer` in `src/lib/fuel.ts`): Geoapify only avoids them for cars, so that road is a car's; the backup map service can't, and then the day has the usual road.
- **Scenic roads:** on a leisurely trip or one with the rider's own maximum, the app goes through well-known towns and over scenic roads by itself (`src/lib/scenicRoads.ts`), at most 25% or 20% longer than the direct road, without more gravel, and with an extra day (one each way) only on a trip without dates. The towns are places on the way with `scenic`, so routes, fuel stops and Beeline follow. "Take the direct road" does without, for the trip (`ride: "direct"` where its rides start) or a day. Not on trips with mostly gravel. Trips planned before keep their road until their towns are chosen again. The towns are in `src/data/known-towns.json`, made by `scripts/towns/known.py` from [Overture Maps](https://overturemaps.org) places (CDLA-Permissive 2.0, Apache 2.0, CC0) and divisions (OpenStreetMap data, ODbL) and [GeoNames](https://www.geonames.org) (CC BY 4.0). The roads are in `src/data/scenic-roads.json`, written by hand, for South Africa and the USA (chosen from the [national scenic byways](https://www.fhwa.dot.gov/hep/scenic_byways/designations)). A road with `months` closes in winter and is used only when the whole trip falls in them, so never without dates. A road with `closed` isn't used until `closed` and `why` are taken out.
- **Towns, not suburbs:** where the app itself names a place, a suburb goes by its city (`src/lib/cities.ts`). City list: [GeoNames](https://www.geonames.org), CC BY 4.0. Places the rider picks keep their own name.
- **Tips:** "Add a tip" saves the spot with one tap; details, a photo or another place can be added later. Tips wait on the phone without signal (`src/lib/tipStore.ts`, `public/sw.js`). Fuel tips change the fuel stops (`src/lib/tips.ts`); all others are shown on days that pass the spot. The app asks for missing details only at a standstill of 10 minutes, by GPS speed while it is open (`src/lib/motion.ts`).
- **Units:** each rider sees and types kilometres or miles, and °C or °F (Settings, `src/lib/units.ts`, kept in `settings` under `units`). The database, the planning, the addresses and Trip alerts stay in km and °C.
- **Sign-ups:** riders ask to join through a Google Form. A script in the form (made on the Admin page, `formScript` in `src/lib/signups.ts`) sends all answers to `/api/signups` after each one and every hour, with a key of which the app keeps only a scrambled copy. An admin invites from the list; answers deleted there are deleted in the form too. Whoever signs up after the first group was full (`FULL` in `src/lib/signups.ts`) comes under Waiting List.
- **Page for beta riders:** `/beta` (`src/app/beta`), open without a login, with a button to the Google Form. The Facebook posts link to it.
- **Beta test:** testers who plan a trip, ride two days and give feedback by 28 February 2027 get 6 months free (`src/lib/beta.ts`). The app asks "Did you ride today?" from 15:00 and never follows anyone. The questionnaires are in `src/lib/betaForms.ts`. Admins see three ticks and the feedback per tester (`/admin/beta`), not the trips or dates.
- **Last opened:** at the top of each rider's page, admins see how long ago that rider last opened the app (`lastOpened` in `src/lib/riders.ts`, from `travel.usage`, one row per rider per day). It stays after the beta test. `/privacy` says so.
- **Before you go:** pre-departure checklist by mode.
- **Review:** mark unused items, add forgotten ones, write notes. Feeds later trips.

Stack: Next.js on Vercel, Postgres in a separate `travel` schema of the RentMy-X Supabase project, accessed only server-side by the restricted `travel_app` role. Schema and seed: `db/0001_init.sql`.

Environment: see `.env.example`.

## Riders and logins

Every record belongs to a rider (`rider_id`). Two locks keep riders apart: the app checks each number it gets (`src/lib/own.ts`), and the database itself refuses rows of another rider (`db/0026_riders_lock.sql`). Queries go through `sql` in `src/lib/db.ts`, which tells the database who is asking; logins are only in `src/lib/riders.ts`. New riders join by an invitation link from the admin page.

Tests, on a throwaway Postgres 16 on your own computer (never the live database):

    npm run build         # also checks that every page can open (test/build.mjs); don't change files while it runs, or delete .next afterwards
    npm run test:riders   # another rider tries every page, address and action; fails if a new one has no check yet
    npm run test:beta     # the beta test from the first ride to the 6 free months, on several days between January and March
    npm run test:onescreen # what the app asks fits on one screen of a small phone, step by step
    npm run test:sort     # the orders of My Trips, in a phone-sized browser
    npm run test:switch   # the change of the database and the way back, without losing a row

`vercel.json` runs the app in Dublin, next to the database, and builds only what goes live: branches named `claude/...` get no test build, because each one counts towards Vercel's 100 a day.
