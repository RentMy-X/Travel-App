// Made-up data for one rider: something in every table, all of it recognisable by `mark` (names, towns, notes).
export const TABLES = ["trips", "vehicles", "options", "settings", "packing_items", "clothing_rules", "check_templates", "skipped_stations", "legs", "stays", "weather_days", "trip_items", "trip_checks", "town_work", "trip_undo", "tips", "road_fixes", "tip_answers", "tip_messages", "beta_days", "beta_feedback"];
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
export const JPEG = Buffer.from("ffd8ffe000104a46494600010100000100010000ffd9", "hex");
export const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** `b`: the first number for this rider's rows, so that tests know every id. Runs as the database's owner, not as the app. */
export async function seed(sql, rider, b, mark) {
  const P = (name, lat, lon) => ({ name: `${mark}-${name}`, lat, lon });
  const A = P("Start", -26.14, 28.0), B = P("Middle", -28.23, 28.42), C = P("Far", -29.2, 27.45);
  const line = (x, y) => Array.from({ length: 21 }, (_, i) => [x.lat + ((y.lat - x.lat) * i) / 20, x.lon + ((y.lon - x.lon) * i) / 20]);
  const fuel = (x, y, km) => ({ route_km: km, line: line(x, y), stops: [{ name: `${mark}-Fuel`, km: km / 2, lat: (x.lat + y.lat) / 2, lon: (x.lon + y.lon) / 2, detour_km: 0, options: [] }], max_km: 300, refuel_km: 250, final_gap_km: km / 2, dest_fuel: true, start_used: 0, warnings: [], vehicle: `${mark}-Bike`, surface: { v: 1, sig: "", gravel: [[10, 20, 10]], unknown: [], told: [] } });
  const [{ undo }] = await sql`select to_regclass('travel.trip_undo') is not null as undo`; // not there in a database of before 0027
  await sql.begin(async (tx) => {
    for (const t of ["tips", "trips", "vehicles", "options", "settings", "packing_items", "clothing_rules", "check_templates", "skipped_stations"]) await tx`delete from ${tx(`travel.${t}`)} where rider_id = ${rider}`;
    await tx`insert into travel.vehicles (id, name, kind, refuel_km, max_km, max_day_km, icon, icon_color, rider_id) values
      (${b + 1}, ${`${mark}-Bike`}, 'motorcycle', 250, 300, 450, 'adventure', 'blue', ${rider}), (${b + 2}, ${`${mark}-Van`}, 'car', 400, 500, null, 'superbike', 'orange', ${rider}), (${b + 3}, ${`${mark}-Bike two`}, 'motorcycle', 200, 250, 400, 'offroad', 'red', ${rider})`;
    await tx`insert into travel.options (id, type, value, rider_id) values (${b + 1}, 'activity', ${`${mark}-Fishing`}, ${rider}), (${b + 2}, 'accommodation', ${`${mark}-Cave`}, ${rider}), (${b + 3}, 'kind', 'Leisure', ${rider})`;
    await tx`insert into travel.settings (key, value, rider_id) values ('laundry_days', '9', ${rider}), ('max_day_km', '420', ${rider}), ('all_modes', 'off', ${rider})`;
    await tx`insert into travel.packing_items (id, name, category, rider_id) values (${b + 1}, ${`${mark}-Tent`}, ${`${mark}-Category`}, ${rider}), (${b + 2}, ${`${mark}-Stove`}, 'Electronics', ${rider})`;
    await tx`insert into travel.clothing_rules (id, name, days_per_item, per_day, rider_id) values (${b + 1}, ${`${mark}-Socks`}, 1, 1, ${rider}), (${b + 2}, ${`${mark}-Hat`}, 2, 0.5, ${rider})`;
    await tx`insert into travel.check_templates (id, text, rider_id) values (${b + 1}, ${`${mark}-Feed the fish`}, ${rider})`;
    await tx`insert into travel.skipped_stations (id, lat, lon, label, rider_id) values (${b + 1}, -28, 28, ${`${mark}-Skipped`}, ${rider})`;
    // One trip to come, one from the past with notes, one version more of the first.
    for (const [i, [from, status, notes, family, version]] of [[60, "planning", null, null, 1], [-40, "reviewed", `${mark}-Notes`, null, 1], [60, "planning", null, b + 1, 2]].entries()) {
      const id = b + 1 + i, s = day(from), m = day(from + 1), e = day(from + 3);
      await tx`insert into travel.trips (id, name, kind, direction, mode, start_date, end_date, status, review_notes, family_id, version, new_list, activities, created_at, rider_id)
        values (${id}, ${`${mark}-Trip ${i + 1}`}, 'Leisure', 'return', 'motorcycle', ${s}, ${e}, ${status}, ${notes}, ${family}, ${version}, true, ${[`${mark}-Fishing`]}, now() - interval '1 day', ${rider})`;
      const l = b + 1 + i * 3;
      await tx`insert into travel.legs (id, trip_id, seq, day, mode, vehicle_id, from_place, to_place, via, fuel, fuel_at, wind, rider_id) values
        (${l}, ${id}, 0, ${s}, 'motorcycle', ${b + 1}, ${tx.json(A)}, ${tx.json(B)}, '[]', ${tx.json(fuel(A, B, 320))}, now(), null, ${rider}),
        (${l + 1}, ${id}, 1, ${m}, 'motorcycle', ${b + 1}, ${tx.json(B)}, ${tx.json(C)}, '[]', ${tx.json(fuel(B, C, 165))}, now(), null, ${rider}),
        (${l + 2}, ${id}, 2, ${e}, 'motorcycle', ${b + 1}, ${tx.json(C)}, ${tx.json(A)}, '[]', ${tx.json(fuel(C, A, 390))}, now(), null, ${rider})`;
      await tx`insert into travel.stays (id, trip_id, seq, place, check_in, check_out, accommodation, rider_id) values
        (${b + 1 + i * 2}, ${id}, 0, ${tx.json(B)}, ${s}, ${m}, ${`${mark}-Cave`}, ${rider}), (${b + 2 + i * 2}, ${id}, 1, ${tx.json(C)}, ${m}, ${e}, 'Hotel', ${rider})`;
      await tx`insert into travel.weather_days (trip_id, day, place, tmin, tmax, source, fetched_at, rider_id) select ${id}, d::date, ${`${mark}-Middle`}, 5, 22, 'seasonal', now() + interval '1 hour', ${rider} from generate_series(${s}::date, ${e}::date, '1 day') d`;
      await tx`insert into travel.trip_items (id, trip_id, item_id, name, important, rider_id) values (${b + 1 + i * 2}, ${id}, ${b + 1}, ${`${mark}-Tent`}, true, ${rider}), (${b + 2 + i * 2}, ${id}, ${b + 2}, ${`${mark}-Stove`}, false, ${rider})`;
      if (!i) await tx`insert into travel.trip_items (id, trip_id, name, category, source, rider_id) values (${b + 90}, ${id}, ${`${mark}-Once`}, 'Electronics', 'added', ${rider})`; // only on this trip
      await tx`insert into travel.trip_checks (id, trip_id, text, rider_id) values (${b + 1 + i}, ${id}, ${`${mark}-Feed the fish`}, ${rider})`;
      await tx`insert into travel.town_work (trip_id, sig, rider_id) values (${id}, ${`${mark}-sig`}, ${rider})`;
      if (undo) await tx`insert into travel.trip_undo (trip_id, before, sig, rider_id) values (${id}, ${tx.json({ stays: [{ place: B }] })}, ${`${mark}-sig`}, ${rider})`;
    }
    const [{ roads }] = await tx`select to_regclass('travel.road_fixes') is not null as roads`; // not there in a database of before 0028
    if (roads) {
      await tx`delete from travel.road_fixes where rider_id = ${rider} or id between ${b} and ${b + 9}`;
      for (const [i, [surface, status]] of [["tar", "new"], ["gravel", "approved"]].entries())
        await tx`insert into travel.road_fixes (id, surface, line, place, km, status, rider_id) values (${b + 1 + i}, ${surface}, ${tx.json(line(A, B).slice(0, 5))}, ${status === "approved" ? "Shared road" : `${mark}-Start to ${mark}-Middle`}, 60, ${status}, ${rider})`;
    }
    const [{ beta }] = await tx`select to_regclass('travel.beta_days') is not null as beta`; // not there in a database of before 0033
    if (beta) {
      await tx`delete from travel.beta_days where rider_id = ${rider}`; await tx`delete from travel.beta_feedback where rider_id = ${rider}`;
      await tx`insert into travel.beta_days (rider_id, day, opened, rode) values (${rider}, ${day(-1)}, true, true), (${rider}, ${day(-2)}, true, true)`;
      const [{ told }] = await tx`select to_regprocedure('travel.beta_progress(date)') is not null as told`; // not before 0042
      if (told) await tx`update travel.beta_days set answers = ${tx.json([{ k: "help", q: "What worked well?", a: `${mark}-Ride` }])}, sent_at = now() where rider_id = ${rider} and day = ${day(-1)}`;
      await tx`insert into travel.beta_feedback (rider_id, form, answers) values (${rider}, 'first', ${tx.json([{ k: "wrong", q: "What went wrong, or annoyed you?", a: `${mark}-Feedback` }])})`;
    }
    const [{ talk }] = await tx`select to_regclass('travel.tip_messages') is not null as talk`; // not there in a database of before 0041
    if (talk) await tx`delete from travel.tip_messages where rider_id = ${rider}`;
    // Tips: waiting for a check (with a photo), only a spot, not shared, and approved.
    for (const [i, [type, status, fuelStatus]] of [["food", "new", null], [null, "new", null], ["road", "rejected", null], ["fuel", "approved", "closed"]].entries()) {
      await tx`insert into travel.tips (id, client_id, lat, lon, place, type, fuel_status, note, status, rider_id) values (${b + 1 + i}, ${uuid(b + 1 + i)}, -27.2, 28.2, ${status === "approved" ? "Shared place" : `${mark}-Tip place ${status}`}, ${type}, ${fuelStatus}, ${status === "approved" ? "Shared note" : `${mark}-Tip note ${type} ${status}`}, ${status}, ${rider})`;
      await tx`insert into travel.tip_photos (tip_id, data) values (${b + 1 + i}, ${JPEG})`;
    }
    if (talk) await tx`insert into travel.tip_messages (tip_id, rider_id, about, from_admin, author, body) values (${b + 1}, ${rider}, ${`${mark}-Tip`}, true, 'Ada', ${`${mark}-Question`})`;
  });
}
/** Everything a rider has, as one text, to see whether anything changed. */
export async function snapshot(sql, rider) {
  const out = {};
  for (const t of TABLES) if ((await sql`select to_regclass(${`travel.${t}`}) is not null as there`)[0].there) out[t] = (await sql`select to_jsonb(x) - 'seen_on' as r from ${sql(`travel.${t}`)} x where rider_id = ${rider} order by to_jsonb(x)::text`).map((x) => JSON.stringify(x.r));
  out.tip_photos = (await sql`select md5(p.data) as r, tip_id from travel.tip_photos p join travel.tips t on t.id = p.tip_id where t.rider_id = ${rider} order by tip_id`).map((x) => `${x.tip_id}:${x.r}`);
  return out;
}
