# Travel App

Jesse's personal trip planner. Phone-first web app (add it to the home screen).

- **New trip wizard:** kind → direction → mode → places → dates → accommodation → activities.
- **Weather:** YR / MET Norway forecast up to ~9 days ahead; further out, the average of the same dates over the last 5 years (Open-Meteo archive), replaced by the forecast automatically as the date nears.
- **Clothing:** quantities from editable rules (per day, fixed, min/max; conditions on cold, heat, rain, activity, trip kind or mode).
- **Packing list:** built from a master list filtered by mode, kind, activities and accommodation. Items added on a trip can be remembered. Motorcycle + support vehicle trips split items between the bike and the vehicle.
- **Fuel stops:** route from OSRM (OpenStreetMap), fuel stations from Overpass, stops chosen from each vehicle's refuel distance and maximum range.
- **Tips:** "Add a tip" saves the spot with one tap; details, a photo or another place can be added later. Tips wait on the phone without signal (`src/lib/tipStore.ts`, `public/sw.js`). Fuel tips change the fuel stops (`src/lib/tips.ts`); all others are shown on days that pass the spot. The app asks for missing details only at a standstill of 10 minutes, by GPS speed while it is open (`src/lib/motion.ts`).
- **Before you go:** pre-departure checklist by mode.
- **Review:** mark unused items, add forgotten ones, write notes. Feeds later trips.

Stack: Next.js on Vercel, Postgres in a separate `travel` schema of the RentMy-X Supabase project, accessed only server-side by the restricted `travel_app` role. Schema and seed: `db/0001_init.sql`.

Environment: see `.env.example`.
