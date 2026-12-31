"use server";

import { isTripSort, type TripSort } from "@/lib/sortTrips";
import { createHash } from "node:crypto";
import type { TransactionSql } from "postgres";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/admin";
import { NAME_MAX, NO_NAME, tripTitles } from "@/lib/title";
import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { GONE, owns } from "@/lib/own";
import { me } from "@/lib/riders";
import { crowKm, haversineKm, kmToLine } from "@/lib/geo";
import { findPlaces } from "@/lib/search";
import { nameStops, planFuel, roadOf, routeLine, townsNear, type FuelOpts, type TownOption } from "@/lib/fuel";
import { ACCEPT_OVER_KM, FAR_KM, HOURS_SLACK, ownWrong, type Pace, RIDE_HOURS } from "@/lib/limits";
import { rideClock } from "@/lib/hours";
import { addDays, daysBetween, iso, today } from "@/lib/dates";
import type { Choice, Replan } from "@/lib/replan";
import { getWeather } from "@/lib/weather";
import { buildItinerary, type Draft } from "@/lib/itinerary";
import { buildPlan, type TripPlan } from "@/lib/newTrip";
import { clothingFor, hasSupport, laundryDays, loadTrip, locationFor, dayLimits, maxDayKm, matchItems, normaliseCategory, ridingLevels, syncClothing, tripModes } from "@/lib/trips";
import { lateVisit, samePlace, sameTown, viaKm } from "@/lib/visits";
import { asksSide, openSides, turnPlace } from "@/lib/sideRoad";
import { dayNo, endKey, stopsAhead } from "@/lib/tripSteps";
import { appNight, destination } from "@/lib/newTowns";
import { loadTips, tipOpts } from "@/lib/tipsDb";
import { openedTip } from "@/lib/tipAnswers";
import { DISPUTE, type DisputeReason } from "@/lib/tips";
import { loadFixes } from "@/lib/roadsDb";
import { stretchOf, surfaceOf } from "@/lib/surface";
import { stayDays } from "@/lib/fixedDays";
import { switchStops, type Switch } from "@/lib/switchStops";
import { daysSig, rememberDays, restoreDays } from "@/lib/undoTowns";
import { calmRoads, otherRoads } from "@/lib/changeTrip";
import { isLevel, type Level } from "@/lib/levels";
import { isRoad, roadLike, wanted } from "@/lib/roads";
import type { ClothingRule, FuelPlan, PackingItem, Place, RoadLike, SideRoad, TripItem, Vehicle } from "@/lib/types";
import { toInput } from "@/lib/itemInput";
import { tripWithWeather } from "@/lib/tripview";
import { keepUnits, units } from "@/lib/myUnits";
import { readUnits, type UnitChoice, unitsFor } from "@/lib/units";

// ---------- Places ----------
export async function searchPlaces(q: string, here?: [number, number] | null): Promise<{ places: Place[]; error?: string }> {
  await me();
  if (q.trim().length < 2) return { places: [] };
  // Closest first: the phone's own location when the rider allows it, else Vercel's approximate location of the
  // internet connection (can be far off on a mobile network), else the middle of South Africa.
  const h = await headers();
  const lat = Number(h.get("x-vercel-ip-latitude"));
  const lon = Number(h.get("x-vercel-ip-longitude"));
  const ok = (p?: [number, number] | null): p is [number, number] => !!p && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
  const near: [number, number] | undefined = ok(here) ? here : lat && lon ? [lat, lon] : undefined;
  try {
    return { places: await findPlaces(q.trim(), near) };
  } catch (e) {
    return { places: [], error: (e as Error).message };
  }
}

// ---------- Trips ----------
export async function createTrip(d: Draft): Promise<{ error: string } | void> {
  const name = d.name.trim().slice(0, NAME_MAX);
  if (!name) return { error: NO_NAME };
  const it = buildItinerary(d);
  if (!it || !d.kind || !d.mode || !d.direction) return { error: "Some trip details are missing." };
  if (!(await owns("vehicles", ...it.legs.flatMap((l) => [l.vehicle_id, l.support_vehicle_id])))) return GONE;
  const kind = d.kind.trim();
  const activities = [...new Set(d.activities.map((a) => a.trim()).filter(Boolean))];

  // The same trip sent twice (a second tap while the first was still saving, Jesse Dec 24 made two trips
  // 11 s apart): open the one just made instead of making another.
  const first = it.legs[0];
  const [dup] = await sql<{ id: number }[]>`
    select t.id from travel.trips t join travel.legs l on l.trip_id = t.id and l.seq = 0
    where t.rider_id = ${await me()} and t.created_at > now() - interval '3 minutes' and t.name = ${name} and t.mode = ${d.mode} and t.start_date = ${d.startDate}
      and t.end_date = ${it.endDate} and l.from_place->>'name' = ${first.from_place.name} and l.to_place->>'name' = ${first.to_place.name}
    order by t.id limit 1`;
  if (dup) redirect(`/trips/${dup.id}`);

  const tripId = await sql.begin(async (tx) => {
    // Remember new choices for next time.
    await tx`insert into travel.options (type, value) values ('kind', ${kind}) on conflict do nothing`;
    for (const a of activities) await tx`insert into travel.options (type, value) values ('activity', ${a}) on conflict do nothing`;
    for (const a of d.accommodation.filter(Boolean)) await tx`insert into travel.options (type, value) values ('accommodation', ${a.trim()}) on conflict do nothing`;

    const [t] = await tx<{ id: number }[]>`
      insert into travel.trips (name, kind, direction, mode, start_date, end_date, activities)
      values (${name}, ${kind}, ${d.direction}, ${d.mode}, ${d.startDate}, ${it.endDate}, ${activities})
      returning id`;
    for (const l of it.legs) {
      await tx`insert into travel.legs (trip_id, seq, day, mode, vehicle_id, support_vehicle_id, from_place, to_place, via)
        values (${t.id}, ${l.seq}, ${l.day}, ${l.mode}, ${l.vehicle_id}, ${l.support_vehicle_id},
                ${tx.json(l.from_place)}, ${tx.json(l.to_place)}, ${tx.json(l.via)})`;
    }
    for (const s of it.stays) {
      await tx`insert into travel.stays (trip_id, seq, place, check_in, check_out, accommodation)
        values (${t.id}, ${s.seq}, ${tx.json(s.place)}, ${s.check_in}, ${s.check_out}, ${d.accommodation[s.seq]?.trim() || null})`;
    }
    return t.id;
  });

  await fillNewTrip(tripId);
  // A new trip opens on its route first (new look, Dec 2026); packing is a later step.
  redirect(`/trips/${tripId}`);
}

/** A new trip from "Plan a trip". The app fills in the overnight towns once the trip is open. */
export async function createPlannedTrip(p: TripPlan): Promise<{ error: string } | void> {
  const name = p.name.trim().slice(0, NAME_MAX);
  if (!name) return { error: NO_NAME };
  if (!(await owns("vehicles", p.bikeId))) return GONE;
  const plan = buildPlan(p);
  if (!plan) return { error: "Some trip details are missing." };
  if (!p.bikeId) return { error: "Choose a motorcycle first." };
  const wrong = p.pace === "own" && ownWrong(p.ownKm, (await dayLimits())({ vehicle_id: p.bikeId }).km, await units());
  if (wrong) return { error: wrong };
  // The same trip sent twice: open the one just made (see createTrip). The key holds every answer, so a changed plan is a new trip.
  const key = createHash("sha256").update(JSON.stringify(p)).digest("hex");
  const [dup] = await sql<{ id: number }[]>`
    select id from travel.trips where rider_id = ${await me()} and plan_key = ${key} and created_at > now() - interval '3 minutes' order by id limit 1`;
  if (dup) redirect(`/trips/${dup.id}`);
  const suggest = p.suggest && plan.direction !== "sameday";
  const tripId = await sql.begin(async (tx) => {
    const [t] = await tx<{ id: number }[]>`
      insert into travel.trips (name, kind, direction, mode, start_date, end_date, activities, pace, own_km, is_group, camping, month, suggest_stops, plan_key)
      values (${name}, 'Leisure', ${plan.direction}, ${plan.mode}, ${plan.start}, ${plan.end}, ${[]}::text[], ${p.pace}, ${p.pace === "own" ? p.ownKm : null}::int, ${p.group}, ${p.camping}, ${p.dated ? null : p.month}, ${suggest}, ${key})
      returning id`;
    for (const [seq, l] of plan.legs.entries()) {
      await tx`insert into travel.legs (trip_id, seq, day, mode, vehicle_id, from_place, to_place, via)
        values (${t.id}, ${seq}, ${l.day}, ${plan.mode}, ${p.bikeId}, ${tx.json(l.from)}, ${tx.json(l.to)}, ${tx.json(l.via)})`;
    }
    for (const [seq, s] of plan.stays.entries()) {
      await tx`insert into travel.stays (trip_id, seq, place, check_in, check_out) values (${t.id}, ${seq}, ${tx.json(s.place)}, ${s.check_in}, ${s.check_out})`;
    }
    return t.id;
  });
  await fillNewTrip(tripId);
  redirect(`/trips/${tripId}`);
}

/** Packing list, checklist, weather and clothing for a trip that was just made. */
async function fillNewTrip(tripId: number) {
  // Packing list and checklist from the master lists.
  const loaded = (await loadTrip(tripId))!;
  const { trip, legs, stays } = loaded;
  const support = hasSupport(trip, legs);
  await sql`update travel.trips set new_list = true where id = ${tripId}`;
  const master = await sql<PackingItem[]>`select * from travel.packing_items where rider_id = ${await me()} and active order by sort, id`;
  for (const i of matchItems(master, trip, legs, stays)) {
    await sql`insert into travel.trip_items (trip_id, item_id, name, category, qty, location, source, important, sort)
      values (${tripId}, ${i.id}, ${i.name}, ${i.category}, ${i.qty}, ${locationFor(i.default_location, support, i.bike_ok)}, 'list', ${i.important}, ${i.sort})`;
  }
  const modes = tripModes(trip, legs);
  await sql`insert into travel.trip_checks (trip_id, text, sort)
    select ${tripId}, text, sort from travel.check_templates
    where rider_id = ${await me()} and active and (cardinality(modes) = 0 or modes && ${modes}::text[])`;

  // Weather and clothing (best effort: the trip page retries).
  try {
    const wx = await getWeather(trip, legs, stays);
    const rules = await sql<ClothingRule[]>`select * from travel.clothing_rules where rider_id = ${await me()} and active`;
    await syncClothing(tripId, clothingFor(rules, trip, legs, wx.days, await laundryDays()).lines, support);
  } catch {
    /* shown on the trip page */
  }
}

/** An exact, separate copy of a trip (days, stops, routes and fuel plans, bike, packing list, checklist, weather), named "Copy of …". */
export async function copyTrip(id: number): Promise<{ id?: number; error?: string }> {
  if (!(await owns("trips", id))) return GONE;
  const cols = async (table: string) =>
    (await sql<{ c: string }[]>`select column_name as c from information_schema.columns
      where table_schema = 'travel' and table_name = ${table} and column_name not in ('id', 'trip_id', 'created_at')`).map((r) => `"${r.c}"`).join(", ");
  // Column lists are read one after the other (the pooler can't take parallel queries).
  const tables = ["legs", "stays", "weather_days", "trip_items", "trip_checks"];
  const lists: Record<string, string> = {};
  for (const t of tables) lists[t] = await cols(t);
  const tripCols = await cols("trips");
  const [src] = await sql<{ name: string; direction: string }[]>`select name, direction from travel.trips where id = ${id}`;
  if (!src) return { error: "That trip no longer exists." };
  const srcLegs = await sql<{ from_place: Place; to_place: Place }[]>`select from_place, to_place from travel.legs where trip_id = ${id} order by seq`;
  const copyName = `Copy of ${tripTitles(src.name, src.direction, srcLegs).title}`;
  const newId = await sql.begin(async (tx) => {
    const [row] = await tx.unsafe<{ id: number }[]>(
      `insert into travel.trips (${tripCols}) select ${tripCols.replace('"name"', "$2")} from travel.trips where id = $1 returning id`, [id, copyName]);
    if (!row) throw new Error("That trip no longer exists.");
    for (const t of tables) {
      if (!lists[t]) continue;
      await tx.unsafe(`insert into travel.${t} (trip_id, ${lists[t]}) select $1, ${lists[t]} from travel.${t} where trip_id = $2`, [row.id, id]);
    }
    return row.id;
  });
  revalidatePath("/");
  return { id: newId };
}

/**
 * Reset (Jesse, Dec 22; versions shown on the Overview, newest on My Trips): start the trip's planning over as a new version, keeping this one. The new version keeps
 * the start, the end and the furthest point from the start: two days (there, one night, back) for a trip that comes
 * back, or one ride for a one-way trip. Same start date, bike and support vehicle; packing items carry over except
 * clothing, which is worked out again for the new days. My Trips shows the newest version only.
 */
export async function resetTrip(id: number): Promise<{ error?: string }> {
  if (!(await owns("trips", id))) return GONE;
  const loaded = await loadTrip(id);
  if (!loaded) return { error: "That trip no longer exists." };
  const { trip, legs } = loaded;
  const road = legs.filter((l) => l.mode !== "air");
  if (!road.length) return { error: "This trip has no days to start over from." };
  const start = legs[0].from_place, end = legs[legs.length - 1].to_place;
  const dist = (p: Place) => haversineKm([start.lat, start.lon], [p.lat, p.lon]);
  const far = legs.map((l) => l.to_place).reduce((a, b) => (dist(b) > dist(a) ? b : a), end);
  const backHome = dist(end) < 3;
  const first = road[0];
  const startDate = iso(trip.start_date);
  const parts: [Place, Place][] = backHome && dist(far) >= 3 ? [[start, far], [far, end]] : [[start, end]];
  const endDate = addDays(startDate, parts.length - 1);
  const tripCols = (await sql<{ c: string }[]>`select column_name as c from information_schema.columns
    where table_schema = 'travel' and table_name = 'trips' and column_name not in ('id', 'created_at', 'family_id', 'version', 'start_date', 'end_date', 'towns_from')`).map((r) => `"${r.c}"`).join(", ");
  const colsOf = async (table: string) => (await sql<{ c: string }[]>`select column_name as c from information_schema.columns
    where table_schema = 'travel' and table_name = ${table} and column_name not in ('id', 'trip_id', 'created_at')`).map((r) => `"${r.c}"`).join(", ");
  const itemCols = await colsOf("trip_items");
  const checkCols = await colsOf("trip_checks");
  const family = (trip as { family_id?: number | null }).family_id ?? trip.id;
  const newId = await sql.begin(async (tx) => {
    const [{ v }] = await tx<{ v: number }[]>`select coalesce(max(version), 1) + 1 as v from travel.trips where rider_id = ${await me()} and coalesce(family_id, id) = ${family}`;
    const [row] = await tx.unsafe<{ id: number }[]>(
      `insert into travel.trips (${tripCols}, family_id, version, start_date, end_date)
       select ${tripCols}, $2, $3, $4, $5 from travel.trips where id = $1 returning id`, [id, family, v, startDate, endDate]);
    for (const [k, [a, b]] of parts.entries()) {
      await tx`insert into travel.legs (trip_id, seq, day, mode, vehicle_id, support_vehicle_id, from_place, to_place, via)
        values (${row.id}, ${k}, ${addDays(startDate, k)}, ${first.mode}, ${first.vehicle_id}, ${first.support_vehicle_id}, ${tx.json(a)}, ${tx.json(b)}, '[]')`;
    }
    if (parts.length === 2) await tx`insert into travel.stays (trip_id, seq, place, check_in, check_out) values (${row.id}, 0, ${tx.json(far)}, ${startDate}, ${addDays(startDate, 1)})`;
    await tx.unsafe(`insert into travel.trip_items (trip_id, ${itemCols}) select $1, ${itemCols} from travel.trip_items where trip_id = $2 and source <> 'clothing'`, [row.id, id]);
    // Starting over: nothing is packed yet for the new version (Jesse, Dec 28). The old one keeps its ticks.
    await tx`update travel.trip_items set packed = false, checked = false, unused = false where trip_id = ${row.id}`;
    await tx`update travel.trips set morning_done = null where id = ${row.id}`;
    await tx.unsafe(`insert into travel.trip_checks (trip_id, ${checkCols}) select $1, ${checkCols} from travel.trip_checks where trip_id = $2`, [row.id, id]);
    return row.id;
  });
  try {
    const t = (await loadTrip(newId))!;
    const wx = await getWeather(t.trip, t.legs, t.stays);
    const rules = await sql<ClothingRule[]>`select * from travel.clothing_rules where rider_id = ${await me()} and active`;
    await syncClothing(newId, clothingFor(rules, t.trip, t.legs, wx.days, await laundryDays()).lines, hasSupport(t.trip, t.legs));
  } catch { /* the trip page retries */ }
  revalidatePath("/");
  redirect(`/trips/${newId}`);
}

/** Delete every version of a trip, from My Trips or (`inside`) from the trip itself, which then goes to My Trips. */
export async function removeTripFamily(id: number, inside = false) {
  if (!(await owns("trips", id))) return;
  await sql`delete from travel.trips where rider_id = ${await me()} and coalesce(family_id, id) = (select coalesce(family_id, id) from travel.trips where id = ${id})`;
  revalidatePath("/");
  if (inside === true) redirect("/");
}

/** Delete one version of a trip (from its Overview); the newest remaining version is then shown. */
export async function deleteTripVersion(id: number) {
  if (!(await owns("trips", id))) return;
  const [f] = await sql<{ fam: number }[]>`select coalesce(family_id, id) as fam from travel.trips where id = ${id}`;
  await sql`delete from travel.trips where id = ${id}`;
  const [next] = f ? await sql<{ id: number }[]>`select id from travel.trips where rider_id = ${await me()} and coalesce(family_id, id) = ${f.fam} order by version desc limit 1` : [];
  revalidatePath("/");
  redirect(next ? `/trips/${next.id}` : "/");
}

export async function deleteTrip(id: number) {
  if (!(await owns("trips", id))) return;
  await sql`delete from travel.trips where id = ${id}`;
  redirect("/");
}

/** Delete a trip from My Trips (stays on the page). Everything of the trip goes with it. */
export async function removeTrip(id: number) {
  if (!(await owns("trips", id))) return;
  await sql`delete from travel.trips where id = ${id}`;
  revalidatePath("/");
}

export async function refreshWeather(id: number) {
  if (!(await owns("trips", id))) return;
  const t = await loadTrip(id);
  if (!t) return;
  const wx = await getWeather(t.trip, t.legs, t.stays, true);
  const rules = await sql<ClothingRule[]>`select * from travel.clothing_rules where rider_id = ${await me()} and active`;
  await syncClothing(id, clothingFor(rules, t.trip, t.legs, wx.days, await laundryDays()).lines, hasSupport(t.trip, t.legs));
  revalidatePath(`/trips/${id}`, "layout");
}

/** Move the whole trip to new dates: every day, stay and rest day keeps its place. Weather and clothing are worked out again. */
export async function moveTrip(tripId: number, newStart: string): Promise<{ error?: string }> {
  if (!(await owns("trips", tripId))) return GONE;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newStart)) return { error: "Pick a start date." };
  const [t] = await sql<{ start_date: string }[]>`select start_date::text as start_date from travel.trips where id = ${tripId}`;
  if (!t) return { error: "That trip no longer exists." };
  const n = daysBetween(t.start_date, newStart);
  if (n === 0) return {};
  await sql.begin(async (tx) => {
    await tx`update travel.trips set month = null, start_date = start_date + ${n}::int, end_date = end_date + ${n}::int where id = ${tripId}`;
    await tx`update travel.legs set day = day + ${n}::int where trip_id = ${tripId}`;
    await tx`update travel.stays set check_in = check_in + ${n}::int, check_out = check_out + ${n}::int where trip_id = ${tripId}`;
    await tx`delete from travel.weather_days where trip_id = ${tripId}`;
  });
  try {
    await refreshWeather(tripId);
  } catch {
    /* the Overview fetches weather again when it opens */
  }
  revalidatePath(`/trips/${tripId}`, "layout");
  revalidatePath("/");
  return {};
}

/** The packing items that fit a trip as it is now, to compare with after a change. */
async function fittingItems(tripId: number): Promise<Set<string>> {
  const t = await loadTrip(tripId);
  if (!t) return new Set();
  const master = await sql<PackingItem[]>`select * from travel.packing_items where rider_id = ${await me()} and active`;
  return new Set(matchItems(master, t.trip, t.legs, t.stays).map((i) => String(i.id)));
}

/**
 * After a change to where the rider sleeps, what is planned or the support vehicle: add the packing items that now fit, take off the ones that
 * no longer do unless they are packed, and work out clothing again. `before`: the items that fitted until now.
 */
async function refreshPacking(tripId: number, before: Set<string>) {
  const t = await loadTrip(tripId);
  if (!t || t.trip.status === "reviewed") return;
  const support = hasSupport(t.trip, t.legs);
  const master = await sql<PackingItem[]>`select * from travel.packing_items where rider_id = ${await me()} and active`;
  const fit = matchItems(master, t.trip, t.legs, t.stays), fits = new Set(fit.map((i) => String(i.id)));
  // Hidden, not deleted, so that an item comes back as the rider had it. One that the rider took off stays off.
  const gone = [...before].filter((i) => !fits.has(i));
  if (gone.length) await sql`update travel.trip_items set removed = true where trip_id = ${tripId} and item_id = any(${gone}::bigint[]) and source in ('list', 'added') and not packed and not removed`;
  for (const i of fit) if (!before.has(String(i.id))) await sql`update travel.trip_items set removed = false, location = ${locationFor(i.default_location, support, i.bike_ok)}
    where trip_id = ${tripId} and item_id = ${i.id} and source in ('list', 'added') and removed and not taken_off`;
  const have = new Set((await sql<{ item_id: number | null }[]>`select item_id from travel.trip_items where trip_id = ${tripId}`).map((r) => String(r.item_id)));
  for (const i of fit) {
    // Items that already fitted before and aren't on the list were taken off by the rider: leave them off.
    if (have.has(String(i.id)) || before.has(String(i.id))) continue;
    await sql`insert into travel.trip_items (trip_id, item_id, name, category, qty, location, source, important, sort)
      values (${tripId}, ${i.id}, ${i.name}, ${i.category}, ${i.qty}, ${locationFor(i.default_location, support, i.bike_ok)}, 'list', ${i.important}, ${i.sort})`;
  }
  try {
    const wx = await getWeather(t.trip, t.legs, t.stays);
    const rules = await sql<ClothingRule[]>`select * from travel.clothing_rules where rider_id = ${await me()} and active`;
    await syncClothing(tripId, clothingFor(rules, t.trip, t.legs, wx.days, await laundryDays()).lines, support);
  } catch { /* worked out again when the trip opens */ }
}

/** Where the rider sleeps at each stop, and what is planned (Trip Settings). Packing items follow: see refreshPacking. */
export async function saveSleepAndPlans(tripId: number, sleeps: { id: number; accommodation: string | null }[], activities: string[]): Promise<{ error?: string }> {
  if (!(await owns("trips", tripId))) return GONE;
  const acts = [...new Set(activities.map((a) => a.trim()).filter(Boolean))];
  const before = await fittingItems(tripId);
  await sql.begin(async (tx) => {
    const camped = async () => (await tx`select 1 from travel.stays where trip_id = ${tripId} and accommodation = 'Camping' limit 1`).length > 0, was = await camped();
    for (const s of sleeps) {
      const a = s.accommodation?.trim() || null;
      await tx`update travel.stays set accommodation = ${a} where id = ${s.id} and trip_id = ${tripId}`;
      if (a) await tx`insert into travel.options (type, value) values ('accommodation', ${a}) on conflict do nothing`;
    }
    for (const a of acts) await tx`insert into travel.options (type, value) values ('activity', ${a}) on conflict do nothing`;
    await tx`update travel.trips set activities = ${acts} where id = ${tripId}`;
    // The nights and the answer for the whole trip say the same (Jesse, Dec 30).
    if (await camped()) await tx`update travel.trips set camping = true where id = ${tripId}`;
    else if (was || (sleeps.length && sleeps.every((s) => s.accommodation?.trim()))) await tx`update travel.trips set camping = false where id = ${tripId}`;
  });
  await refreshPacking(tripId, before);
  revalidatePath(`/trips/${tripId}`, "layout");
  return {};
}

/** Whether a support vehicle comes along on a motorcycle trip; which one doesn't matter (Jesse, Dec 27). It only changes packing, so no day is planned again. */
export async function setSupportVehicle(tripId: number, support: boolean): Promise<{ error?: string }> {
  if (!(await owns("trips", tripId))) return GONE;
  const [t] = await sql<{ mode: string }[]>`select mode from travel.trips where id = ${tripId}`;
  if (!t || !["motorcycle", "moto_support"].includes(t.mode)) return { error: "Only a motorcycle trip can have a support vehicle." };
  const mode = support ? "moto_support" : "motorcycle";
  if (t.mode === mode) return {};
  const before = await fittingItems(tripId);
  await sql.begin(async (tx) => {
    await tx`update travel.trips set mode = ${mode} where id = ${tripId}`;
    await tx`update travel.legs set mode = ${mode}, support_vehicle_id = null where trip_id = ${tripId} and mode in ('motorcycle', 'moto_support')`;
    if (support) {
      await tx`update travel.trip_items ti set location = case when pi.default_location = 'bike' and pi.bike_ok then 'bike' else 'vehicle' end
        from travel.trip_items x left join travel.packing_items pi on pi.id = x.item_id where ti.id = x.id and ti.trip_id = ${tripId}`;
    } else {
      // Everything goes on the bike now: list items marked as too big for it are hidden (they come back with a support vehicle).
      await tx`update travel.trip_items ti set removed = true, packed = false from travel.packing_items pi
        where ti.trip_id = ${tripId} and pi.id = ti.item_id and ti.source = 'list' and not pi.bike_ok`;
      await tx`update travel.trip_items set location = 'bag' where trip_id = ${tripId}`;
    }
  });
  await refreshPacking(tripId, before);
  revalidatePath(`/trips/${tripId}`, "layout");
  revalidatePath("/");
  return {};
}

/** Leisurely (60% of the bike's daily limit), longer days, or the rider's own maximum. Only the limit changes, and with an own maximum the roads; the trip then asks about new towns (lib/newTowns.ts). */
export async function setPace(tripId: number, pace: Pace, own?: number | null): Promise<{ error?: string }> {
  if (!(await owns("trips", tripId))) return GONE;
  if (pace !== "leisurely" && pace !== "longer" && pace !== "own") return { error: "Choose a pace." };
  const wrong = pace === "own" && ownWrong(own, 2000, await units());
  if (wrong) return { error: wrong };
  await sql.begin(async (tx) => {
    const [was] = await tx<{ pace: string | null }[]>`select pace from travel.trips where id = ${tripId} for update`;
    await tx`update travel.trips set pace = ${pace}, own_km = ${pace === "own" ? own! : null}::int where id = ${tripId}`;
    if ((was?.pace === "own") !== (pace === "own")) await calmRoads(tx, tripId);
  });
  revalidatePath(`/trips/${tripId}`, "layout");
  revalidatePath("/");
  return {};
}

/** Alone or in a group: whether gear can be shared on the packing list, and whose level on gravel counts. */
export async function setGroup(tripId: number, group: boolean): Promise<{ error?: string }> {
  if (!(await owns("trips", tripId))) return GONE;
  await sql.begin(async (tx) => {
    await tx`update travel.trips set is_group = ${group} where id = ${tripId}`;
    // Alone again: the rider carries everything.
    if (!group) await tx`update travel.trip_items set shared = false, other_carries = false where trip_id = ${tripId}`;
  });
  revalidatePath(`/trips/${tripId}`, "layout");
  revalidatePath("/");
  return {};
}

/** The lowest level on gravel in the group, for this trip only (Jesse, Dec 27). */
export async function setGroupLevel(tripId: number, level: Level): Promise<{ error?: string }> {
  if (!(await owns("trips", tripId))) return GONE;
  if (!isLevel(level)) return { error: "Choose a level." };
  await sql`update travel.trips set group_level = ${level} where id = ${tripId}`;
  revalidatePath(`/trips/${tripId}`, "layout");
  revalidatePath("/");
  return {};
}

/** Camping yes or no, for the whole trip. The camping gear follows, except what is packed. */
export async function setCamping(tripId: number, camping: boolean): Promise<{ error?: string }> {
  if (!(await owns("trips", tripId))) return GONE;
  const before = await fittingItems(tripId);
  await sql.begin(async (tx) => {
    await tx`update travel.trips set camping = ${camping} where id = ${tripId}`;
    // One answer (Jesse, Dec 30): with No, no night is a camping night any more.
    if (!camping) await tx`update travel.stays set accommodation = null where trip_id = ${tripId} and accommodation = 'Camping'`;
  });
  await refreshPacking(tripId, before);
  revalidatePath(`/trips/${tripId}`, "layout");
  revalidatePath("/");
  return {};
}

// ---------- Packing ----------
/** What the add and edit screens send. when: every trip, only some (the conditions below), or only the trip it is added on. */
export type ItemInput = {
  name: string; category: string; important: boolean; when: "all" | "some" | "once";
  border: boolean; camping: boolean; support: boolean; activities: string[]; onBike: boolean; qty?: number; toDefault?: boolean;
};

/** The conditions of an item as columns. Without "some trips" it comes along on every trip. */
function conditions(d: ItemInput) {
  const some = d.when === "some";
  return {
    accommodations: some && d.camping ? ["Camping"] : [],
    activities: some ? d.activities : [],
    border: some && d.border,
    bike_ok: !(some && d.support),
    default_location: d.onBike && !(some && d.support) ? "bike" : "bag",
    important: d.important,
  };
}
const noCondition = (d: ItemInput) => d.when === "some" && !d.border && !d.camping && !d.support && !d.activities.length;

/** Put an item on the Default list; returns its id. Only for admins. */
async function saveOnDefault(d: ItemInput, category: string): Promise<number> {
  if (!(await isAdmin())) throw new Error("Only an admin can change the Default list.");
  const vals = { name: d.name, category, qty: d.qty ?? 1, ...conditions(d) };
  // An item of that name that is on it already stays as it is.
  const [row] = await sql<{ id: number }[]>`insert into travel.default_items ${sql(vals)}
    on conflict (lower(name)) do update set name = travel.default_items.name returning id`;
  return row.id;
}

/** Put an item on the Default list or take it off, from the rider's own item or a trip (Jesse, Dec 30: on the fly). Reaches new riders only. */
async function setDefault(d: ItemInput, category: string, ownId: number | null, on: boolean) {
  if (!(await isAdmin())) return;
  const [now] = await sql<{ id: number }[]>`select d.id from travel.default_items d where lower(d.name) = ${d.name.toLowerCase()}
    or d.id = (select default_id from travel.packing_items where id = ${ownId}::bigint and rider_id = ${await me()}) limit 1`;
  if (!on) { if (now) await sql`delete from travel.default_items where id = ${now.id}`; return; }
  if (now) return;
  const id = await saveOnDefault(d, category);
  if (ownId) await sql`update travel.packing_items set default_id = ${id} where id = ${ownId}`;
}

/**
 * What changes on the rider's own list also changes on the trips that are already planned (Jesse, Dec 28 and 30), except trips that the rider
 * has started packing for or that have begun. `old`: the item as it was, null for a new one. What the rider set by hand on a trip (amount,
 * Important Item, bike or vehicle) stays, and an item that was taken off a trip stays off.
 */
async function followPlanned(itemId: number, old: PackingItem | null, exceptTrip: number | null = null) {
  const [item] = await sql<PackingItem[]>`select * from travel.packing_items where id = ${itemId} and rider_id = ${await me()}`;
  if (!item) return;
  // A trip that hasn't moved to the new list yet gets the item when its packing list is opened (syncList).
  const trips = await sql<{ id: number }[]>`select t.id from travel.trips t
    where t.rider_id = ${await me()} and t.status <> 'reviewed' and t.new_list and t.start_date > ${today()} and t.id is distinct from ${exceptTrip}::bigint
      and not exists (select 1 from travel.trips n where coalesce(n.family_id, n.id) = coalesce(t.family_id, t.id) and n.version > t.version)
      and not exists (select 1 from travel.trip_items x where x.trip_id = t.id and x.packed)
    order by t.start_date, t.id`;
  for (const { id } of trips) {
    const t = await loadTrip(id);
    if (!t) continue;
    const support = hasSupport(t.trip, t.legs), place = locationFor(item.default_location, support, item.bike_ok);
    const fits = matchItems([item], t.trip, t.legs, t.stays).length > 0, fitted = !!old && matchItems([old], t.trip, t.legs, t.stays).length > 0;
    const [row] = await sql<TripItem[]>`select * from travel.trip_items where trip_id = ${id} and item_id = ${itemId} order by removed, id limit 1`;
    const [twin] = await sql`select 1 from travel.trip_items where trip_id = ${id} and item_id is distinct from ${itemId}::bigint and lower(name) = lower(${item.name}) and not (removed and not taken_off) and source <> 'clothing' limit 1`;
    if (row?.taken_off) continue;
    if (!fits || twin) {
      if (row && !row.removed) await sql`update travel.trip_items set removed = true where id = ${row.id}`;
      else continue;
    } else if (row) {
      await sql`update travel.trip_items set removed = false, name = ${item.name}, category = ${item.category}, sort = ${item.sort},
        qty = ${!old || Number(row.qty) === Number(old.qty) ? item.qty : row.qty}, important = ${!old || row.important === old.important ? item.important : row.important},
        location = ${!old || row.location === locationFor(old.default_location, support, old.bike_ok) ? place : row.location} where id = ${row.id}`;
    } else {
      if (fitted) continue; // it was deleted from this trip
      await sql`insert into travel.trip_items (trip_id, item_id, name, category, qty, location, source, important, sort)
        values (${id}, ${itemId}, ${item.name}, ${item.category}, ${item.qty}, ${place}, 'list', ${item.important}, ${item.sort})`;
    }
    revalidatePath(`/trips/${id}`, "layout");
  }
}
const ownItem = async (id: number) => (await sql<PackingItem[]>`select * from travel.packing_items where id = ${id} and rider_id = ${await me()}`)[0] ?? null;
/** Switch an item of the rider's own list off or on again. */
async function switchOwn(id: number, active: boolean, exceptTrip: number | null = null) {
  const old = await ownItem(id);
  await sql`update travel.packing_items set active = ${active} where id = ${id}`;
  await followPlanned(id, old, exceptTrip);
}
/** A clothing item of that name is worked out by the app, so an own item would be the same thing twice. */
const inClothing = async (name: string) => (await sql`select 1 from travel.clothing_rules where rider_id = ${await me()} and active and lower(name) = ${name.toLowerCase()} limit 1`).length > 0;

/**
 * Put an item on the rider's own list. An item of that name that is there already, or was taken off, is used again. When it is new on the
 * list it also goes onto planned trips; exceptTrip: the trip it is being added on.
 */
async function saveOnOwn(d: ItemInput, category: string, defaultId: number | null, exceptTrip: number | null = null): Promise<number> {
  const vals = { name: d.name, category, qty: d.qty ?? 1, ...conditions(d), modes: [] as string[], kinds: [] as string[], active: true, ...(defaultId ? { default_id: defaultId } : {}) };
  const [old] = await sql<PackingItem[]>`select * from travel.packing_items where rider_id = ${await me()} and lower(name) = ${d.name.toLowerCase()} order by active desc, id limit 1`;
  if (old) { await sql`update travel.packing_items set ${sql(vals)} where id = ${old.id}`; await followPlanned(old.id, old, exceptTrip); return old.id; }
  const [row] = await sql<{ id: number }[]>`insert into travel.packing_items ${sql(vals)} returning id`;
  await followPlanned(row.id, null, exceptTrip);
  return row.id;
}

/** Add an item to a trip, and to the rider's list and other planned trips unless it is only for this one. */
export async function addTripItem(tripId: number, input: ItemInput, source: "added" | "forgot" = "added"): Promise<{ error?: string }> {
  if (!(await owns("trips", tripId))) return GONE;
  const d = { ...input, name: input.name.trim() };
  if (!d.name) return { error: "Type what the item is." };
  if (!d.category?.trim()) return { error: "Choose a category." };
  if (noCondition(d)) return { error: "Choose which trips it is for." };
  const t = await loadTrip(tripId);
  if (!t) return { error: "That trip no longer exists." };
  const [there] = await sql<{ id: number; removed: boolean }[]>`select id, removed from travel.trip_items
    where trip_id = ${tripId} and lower(name) = ${d.name.toLowerCase()} order by removed limit 1`;
  if (there && !there.removed && source === "added") return { error: `${d.name} is already on this trip's list.` };
  if (d.when !== "once" && source === "added" && (await inClothing(d.name))) return { error: `${d.name} is one of your clothing amounts. Add it for only this trip, or change it in My Settings, under Clothing amounts.` };
  const category = await normaliseCategory(d.category);
  const itemId = d.when === "once" ? null : await saveOnOwn(d, category, d.toDefault ? await saveOnDefault(d, category) : null, tripId);
  const c = conditions(d);
  if (there?.removed) await sql`delete from travel.trip_items where id = ${there.id}`;
  await sql`insert into travel.trip_items (trip_id, item_id, name, category, qty, location, source, important)
    values (${tripId}, ${itemId}, ${d.name}, ${category}, ${Math.max(1, Math.round(Number(d.qty) || 1))}, ${locationFor(c.default_location, hasSupport(t.trip, t.legs), c.bike_ok)}, ${source}, ${d.important})`;
  revalidatePath(`/trips/${tripId}`, "layout");
  revalidatePath("/settings", "layout");
  return {};
}

export async function setItem(id: number, patch: { packed?: boolean; important?: boolean; unused?: boolean; qty?: number; location?: string; shared?: boolean; other_carries?: boolean }) {
  if (!(await owns("trip_items", id))) return;
  const [row] = await sql<{ trip_id: number }[]>`
    update travel.trip_items set
      packed = coalesce(${patch.packed ?? null}::boolean, packed),
      important = coalesce(${patch.important ?? null}::boolean, important),
      unused = coalesce(${patch.unused ?? null}::boolean, unused),
      shared = coalesce(${patch.shared ?? null}::boolean, shared),
      other_carries = coalesce(${patch.other_carries ?? null}::boolean, other_carries),
      qty = coalesce(${patch.qty ?? null}::numeric, qty),
      qty_manual = qty_manual or ${patch.qty != null},
      location = coalesce(${patch.location ?? null}::text, location)
    where id = ${id} returning trip_id`;
  if (row) revalidatePath(`/trips/${row.trip_id}`, "layout");
}

/** Another category for an item on a trip. It is the rider's own item, so their own list and other planned trips get it too. */
export async function setItemCategory(id: number, input: string): Promise<{ error?: string }> {
  if (!(await owns("trip_items", id))) return GONE;
  if (!input.trim()) return { error: "Choose a category." };
  const category = await normaliseCategory(input);
  const [row] = await sql<{ trip_id: number; item_id: number | null }[]>`update travel.trip_items set category = ${category} where id = ${id} and source <> 'clothing' returning trip_id, item_id`;
  if (!row) return { error: "Clothing that the app works out stays under Clothing." };
  const old = row.item_id ? await ownItem(row.item_id) : null;
  if (old) {
    await sql`update travel.packing_items set category = ${category} where id = ${old.id}`;
    await followPlanned(old.id, old, row.trip_id);
  }
  revalidatePath(`/trips/${row.trip_id}`, "layout");
  revalidatePath("/settings", "layout");
  return {};
}

/** Admin: put an item of a trip on the Default list, or take it off. */
export async function setItemDefault(id: number, on: boolean) {
  if (!(await isAdmin()) || !(await owns("trip_items", id))) return;
  const [row] = await sql<TripItem[]>`select * from travel.trip_items where id = ${id} and source <> 'clothing'`;
  if (!row) return;
  const own = row.item_id ? await ownItem(row.item_id) : null;
  const d: ItemInput = own ? toInput(own) : { name: row.name, category: row.category, important: row.important, when: "all", border: false, camping: false, support: false, activities: [], onBike: row.location === "bike", qty: Math.round(Number(row.qty)) };
  await setDefault(d, d.category, own?.id ?? null, on);
  revalidatePath(`/trips/${row.trip_id}`, "layout");
  revalidatePath("/settings", "layout");
}

/** Clothing that was changed by hand goes back to the amount that the app works out (Jesse, Dec 30). */
export async function appAmount(id: number) {
  if (!(await owns("trip_items", id))) return;
  const [row] = await sql<{ trip_id: number; rule_id: number }[]>`select trip_id, rule_id from travel.trip_items where id = ${id} and source = 'clothing' and rule_id is not null`;
  const t = row && (await tripWithWeather(Number(row.trip_id))), qty = t?.clothing.amounts.get(String(row.rule_id));
  if (qty == null) return;
  await sql`update travel.trip_items set qty_manual = false, packed = packed and qty >= ${qty}, checked = checked and qty >= ${qty}, qty = ${qty} where id = ${id}`;
  revalidatePath(`/trips/${row.trip_id}`, "layout");
}

/** Take an item off this trip, and with `future` off the rider's list and the other planned trips too. */
export async function takeOffItem(id: number, future: boolean, fromDefault: boolean) {
  if (!(await owns("trip_items", id))) return;
  // Rows from the list and from the clothing amounts are hidden, not deleted, so that they aren't added back by themselves.
  const [row] = await sql<{ trip_id: number; item_id: number | null; rule_id: number | null; name: string }[]>`
    update travel.trip_items set removed = true, taken_off = true, packed = false where id = ${id} returning trip_id, item_id, rule_id, name`;
  if (!row) return;
  if (!row.item_id && !row.rule_id) await sql`delete from travel.trip_items where id = ${id}`;
  if (future && row.rule_id) await sql`update travel.clothing_rules set active = false where id = ${row.rule_id}`;
  if (future && row.item_id) {
    const own = await ownItem(row.item_id);
    await switchOwn(row.item_id, false, row.trip_id);
    if (fromDefault && own?.default_id && (await isAdmin())) await sql`delete from travel.default_items where id = ${own.default_id}`;
  }
  revalidatePath(`/trips/${row.trip_id}`, "layout");
  revalidatePath("/settings", "layout");
}

/** The reminder on the morning of departure: a tick there also means the item is packed. */
export async function checkItem(id: number, checked: boolean) {
  if (!(await owns("trip_items", id))) return;
  const [row] = await sql<{ trip_id: number }[]>`update travel.trip_items set checked = ${checked}, packed = packed or ${checked} where id = ${id} returning trip_id`;
  if (row) revalidatePath(`/trips/${row.trip_id}`, "layout");
}

/** "I have everything": all important items are with the rider. */
export async function haveEverything(tripId: number) {
  if (!(await owns("trips", tripId))) return;
  await sql.begin(async (tx) => {
    await tx`update travel.trip_items set checked = true, packed = true where trip_id = ${tripId} and important and not removed and not other_carries`;
    await tx`update travel.trips set morning_done = start_date where id = ${tripId}`;
  });
  revalidatePath(`/trips/${tripId}`, "layout");
}

// ---------- Checklist ----------
export async function setCheck(id: number, done: boolean) {
  if (!(await owns("trip_checks", id))) return;
  const [row] = await sql<{ trip_id: number }[]>`update travel.trip_checks set done = ${done} where id = ${id} returning trip_id`;
  if (row) revalidatePath(`/trips/${row.trip_id}`, "layout");
}

export async function addCheck(tripId: number, text: string, remember: boolean) {
  if (!(await owns("trips", tripId))) return;
  text = text.trim();
  if (!text) return;
  await sql`insert into travel.trip_checks (trip_id, text, sort) values (${tripId}, ${text}, 200)`;
  if (remember) {
    const t = await loadTrip(tripId);
    const modes = t ? tripModes(t.trip, t.legs) : [];
    await sql`insert into travel.check_templates (text, modes, sort) values (${text}, ${modes}, 200)`;
  }
  revalidatePath(`/trips/${tripId}`, "layout");
}

// ---------- Fuel ----------
/**
 * Km already on the tank when this day starts: the previous riding day's last stretch if it ended where no fuel was
 * found (Jesse, Dec 23), else 0 (full tank).
 */
async function tankAtStart(legId: number): Promise<number> {
  const [p] = await sql<{ fuel: FuelPlan | null }[]>`
    select p.fuel from travel.legs l join travel.legs p on p.trip_id = l.trip_id and p.seq < l.seq and p.mode <> 'air'
    where l.id = ${legId} order by p.seq desc limit 1`;
  return p?.fuel?.dest_fuel === false ? p.fuel.final_gap_km : 0;
}

/** After a day is planned: if the next day was planned for a different tank at its start, plan it again. */
export async function nextDayTank(legId: number, plan: FuelPlan) {
  if (!(await owns("legs", legId))) return;
  const used = plan.dest_fuel === false ? plan.final_gap_km : 0;
  await sql`
    update travel.legs n set fuel = null
    from travel.legs l
    where l.id = ${legId} and n.id = (select x.id from travel.legs x where x.trip_id = l.trip_id and x.seq > l.seq and x.mode <> 'air' order by x.seq limit 1)
      and n.fuel is not null and coalesce((n.fuel->>'start_used')::int, 0) <> ${Math.max(0, Math.min(used, plan.max_km - 20))}`;
}

export async function planLegFuel(legId: number): Promise<{ error?: string }> {
  if (!(await owns("legs", legId))) return GONE;
  const c = await fuelContext(legId);
  if ("error" in c) return { error: c.error };
  const r = await planOne(legId, c.points, c.vehicle, { skipped: c.skipped, pins: c.pins, route: c.route, startUsed: c.startUsed, ferry: c.ferry, ...c.tips });
  revalidatePath(`/trips/${c.tripId}`, "layout");
  return r;
}

/** Which roads the rider likes for the whole trip (Jesse, Dec 27); the days to come are planned again and it can be undone. New towns: api/trips/[id]/change. */
export async function setTripRoads(tripId: number, road: RoadLike) {
  if (!(await owns("trips", tripId)) || !isRoad(road)) return;
  await sql.begin(async (tx) => {
    const kept = await rememberDays(tx, tripId);
    await tx`update travel.trips set road_pref = ${wanted(road)} where id = ${tripId}`;
    await otherRoads(tx, tripId);
    await kept.done();
  });
  revalidatePath(`/trips/${tripId}`, "layout");
}

/** Which roads for one day; the day is planned again. The same as the trip's: the day follows the trip. */
export async function setDayRoads(legId: number, road: RoadLike): Promise<{ error?: string }> {
  if (!(await owns("legs", legId))) return GONE;
  if (!isRoad(road)) return { error: "Choose a road." };
  const [l] = await sql<{ trip_id: number }[]>`
    update travel.legs l set road_pref = nullif(${road}, coalesce(t.road_pref, 'usual')), over_ok_km = null from travel.trips t
    where l.id = ${legId} and t.id = l.trip_id returning l.trip_id`;
  if (!l) return GONE;
  const r = await planLegFuel(legId);
  revalidatePath(`/trips/${l.trip_id}`, "layout");
  return r;
}

/** What planning a day's fuel needs: its places, bike, the stations the rider skipped and the ones chosen for this day. */
export async function fuelContext(legId: number) {
  if (!(await owns("legs", legId))) return { error: "That day no longer exists. Reload the page." } as const;
  const [leg] = await sql<{ trip_id: number; road: RoadLike; calm: boolean; day: string; vehicle_id: number | null; from_place: Place; to_place: Place; via: Place[]; fuel: FuelPlan | null; fuel_pins: { lat: number; lon: number }[]; route_choice: "short" | "long" | null; same_route: boolean; ferry_choice: "ferry" | "road" | null; same_ferry: boolean }[]>`
    select trip_id, day::text as day, vehicle_id, from_place, to_place, via, fuel, fuel_pins, route_choice, ferry_choice,
      coalesce(road_pref, (select t.road_pref from travel.trips t where t.id = trip_id), 'usual') as road,
      (own_km is not null or (select t.pace = 'own' from travel.trips t where t.id = trip_id) is true) as calm,
      ferry_choice_for is not distinct from concat_ws('|', from_place->>'name', via::text, to_place->>'name') as same_ferry,
      route_for is not distinct from concat_ws('|', from_place->>'name', via::text, to_place->>'name') as same_route from travel.legs where id = ${legId}`;
  if (!leg) return { error: "That day no longer exists. Reload the page." } as const;
  if (!leg.vehicle_id) return { error: "Pick a vehicle for this leg first." } as const;
  const [vehicle] = await sql<Vehicle[]>`select * from travel.vehicles where id = ${leg.vehicle_id}`;
  const skipped = await sql<{ lat: number; lon: number }[]>`select lat, lon from travel.skipped_stations where rider_id = ${await me()}`;
  const startUsed = await tankAtStart(legId);
  const tips = { ...tipOpts(await loadTips(), leg.day), fixes: await loadFixes(), pref: wanted(leg.road), calm: leg.calm };
  return { startUsed, tips, tripId: leg.trip_id, points: [leg.from_place, ...leg.via, leg.to_place], vehicle, skipped: [...skipped], pins: leg.fuel_pins ?? [], fuel: leg.fuel, route: leg.same_route ? leg.route_choice ?? null : null, ferry: leg.same_ferry ? leg.ferry_choice ?? null : null };
}

export async function allowStation(id: number) {
  if (!(await owns("skipped_stations", id))) return;
  await sql`delete from travel.skipped_stations where id = ${id}`;
  revalidatePath("/settings", "layout");
}

/** Plan one day's fuel, trying a second time if the map servers fail. A failure is kept on the day so it can say so. */
async function planOne(legId: number, points: Place[], v: Vehicle, opts: FuelOpts = {}): Promise<{ error?: string }> {
  let msg = "";
  const crow = crowKm(points);
  if (crow > FAR_KM) {
    const error = `This day is too long to plan, more than ${(Math.floor(crow / 100) * 100).toLocaleString("en-US")} km. Add overnight stops on the way first.`;
    await sql`update travel.legs set fuel_error = ${error} where id = ${legId}`;
    return { error };
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 3000));
    try {
      const plan = await planFuel(points, v, opts);
      await sql`update travel.legs set fuel = ${sql.json(plan)}, fuel_at = now(), fuel_error = null where id = ${legId}`;
      await nextDayTank(legId, plan);
      return {};
    } catch (e) {
      msg = (e as Error).message;
    }
  }
  const error = `Could not plan fuel stops: ${msg}.`;
  await sql`update travel.legs set fuel_error = ${error} where id = ${legId}`;
  return { error };
}


/** Fill in town names that an earlier plan couldn't find, without re-planning the route. */
export async function repairStopNames(legId: number): Promise<void> {
  if (!(await owns("legs", legId))) return;
  const [leg] = await sql<{ trip_id: number; fuel: FuelPlan | null }[]>`select trip_id, fuel from travel.legs where id = ${legId}`;
  const stops = leg?.fuel?.stops ?? [];
  const bad = stops.filter((s) => /^(Fuel station|Refueling Point) \(/.test(s.name));
  if (!bad.length) return;
  const names = await nameStops(bad.map((s) => ({ lat: s.lat, lon: s.lon })));
  bad.forEach((s, i) => (s.name = names[i]));
  await sql`update travel.legs set fuel = ${sql.json(leg.fuel!)} where id = ${legId}`;
  revalidatePath(`/trips/${leg.trip_id}`, "layout");
}

export async function setLegVehicle(legId: number, vehicleId: number) {
  if (!(await owns("legs", legId)) || !(await owns("vehicles", vehicleId))) return;
  const [row] = await sql<{ trip_id: number }[]>`update travel.legs set vehicle_id = ${vehicleId}, fuel = null where id = ${legId} returning trip_id`;
  if (row) revalidatePath(`/trips/${row.trip_id}`, "layout");
}

/** One bike for the whole trip: every riding day uses it, and all of them are planned again. */
export async function setTripBike(tripId: number, bikeId: number) {
  if (!(await owns("trips", tripId)) || !(await owns("vehicles", bikeId))) return;
  // Days already ridden keep their route and fuel stops.
  await sql`update travel.legs set vehicle_id = ${bikeId}, fuel = case when day < ${today()} then fuel end,
    fuel_error = case when day < ${today()} then fuel_error end, over_ok_km = case when day < ${today()} then over_ok_km end
    where trip_id = ${tripId} and mode in ('motorcycle', 'moto_support')`;
  revalidatePath(`/trips/${tripId}`, "layout");
  revalidatePath("/");
}

// ---------- Fixed days ----------
/** An answer to a change: `fixed` when it was not saved because it would move, shorten or drop a place on fixed days. The rider can then choose to do it anyway. */
export type Changed = { error?: string; fixed?: boolean };
class MovesFixed extends Error {}

/** Change a trip's days, all at once or not at all. Without `anyway`, nothing is saved when a place on fixed days (Jesse, Dec 26) would no longer be there on all of them. */
async function changeDays(tripId: number, anyway: boolean, work: (tx: TransactionSql) => Promise<unknown>): Promise<Changed> {
  const fixed = (tx: TransactionSql) => tx<{ id: number; name: string; place: string; check_in: string; check_out: string; start: string }[]>`
    select s.id, s.place->>'name' as name, s.place::text as place, s.check_in::text as check_in, s.check_out::text as check_out, t.start_date::text as start
    from travel.stays s join travel.trips t on t.id = s.trip_id where s.trip_id = ${tripId} and s.fixed order by s.check_in`;
  try {
    await sql.begin(async (tx) => {
      const before = await fixed(tx);
      await work(tx);
      if (anyway || !before.length) return;
      const after = await fixed(tx);
      const hit = before.find((b) => !after.some((a) => a.id === b.id && a.place === b.place && a.check_in <= b.check_in && a.check_out >= b.check_out));
      if (hit) throw new MovesFixed(`${hit.name.split(",")[0]} is fixed on ${stayDays(hit.start, hit.check_in, hit.check_out)}. This would change that.`);
    });
    return {};
  } catch (e) {
    if (e instanceof MovesFixed) return { error: e.message, fixed: true };
    throw e;
  }
}

/** The rider has to be in this place on exactly these days, or not any more. */
export async function setFixedDays(stayId: number, on: boolean): Promise<{ error?: string }> {
  if (!(await owns("stays", stayId))) return GONE;
  const [s] = await sql<{ trip_id: number }[]>`update travel.stays set fixed = ${!!on} where id = ${stayId} returning trip_id`;
  if (!s) return GONE;
  revalidatePath(`/trips/${s.trip_id}`, "layout");
  return {};
}

/** Undo "New towns": the days are as they were before it. */
export async function undoNewTowns(tripId: number): Promise<{ error?: string }> {
  if (!(await owns("trips", tripId))) return GONE;
  if (!(await restoreDays(tripId))) return { error: "The trip was changed after that, so this can't be undone any more." };
  revalidatePath(`/trips/${tripId}`, "layout");
  revalidatePath("/");
  return {};
}

export async function setLegVia(legId: number, via: Place[]) {
  if (!(await owns("legs", legId))) return;
  const [old] = await sql<{ via: Place[] }[]>`select via from travel.legs where id = ${legId}`;
  if (!old) return;
  // Only the time spent somewhere changed: the road, its fuel stops and the answers about the road stay.
  const same = old.via.length === via.length && old.via.every((v, i) => v.lat === via[i].lat && v.lon === via[i].lon);
  const was = sql`concat_ws('|', from_place->>'name', via::text, to_place->>'name')`;
  const is = sql`concat_ws('|', from_place->>'name', ${sql.json(via)}::jsonb::text, to_place->>'name')`;
  const [row] = await sql<{ trip_id: number }[]>`update travel.legs set via = ${sql.json(via)}, fuel = case when ${same} then fuel end,
    route_for = case when ${same} and route_for = ${was} then ${is} else route_for end,
    ferry_choice_for = case when ${same} and ferry_choice_for = ${was} then ${is} else ferry_choice_for end
    where id = ${legId} returning trip_id`;
  if (row) revalidatePath(`/trips/${row.trip_id}`, "layout");
}

/**
 * Stops and nights (lib/switchStops.ts): every switched stop at once. `sig`: the days as the rider saw them, so that an old screen can't change other ones.
 * `days`: how many days the trip took before, when that changed. `old`: nothing was saved, because the trip isn't as the rider saw it any more.
 */
export async function saveStops(tripId: number, switches: Switch[], sig: string, anyway = false): Promise<Changed & { days?: number; old?: boolean }> {
  if (!(await owns("trips", tripId))) return GONE;
  const t = await loadTrip(tripId), OLD = { old: true };
  if (!t || !Array.isArray(switches) || switches.some((s) => !["through", "2h", "half", "sleep"].includes(s?.kind)) || t.trip.suggest_stops || sig !== (await daysSig(sql, tripId))) return OLD;
  const { trip, legs, stays } = t, d = switchStops(legs, stays, switches, today());
  const start = iso(trip.start_date), was = daysBetween(start, iso(trip.end_date)) + 1;
  const old = (id: string | null) => legs.find((l) => String(l.id) === id);
  const r = await changeDays(tripId, anyway, async (tx) => {
    for (const [seq, l] of d.legs.entries()) {
      if (l.id == null) {
        await tx`insert into travel.legs (trip_id, seq, day, mode, vehicle_id, support_vehicle_id, road_pref, from_place, to_place, via)
          select trip_id, ${seq}, ${l.day}, mode, vehicle_id, support_vehicle_id, road_pref, ${tx.json(l.from)}::jsonb, ${tx.json(l.to)}::jsonb, ${tx.json(l.via)}::jsonb from travel.legs where id = ${l.of} and trip_id = ${tripId}`;
      } else if (l.road) {
        await tx`update travel.legs set seq = ${seq}, day = ${l.day}, from_place = ${tx.json(l.from)}, to_place = ${tx.json(l.to)}, via = ${tx.json(l.via)}, fuel = null, fuel_error = null, over_ok_km = null, short_ok = null where id = ${l.id}`;
      } else await tx`update travel.legs set seq = ${seq}, day = ${l.day} where id = ${l.id}`;
    }
    if (d.gone.length) await tx`delete from travel.legs where trip_id = ${tripId} and id = any(${d.gone}::bigint[])`;
    if (d.dropped.length) await tx`delete from travel.stays where trip_id = ${tripId} and id = any(${d.dropped.map(String)}::bigint[])`;
    for (const s of d.stays) await tx`update travel.stays set check_in = ${s.check_in}, check_out = ${s.check_out} where id = ${s.id} and trip_id = ${tripId}`;
    for (const s of d.added) await tx`insert into travel.stays (trip_id, seq, place, check_in, check_out, added, keep) values (${tripId}, 0, ${tx.json(s.place)}, ${s.check_in}, ${addDays(s.check_in, 1)}, false, true)`;
    await tx`update travel.stays s set seq = o.n from (
      select id, row_number() over (order by check_in, id) - 1 as n from travel.stays where trip_id = ${tripId}) o where s.id = o.id`;
    // Without a night left there are no towns for the app to choose again.
    const one = d.legs.length === 1;
    await tx`update travel.trips set end_date = end_date + ${d.shift}::int,
      direction = case when direction = 'sameday' and end_date + ${d.shift}::int > start_date then 'return' when direction = 'return' and end_date + ${d.shift}::int = start_date then 'sameday' else direction end,
      towns_km = case when ${one} then null else towns_km end, towns_from = case when ${one} then null else towns_from end where id = ${tripId}`;
  });
  if (r.error) return r;
  // Only the time spent somewhere changed: these keep their road and fuel stops.
  for (const l of d.legs) if (l.id && !l.road && JSON.stringify(old(l.id)!.via) !== JSON.stringify(l.via)) await setLegVia(+l.id, l.via);
  revalidatePath(`/trips/${tripId}`, "layout");
  revalidatePath("/");
  return d.shift ? { days: was } : {};
}

/** One day by the direct road instead of a scenic one (lib/scenicRoads.ts): without the towns the app chose to ride through. */
export async function directDay(legId: number): Promise<{ error?: string }> {
  if (!(await owns("legs", legId))) return GONE;
  const [leg] = await sql<{ trip_id: number; seq: number; via: Place[] }[]>`select trip_id, seq, via from travel.legs where id = ${legId}`;
  if (!leg) return { error: "That day no longer exists. Reload the page." };
  await setLegVia(legId, leg.via.filter((v) => !v.scenic));
  // How much longer the scenic road of the whole ride is, isn't known any more.
  await sql`update travel.legs set from_place = jsonb_set(from_place, '{ride,km}', 'null') where id = (
    select id from travel.legs where trip_id = ${leg.trip_id} and seq <= ${leg.seq} and jsonb_typeof(from_place->'ride') = 'object' order by seq desc limit 1)`;
  return {};
}

/** The late visit the app asks about on a day, worked out again here so that an old screen can't act on a changed day. */
async function lateOn(legId: number) {
  const [row] = await sql<{ trip_id: number }[]>`select trip_id from travel.legs where id = ${legId}`;
  const t = row && (await loadTrip(row.trip_id));
  const leg = t?.legs.find((l) => String(l.id) === String(legId));
  if (!t || !leg) return null;
  return { t, leg, late: lateVisit(leg, (await dayLimits())(leg)) };
}

/** The rider won't visit the town they sleep in before riding on. */
export async function dropMorningVisit(legId: number): Promise<{ error?: string }> {
  if (!(await owns("legs", legId))) return GONE;
  const [row] = await sql<{ trip_id: number }[]>`update travel.legs set from_place = from_place - 'visit' where id = ${legId} returning trip_id`;
  if (!row) return { error: "That day no longer exists. Reload the page." };
  revalidatePath(`/trips/${row.trip_id}`, "layout");
  return {};
}

/** "No, ride on" after a late visit: the app doesn't ask again. */
export async function rideOnAfterVisit(legId: number): Promise<{ error?: string }> {
  if (!(await owns("legs", legId))) return GONE;
  const c = await lateOn(legId);
  if (!c?.late) return { error: "This day changed. Reload the page." };
  await setLegVia(legId, c.leg.via.map((v) => (samePlace(v, c.late!.place) ? { ...v, go: true } : v)));
  return {};
}

/** The question about a long side road (lib/sideRoad.ts), for the place it was asked about. Looked up again, so that an old screen can't act on a changed day. */
async function answerSide(legId: number, place: { lat: number; lon: number }, to: (v: Place, s: SideRoad) => Place): Promise<{ error?: string }> {
  const [leg] = await sql<{ via: Place[]; fuel: FuelPlan | null }[]>`select via, fuel from travel.legs where id = ${legId}`;
  const s = leg && openSides(leg).find((x) => x.place.lat === place?.lat && x.place.lon === place?.lon);
  if (!s) return { error: "This day changed. Reload the page." };
  await setLegVia(legId, leg.via.map((v) => (asksSide(v) && samePlace(v, s.place) ? to(v, s) : v)));
  return {};
}
/** "Stay on the main road": the day passes the turn-off instead, and is planned again. */
export async function passSideRoad(legId: number, place: { lat: number; lon: number }): Promise<{ error?: string }> {
  if (!(await owns("legs", legId))) return GONE;
  const r = await answerSide(legId, place, turnPlace);
  if (r.error) return r;
  const plan = await planLegFuel(legId);
  const [leg] = await sql<{ trip_id: number }[]>`select trip_id from travel.legs where id = ${legId}`;
  if (leg) revalidatePath(`/trips/${leg.trip_id}`, "layout");
  return plan;
}
/** "Ride there anyway": the app doesn't ask again. */
export async function rideSideRoad(legId: number, place: { lat: number; lon: number }): Promise<{ error?: string }> {
  if (!(await owns("legs", legId))) return GONE;
  return answerSide(legId, place, (v) => ({ ...v, side: "go" }));
}

/** "Yes, sleep there": the night the app chose further on moves to the visited town. Reached at the end of the day, the visit is the next morning. */
export async function sleepAtVisit(legId: number): Promise<{ error?: string }> {
  if (!(await owns("legs", legId))) return GONE;
  const c = await lateOn(legId);
  const stay = c && appNight(c.t, c.leg);
  if (!c?.late || !stay) return { error: "This day changed. Reload the page." };
  const { t, leg, late } = c;
  const next = t.legs[t.legs.indexOf(leg) + 1];
  const place: Place = { name: late.place.name, lat: late.place.lat, lon: late.place.lon };
  const along = viaKm(leg);
  const before = along.filter((v) => v.km < late.km && v.place !== late.place).map((v) => v.place);
  const after = along.filter((v) => v.km >= late.km && v.place !== late.place).map((v) => v.place);
  await sql.begin(async (tx) => {
    await tx`update travel.stays set place = ${tx.json(place)}, keep = true where id = ${stay.id}`;
    await tx`update travel.legs set to_place = ${tx.json(place)}, via = ${tx.json(before)}, fuel = null, over_ok_km = null, short_ok = null where id = ${leg.id}`;
    await tx`update travel.legs set from_place = ${tx.json(late.morning ? { ...place, visit: late.place.visit! } : place)}, via = ${tx.json([...after, ...next.via])}, fuel = null, over_ok_km = null where id = ${next.id}`;
  });
  revalidatePath(`/trips/${leg.trip_id}`, "layout");
  revalidatePath("/");
  return {};
}

/** The rider's pick between the shorter, rougher route and the usual longer one (Jesse, Dec 23); the day is planned again. */
export async function setRouteChoice(legId: number, choice: "short" | "long") {
  if (!(await owns("legs", legId))) return GONE;
  const [l] = await sql<{ trip_id: number }[]>`
    update travel.legs set route_choice = ${choice}, route_for = ${sql`concat_ws('|', from_place->>'name', via::text, to_place->>'name')`}
    where id = ${legId} returning trip_id`;
  if (!l) return { error: "That day no longer exists. Reload the page." };
  const r = await planLegFuel(legId);
  revalidatePath(`/trips/${l.trip_id}`, "layout");
  return r;
}

/** Ferry or road for a day (Jesse, Dec 24); the day is planned again. */
export async function setFerryChoice(legId: number, choice: "ferry" | "road") {
  if (!(await owns("legs", legId))) return GONE;
  const [l] = await sql<{ trip_id: number }[]>`
    update travel.legs set ferry_choice = ${choice}, ferry_choice_for = ${sql`concat_ws('|', from_place->>'name', via::text, to_place->>'name')`}
    where id = ${legId} returning trip_id`;
  if (!l) return { error: "That day no longer exists. Reload the page." };
  const r = await planLegFuel(legId);
  revalidatePath(`/trips/${l.trip_id}`, "layout");
  return r;
}

/** How much of the day the ferry takes, waiting included (sets that day's limit), for the route it was given for. */
export async function setFerryTime(legId: number, time: "2h" | "half" | "most" | "unknown" | null) {
  if (!(await owns("legs", legId))) return;
  const [l] = await sql<{ trip_id: number }[]>`
    update travel.legs set ferry_time = ${time}, ferry_time_for = ${time ? sql`(fuel->>'route_km')::int` : null} where id = ${legId} returning trip_id`;
  if (l) revalidatePath(`/trips/${l.trip_id}`, "layout");
}

/** "keep" takes back the lower limit for twisty road, for the road the day has now; null lowers it again (Jesse, Dec 26). */
export async function setTwisty(legId: number, choice: "keep" | null) {
  if (!(await owns("legs", legId))) return;
  const [l] = await sql<{ trip_id: number }[]>`
    update travel.legs set twisty_choice = ${choice}, twisty_for = ${choice ? sql`(fuel->>'route_km')::int` : null} where id = ${legId} returning trip_id`;
  if (l) revalidatePath(`/trips/${l.trip_id}`, "layout");
}

/** Accept (or stop accepting) a long day: a little over the limit, or on a leisurely trip up to the bike's normal limit for the day. */
export async function acceptOverLimit(legId: number, accept: boolean): Promise<{ error?: string }> {
  if (!(await owns("legs", legId))) return GONE;
  const [row] = await sql<{ trip_id: number }[]>`select trip_id from travel.legs where id = ${legId}`;
  const leg = row && (await loadTrip(row.trip_id))?.legs.find((l) => String(l.id) === String(legId));
  if (!leg) return { error: "That day no longer exists. Reload the page." };
  if (accept) {
    const lim = (await dayLimits())(leg), km = leg.fuel?.route_km;
    if (!km || km > Math.max(lim.km + ACCEPT_OVER_KM, lim.longKm ?? 0)) return { error: "This day changed. Reload the page." };
    await sql`update travel.legs set over_ok_km = ${km} where id = ${legId} and (fuel->>'route_km')::int = ${km}`;
  } else await sql`update travel.legs set over_ok_km = null where id = ${legId}`;
  revalidatePath(`/trips/${leg.trip_id}`, "layout");
  return {};
}

/** Accept (or stop accepting) a short day, also when a long one follows. It holds until the day ends somewhere else. */
export async function keepShortDay(legId: number, keep: boolean): Promise<{ error?: string }> {
  if (!(await owns("legs", legId))) return GONE;
  const [row] = await sql<{ trip_id: number }[]>`select trip_id from travel.legs where id = ${legId}`;
  const leg = row && (await loadTrip(row.trip_id))?.legs.find((l) => String(l.id) === String(legId));
  if (!leg) return { error: "This day changed. Reload the page." };
  await sql`update travel.legs set short_ok = ${keep ? endKey(leg) : null} where id = ${legId}`;
  revalidatePath(`/trips/${leg.trip_id}`, "layout");
  return {};
}

/** A town for the night between two days, with the real length of both days. */
export type EvenTown = TownOption & { aKm: number; bKm: number };
/**
 * Towns that make a short day and the long one after it more even. The second day's road can turn back the way the rider came, so both
 * days are measured with the new town in them, and only towns that really help are offered (Jesse, Dec 26: a suggestion left a day of 9 km).
 * `straight`: without this night, both days are one ride of that many km, within the daily limit.
 */
export async function balanceTowns(legAId: number, legBId: number): Promise<{ towns: EvenTown[]; straight?: number; error?: string }> {
  if (!(await owns("legs", legAId, legBId))) return { towns: [], ...GONE };
  const [row] = await sql<{ trip_id: number }[]>`select trip_id from travel.legs where id = ${legAId}`;
  const trip = row && (await loadTrip(row.trip_id)), legs = trip?.legs;
  const a = legs?.find((l) => String(l.id) === String(legAId)), b = legs?.find((l) => String(l.id) === String(legBId));
  if (!a || !b) return { towns: [], error: "These days changed. Reload the page." };
  if (!a.fuel || !b.fuel) return { towns: [], error: "Tap Plan this day on that day first." };
  const short = a.fuel.route_km, long = b.fuel.route_km;
  try {
    const fixes = await loadFixes();
    const lim = (await dayLimits())(a, true), limit = lim.hours?.byKm.km ?? lim.km, { maxHours } = lim;
    const [near, whole] = await Promise.all([townsNear(b.fuel.line, Math.round((long - short) / 2)), routeLine([a.from_place, ...a.via, ...b.via, b.to_place], fixes, wanted(roadLike(trip!.trip, a)))]);
    const towns: EvenTown[] = [];
    for (const t of near) {
      const place: Place = { name: t.name, lat: t.lat, lon: t.lon };
      const { moved, kept } = splitVia(a.to_place, place, b.via);
      const [x, y] = await Promise.all([routeLine([a.from_place, ...a.via, ...moved, place], fixes, wanted(roadLike(trip!.trip, a))), routeLine([place, ...kept, b.to_place], fixes, wanted(roadLike(trip!.trip, b)))]);
      if (Math.min(x.route_km, y.route_km) > short && Math.max(x.route_km, y.route_km) < long) towns.push({ ...t, aKm: x.route_km, bKm: y.route_km });
    }
    const straight = !sameTown(a.from_place, b.to_place) && whole.route_km <= limit && rideClock(whole, (await ridingLevels())(trip!.trip.id)).total <= maxHours + HOURS_SLACK ? whole.route_km : undefined;
    return { towns, straight, error: towns.length || straight ? undefined : "No town on the way makes these two days more even." };
  } catch (e) {
    return { towns: [], error: `Could not look up towns: ${(e as Error).message}. Try again in a minute.` };
  }
}

/** Via points of a day that come before a new stop on it, and those after it. */
function splitVia(from: Place, place: Place, via: Place[]): { moved: Place[]; kept: Place[] } {
  const km = (p: Place) => haversineKm([from.lat, from.lon], [p.lat, p.lon]), split = km(place);
  return { moved: via.filter((v) => km(v) < split), kept: via.filter((v) => km(v) >= split) };
}

/** A town that doesn't lie on a day's ride, but at its start, at its end, or on a later day's ride (`later`; `next`: the very next one). */
export type TownFit = { at: "start" | "end" | "past"; to: string; canEnd: boolean; later?: { legId: number; day: string; from: string; next: boolean } };
/** Whether a town the rider searched for is really on this day's ride. Null when it is, or when there is no telling. */
export async function townFit(legId: number, place: Place): Promise<TownFit | null> {
  if (!(await owns("legs", legId))) return null;
  const [row] = await sql<{ trip_id: number }[]>`select trip_id from travel.legs where id = ${legId}`;
  const t = row && (await loadTrip(row.trip_id));
  const i = t ? t.legs.findIndex((l) => String(l.id) === String(legId)) : -1;
  if (!t || i < 0) return null;
  const { legs, stays, trip } = t, leg = legs[i];
  const crow = (p: Place) => haversineKm([p.lat, p.lon], [place.lat, place.lon]);
  const night = stays.find((s) => s.check_in === leg.day && s.place.name === leg.to_place.name);
  const base = { to: leg.to_place.name.split(",")[0], canEnd: !!legs[i + 1] && !!night && !night.fixed && daysBetween(night.check_in, night.check_out) === 1 && !samePlace(leg.to_place, destination(t)) };
  if (crow(leg.from_place) < 15) return { at: "start", ...base, canEnd: false };
  if (crow(leg.to_place) < 15) return { at: "end", ...base };
  if (!leg.fuel?.line?.length || kmToLine(place, leg.fuel.line) <= 25) return null;
  const ahead = stopsAhead(legs, i, trip.direction === "circular"), last = legs.indexOf(ahead[ahead.length - 1]);
  const k = legs.findIndex((l, n) => n > i && n <= last && !!l.fuel?.line?.length && kmToLine(place, l.fuel.line) <= 25);
  if (k < 0) return null;
  return { at: "past", ...base, later: { legId: legs[k].id, day: dayNo(trip.start_date, legs[k].day), from: legs[k].from_place.name.split(",")[0], next: k === i + 1 } };
}

/** Move the overnight stop between two days (an added stop) to `place`, then re-plan fuel for both days. The rider picked it, so it is kept from now on. */
export async function moveOvernight(legAId: number, legBId: number, place: Place): Promise<{ error?: string }> {
  if (!(await owns("legs", legAId, legBId))) return GONE;
  const rows = await sql<{ id: number; trip_id: number; day: string; from_place: Place; to_place: Place; via: Place[] }[]>`
    select id, trip_id, day::text as day, from_place, to_place, via from travel.legs where id in (${legAId}, ${legBId})`;
  const a = rows.find((r) => r.id === legAId);
  const b = rows.find((r) => r.id === legBId);
  if (!a || !b || a.trip_id !== b.trip_id || a.to_place.name !== b.from_place.name) return { error: "These days changed. Reload the page." };
  const old = a.to_place;
  // Via points of the second day that come before the new stop now belong to the first day.
  const { moved, kept } = splitVia(old, place, b.via);
  await sql.begin(async (tx) => {
    await tx`update travel.stays set place = ${tx.json(place)}, keep = true
      where trip_id = ${a.trip_id} and check_in = ${a.day} and place->>'name' = ${old.name}`;
    await tx`update travel.legs set to_place = ${tx.json(place)}, via = ${tx.json([...a.via, ...moved])}, fuel = null, over_ok_km = null, short_ok = null where id = ${legAId}`;
    await tx`update travel.legs set from_place = ${tx.json(place)}, via = ${tx.json(kept)}, fuel = null, over_ok_km = null where id = ${legBId}`;
  });
  revalidatePath(`/trips/${a.trip_id}`, "layout");
  return {};
}

/**
 * Change where a day ends.
 * If `place` is where a later day ends, the days in between are dropped and `how` says what happens to the freed nights:
 * "extra" adds them to the stay at `place`, "earlier" moves every later day earlier. When `place` has fixed days, the nights can also go before
 * this ride: "leaveLater" starts the trip later, "rest" stays longer where this day starts. Otherwise the night's stop is replaced.
 */
export async function changeDayEnd(legId: number, place: Place, how: "extra" | "earlier" | "leaveLater" | "rest" | null, last: "rideOn" | "endHere" = "endHere", anyway = false): Promise<Changed> {
  if (!(await owns("legs", legId))) return GONE;
  const [cur] = await sql<{ trip_id: number }[]>`select trip_id from travel.legs where id = ${legId}`;
  if (!cur) return { error: "That day no longer exists. Reload the page." };
  const legs = await sql<{ id: number; seq: number; day: string; from_place: Place; to_place: Place }[]>`
    select id, seq, day::text as day, from_place, to_place from travel.legs where trip_id = ${cur.trip_id} order by seq`;
  const i = legs.findIndex((l) => String(l.id) === String(legId));
  const a = legs[i];
  if (!a) return { error: "That day no longer exists. Reload the page." };
  if (place.name === a.from_place.name || haversineKm([a.from_place.lat, a.from_place.lon], [place.lat, place.lon]) < 3)
    return { error: `That's where this day starts. Pick a different town to end the day in, or make it a rest day.` };
  if (samePlace(place, a.to_place)) return { error: `This day already ends in ${place.name.split(",")[0]}.` };
  const [trip] = await sql<{ direction: string }[]>`select direction from travel.trips where id = ${cur.trip_id}`;
  // A stop on the way home with the same name is another night, not where this day goes on to.
  const go = stopsAhead(legs, i, trip.direction === "circular").find((l) => sameTown(l.to_place, place));
  if (go) place = go.to_place; // the town as the trip knows it
  const j = go ? legs.indexOf(go) : -1;

  if (j === -1 && !legs[i + 1] && last === "rideOn") {
    // The last ride (Jesse, Dec 22: George Test lost its way home this way), when the rider chooses to still finish there:
    // sleep at the new place and ride on to the old end the next day; the trip ends a day later.
    return addOvernightStop(legId, place, "push", null, 1, false, null, anyway);
  }
  let res: Changed;
  if (j === -1) {
    // A new place: replace this night's stop; the next day starts from there.
    const old = a.to_place;
    const next = legs[i + 1]?.from_place.name === old.name ? legs[i + 1] : null;
    res = await changeDays(cur.trip_id, anyway, async (tx) => {
      await tx`update travel.stays set place = ${tx.json(place)}, added = false, fixed = false
        where trip_id = ${cur.trip_id} and check_in = ${a.day} and place->>'name' = ${old.name}`;
      await tx`update travel.legs set to_place = ${tx.json(place)}, fuel = null, over_ok_km = null, short_ok = null where id = ${a.id}`;
      if (next) await tx`update travel.legs set from_place = ${tx.json(place)}, fuel = null, over_ok_km = null where id = ${next.id}`;
    });
  } else {
    const end = legs[j];
    const freed = daysBetween(a.day, end.day);
    const [arrival] = await sql<{ id: number }[]>`
      select id from travel.stays where trip_id = ${cur.trip_id} and check_in = ${end.day} and place->>'name' = ${place.name}`;
    if (freed > 0 && !how) return { error: "Choose what to do with the free night." };
    if (how === "extra" && !arrival) return { error: `There is no stay at ${place.name.split(",")[0]} to add nights to.` };
    if (how === "leaveLater" || how === "rest") {
      const [t] = await sql<{ start: string }[]>`select start_date::text as start from travel.trips where id = ${cur.trip_id}`;
      const [night] = await sql<{ id: number }[]>`select id from travel.stays where trip_id = ${cur.trip_id} and check_out = ${a.day} and place->>'name' = ${a.from_place.name}`;
      if (how === "leaveLater" ? t.start <= today() : !night) return { error: "This trip changed. Reload the page." };
    }
    const dropped = legs.slice(i + 1, j + 1).map((l) => l.id);
    res = await changeDays(cur.trip_id, anyway, async (tx) => {
      await tx`delete from travel.legs where id in ${tx(dropped)}`;
      // Nights at the skipped stops go.
      await tx`delete from travel.stays where trip_id = ${cur.trip_id} and check_in >= ${a.day} and check_in < ${end.day}`;
      await tx`update travel.legs set to_place = ${tx.json(place)}, via = '[]', fuel = null, over_ok_km = null, short_ok = null where id = ${a.id}`;
      if (freed > 0 && how === "extra") {
        await tx`update travel.stays set check_in = ${a.day} where id = ${arrival!.id}`;
      } else if (freed > 0 && how === "leaveLater") {
        await tx`update travel.legs set day = day + ${freed}::int where trip_id = ${cur.trip_id} and seq <= ${a.seq}`;
        await tx`update travel.stays set check_in = check_in + ${freed}::int, check_out = check_out + ${freed}::int where trip_id = ${cur.trip_id} and check_in < ${a.day}`;
        await tx`update travel.trips set start_date = start_date + ${freed}::int where id = ${cur.trip_id}`;
      } else if (freed > 0 && how === "rest") {
        await tx`update travel.legs set day = ${end.day} where id = ${a.id}`;
        await tx`update travel.stays set check_out = ${end.day} where trip_id = ${cur.trip_id} and check_out = ${a.day} and place->>'name' = ${a.from_place.name}`;
      } else if (freed > 0) {
        await tx`update travel.legs set day = day - ${freed}::int where trip_id = ${cur.trip_id} and seq > ${end.seq}`;
        await tx`update travel.stays set check_in = check_in - ${freed}::int, check_out = check_out - ${freed}::int
          where trip_id = ${cur.trip_id} and check_in >= ${end.day}`;
        await tx`update travel.trips set end_date = end_date - ${freed}::int where id = ${cur.trip_id}`;
      }
      await tx`update travel.legs l set seq = o.n from (
        select id, row_number() over (order by seq) - 1 as n from travel.legs where trip_id = ${cur.trip_id}) o where l.id = o.id`;
      await tx`update travel.stays s set seq = o.n from (
        select id, row_number() over (order by check_in, id) - 1 as n from travel.stays where trip_id = ${cur.trip_id}) o where s.id = o.id`;
    });
  }
  if (res.error) return res;
  revalidatePath(`/trips/${cur.trip_id}`, "layout");
  revalidatePath("/");
  return {};
}

/**
 * Travel on a rest day. `legId` is the ride that follows the rest day.
 * If `place` is a stop of the trip (that ride's destination or a later one), that ride moves to `day` and ends there,
 * dropping the stops in between; `how` says what happens to the nights that free up ("extra" at `place`, or "earlier").
 * If `place` is a new town, you ride there on `day` and sleep there until the next ride, which then starts from it.
 */
export async function restDayTravel(legId: number, day: string, place: Place, how: "extra" | "earlier" | null, anyway = false): Promise<Changed> {
  if (!(await owns("legs", legId))) return GONE;
  const [cur] = await sql<{ trip_id: number }[]>`select trip_id from travel.legs where id = ${legId}`;
  if (!cur) return { error: "That day no longer exists. Reload the page." };
  const legs = await sql<{ id: number; seq: number; day: string; mode: string; vehicle_id: number | null; support_vehicle_id: number | null; from_place: Place; to_place: Place }[]>`
    select id, seq, day::text as day, mode, vehicle_id, support_vehicle_id, from_place, to_place from travel.legs where trip_id = ${cur.trip_id} order by seq`;
  const i = legs.findIndex((l) => String(l.id) === String(legId));
  const b = legs[i];
  if (daysBetween(day, b.day) < 1) return { error: "That day already has travel. Reload the page." };
  const x = b.from_place;
  const [trip] = await sql<{ direction: string }[]>`select direction from travel.trips where id = ${cur.trip_id}`;
  const go = stopsAhead(legs, i, trip.direction === "circular", true).find((l) => sameTown(l.to_place, place));
  if (go) place = go.to_place;
  const k = go ? legs.indexOf(go) : -1;
  if (place.name === x.name || haversineKm([x.lat, x.lon], [place.lat, place.lon]) < 3)
    return { error: `You're already in ${x.name.split(",")[0]} that day. Pick a different town to ride to, or keep it as a rest day.` };

  let res: Changed;
  if (k === -1) {
    // New town: ride there on the rest day and sleep there until the next ride.
    res = await changeDays(cur.trip_id, anyway, async (tx) => {
      await tx`update travel.stays set check_out = ${day} where trip_id = ${cur.trip_id} and check_out = ${b.day} and place->>'name' = ${x.name}`;
      await tx`update travel.legs set seq = seq + 1 where trip_id = ${cur.trip_id} and seq >= ${b.seq}`;
      await tx`insert into travel.legs (trip_id, seq, day, mode, vehicle_id, support_vehicle_id, from_place, to_place, via)
        values (${cur.trip_id}, ${b.seq}, ${day}, ${b.mode}, ${b.vehicle_id}, ${b.support_vehicle_id}, ${tx.json(x)}, ${tx.json(place)}, '[]')`;
      await tx`update travel.legs set from_place = ${tx.json(place)}, via = '[]', fuel = null, over_ok_km = null where id = ${b.id}`;
      await tx`insert into travel.stays (trip_id, seq, place, check_in, check_out, added) values (${cur.trip_id}, 0, ${tx.json(place)}, ${day}, ${b.day}, false)`;
      await tx`update travel.stays s set seq = o.n from (
        select id, row_number() over (order by check_in, id) - 1 as n from travel.stays where trip_id = ${cur.trip_id}) o where s.id = o.id`;
    });
  } else {
    const end = legs[k];
    const freed = daysBetween(day, end.day);
    const [arrival] = await sql<{ id: number }[]>`
      select id from travel.stays where trip_id = ${cur.trip_id} and check_in = ${end.day} and place->>'name' = ${place.name}`;
    if (!how) return { error: "Choose what to do with the free night." };
    if (how === "extra" && !arrival) return { error: `There is no stay at ${place.name.split(",")[0]} to add nights to.` };
    const dropped = legs.slice(i + 1, k + 1).map((l) => l.id);
    res = await changeDays(cur.trip_id, anyway, async (tx) => {
      await tx`update travel.stays set check_out = ${day} where trip_id = ${cur.trip_id} and check_out = ${b.day} and place->>'name' = ${x.name}`;
      if (dropped.length) {
        await tx`delete from travel.legs where id in ${tx(dropped)}`;
        await tx`delete from travel.stays where trip_id = ${cur.trip_id} and check_in >= ${b.day} and check_in < ${end.day}`;
        await tx`update travel.legs set to_place = ${tx.json(place)}, via = '[]', fuel = null, over_ok_km = null, short_ok = null where id = ${b.id}`;
      }
      await tx`update travel.legs set day = ${day} where id = ${b.id}`;
      if (how === "extra") {
        await tx`update travel.stays set check_in = ${day} where id = ${arrival!.id}`;
      } else {
        await tx`update travel.legs set day = day - ${freed}::int where trip_id = ${cur.trip_id} and seq > ${end.seq}`;
        await tx`update travel.stays set check_in = check_in - ${freed}::int, check_out = check_out - ${freed}::int
          where trip_id = ${cur.trip_id} and check_in >= ${end.day}`;
        await tx`update travel.trips set end_date = end_date - ${freed}::int where id = ${cur.trip_id}`;
      }
      await tx`update travel.legs l set seq = o.n from (
        select id, row_number() over (order by seq) - 1 as n from travel.legs where trip_id = ${cur.trip_id}) o where l.id = o.id`;
      await tx`update travel.stays s set seq = o.n from (
        select id, row_number() over (order by check_in, id) - 1 as n from travel.stays where trip_id = ${cur.trip_id}) o where s.id = o.id`;
    });
  }
  if (res.error) return res;
  revalidatePath(`/trips/${cur.trip_id}`, "layout");
  revalidatePath("/");
  return {};
}

const NO_SPARE = "That stop has no spare night any more. Reload the page.";
type Give = { id: number; check_in: string };
/** A stop of this trip, reached on `day` or later, that can give up a night. */
async function laterStay(tripId: number, day: string, stayId: number | null): Promise<Give | null> {
  const [s] = await sql<Give[]>`
    select id, check_in::text as check_in from travel.stays
    where id = ${stayId} and trip_id = ${tripId} and check_in >= ${day} and check_out - check_in >= 2`;
  return s ?? null;
}
/** That stop gives up its first night: the rides from `seq` up to it and the nights in between move a day later, everything after it stays. */
async function giveNight(tx: TransactionSql, tripId: number, seq: number, day: string, give: Give) {
  await tx`update travel.legs set day = day + 1 where trip_id = ${tripId} and seq >= ${seq} and day <= ${give.check_in}`;
  await tx`update travel.stays set check_in = check_in + 1, check_out = check_out + 1 where trip_id = ${tripId} and check_in >= ${day} and check_in < ${give.check_in}`;
  await tx`update travel.stays set check_in = check_in + 1 where id = ${give.id}`;
}

/**
 * Turn a riding day into a rest day: you stay a night longer where you are and the ride moves to the next day.
 * push: every later day moves a day later; later: the stop `takeStayId` further on gives up a night, so the end date stays; start: the trip starts a day earlier.
 */
export async function makeRestDay(legId: number, how: "push" | "later" | "start", anyway = false, takeStayId: number | null = null): Promise<Changed> {
  if (!(await owns("legs", legId))) return GONE;
  const [a] = await sql<{ trip_id: number; seq: number; day: string; from_place: Place; to_place: Place }[]>`
    select trip_id, seq, day::text as day, from_place, to_place from travel.legs where id = ${legId}`;
  if (!a) return { error: "That day no longer exists. Reload the page." };
  const next = addDays(a.day, 1);
  const give = how === "later" ? await laterStay(a.trip_id, a.day, takeStayId) : null;
  if (how === "later" && !give) return { error: NO_SPARE };
  const [first] = await sql<{ seq: number }[]>`select min(seq) as seq from travel.legs where trip_id = ${a.trip_id}`;
  if (how === "start") {
    const [t] = await sql<{ start: string }[]>`select start_date::text as start from travel.trips where id = ${a.trip_id}`;
    if (first?.seq === a.seq || t.start <= today() || addDays(t.start, -1) < today()) return { error: "The trip can't start a day earlier. Let the later days move back instead." };
  }
  const r = await changeDays(a.trip_id, anyway, async (tx) => {
    if (how === "start") {
      // Everything before this ride moves a day earlier, and the night before it becomes two.
      await tx`update travel.legs set day = day - 1 where trip_id = ${a.trip_id} and seq < ${a.seq}`;
      await tx`update travel.stays set check_in = check_in - 1, check_out = case when check_out = ${a.day} then check_out else check_out - 1 end where trip_id = ${a.trip_id} and check_in < ${a.day}`;
      await tx`update travel.trips set start_date = start_date - 1 where id = ${a.trip_id}`;
      return;
    }
    // The night where you are now gets longer (none to extend on the first day, when you leave from home).
    await tx`update travel.stays set check_out = ${next} where trip_id = ${a.trip_id} and check_out = ${a.day} and place->>'name' = ${a.from_place.name}`;
    if (how === "push") {
      await tx`update travel.legs set day = day + 1 where trip_id = ${a.trip_id} and seq >= ${a.seq}`;
      await tx`update travel.stays set check_in = check_in + 1, check_out = check_out + 1 where trip_id = ${a.trip_id} and check_in >= ${a.day}`;
      await tx`update travel.trips set end_date = end_date + 1 where id = ${a.trip_id}`;
    } else await giveNight(tx, a.trip_id, a.seq, a.day, give!);
    if (first?.seq === a.seq) await tx`update travel.trips set start_date = start_date + 1 where id = ${a.trip_id}`;
  });
  if (r.error) return r;
  revalidatePath(`/trips/${a.trip_id}`, "layout");
  revalidatePath("/");
  return {};
}

/**
 * Split a long day in two with an overnight stop at `place`.
 * push: every later leg and stay moves a day later and the trip ends a day later.
 * later: the stop `takeStayId` further on gives up a night, so the end date stays. take: a stop before this ride does.
 */
export async function addOvernightStop(
  legId: number, place: Place, how: "push" | "later" | "start" | "take", accommodation: string | null, nights = 1, added = true, takeStayId: number | null = null, anyway = false, fixed = false,
): Promise<Changed> {
  if (!(await owns("legs", legId))) return GONE;
  const [leg] = await sql<{ trip_id: number; seq: number; day: string; mode: string; vehicle_id: number | null; support_vehicle_id: number | null; from_place: Place; to_place: Place; via: Place[] }[]>`
    select trip_id, seq, day::text as day, mode, vehicle_id, support_vehicle_id, from_place, to_place, via from travel.legs where id = ${legId}`;
  if (!leg) return { error: "That day no longer exists. Reload the page." };
  const n = Math.max(1, Math.round(nights));
  if ((how === "later" || how === "take") && n !== 1) return { error: "Only one night can be found that way." };
  // push/later: the first part stays on this day; start/take: the first part moves a day earlier.
  const early = how === "start" || how === "take";
  const shift = how === "start" ? n : 1; // how many days the first part moves earlier
  if (how === "start") {
    const [t] = await sql<{ start: string }[]>`select start_date::text as start from travel.trips where id = ${leg.trip_id}`;
    if (t && addDays(t.start, -n) < today()) return { error: "The trip can't start in the past. Let the later days move back instead." };
  }
  const day1 = early ? addDays(leg.day, -shift) : leg.day;
  const day2 = early ? leg.day : addDays(leg.day, n);
  const give = how === "later" ? await laterStay(leg.trip_id, leg.day, takeStayId) : null;
  if (how === "later" && !give) return { error: NO_SPARE };
  let take: { id: number; check_out: string } | undefined;
  if (how === "take") {
    [take] = await sql<{ id: number; check_out: string }[]>`
      select id, check_out::text as check_out from travel.stays
      where id = ${takeStayId} and trip_id = ${leg.trip_id} and check_out <= ${leg.day} and check_out - check_in >= 2`;
    if (!take) return { error: "That stop has no spare night any more. Reload the page." };
  }

  const ll = (p: Place): [number, number] => [p.lat, p.lon];
  const fromStart = (p: Place) => haversineKm(ll(leg.from_place), ll(p));
  const split = fromStart(place);
  // Sleeping in a town that was only going to be visited: no visit any more, unless the rider gets there too late for it.
  const here = leg.via.find((v) => samePlace(v, place));
  const rest = leg.via.filter((v) => !samePlace(v, place));
  const morning = !!here?.visit && !!(await lateOn(legId))?.late?.morning;
  const first = rest.filter((v) => fromStart(v) < split);
  const second = rest.filter((v) => fromStart(v) >= split);

  const r = await changeDays(leg.trip_id, anyway, async (tx) => {
    if (how === "push") {
      await tx`update travel.legs set day = day + ${n}::int where trip_id = ${leg.trip_id} and seq > ${leg.seq}`;
      await tx`update travel.stays set check_in = check_in + ${n}::int, check_out = check_out + ${n}::int where trip_id = ${leg.trip_id} and check_in >= ${leg.day}`;
      await tx`update travel.trips set end_date = end_date + ${n}::int where id = ${leg.trip_id}`;
    } else if (how === "later") {
      await giveNight(tx, leg.trip_id, leg.seq + 1, leg.day, give!);
    } else {
      // Everything from the trip start (start) or from leaving the chosen stop (take) up to this day moves a day earlier.
      const from = how === "start" ? "0001-01-01" : take!.check_out;
      await tx`update travel.legs set day = day - ${shift}::int where trip_id = ${leg.trip_id} and seq <= ${leg.seq} and day >= ${from}`;
      await tx`update travel.stays set check_in = check_in - ${shift}::int, check_out = check_out - ${shift}::int
        where trip_id = ${leg.trip_id} and check_in >= ${from} and check_out <= ${leg.day}`;
      if (how === "start") await tx`update travel.trips set start_date = start_date - ${shift}::int where id = ${leg.trip_id}`;
      else await tx`update travel.stays set check_out = check_out - 1 where id = ${take!.id}`;
    }
    await tx`update travel.legs set seq = seq + 1 where trip_id = ${leg.trip_id} and seq > ${leg.seq}`;
    await tx`update travel.legs set to_place = ${tx.json(place)}, via = ${tx.json(first)}, fuel = null, over_ok_km = null, short_ok = null where id = ${legId}`;
    await tx`insert into travel.legs (trip_id, road_pref, seq, day, mode, vehicle_id, support_vehicle_id, from_place, to_place, via)
      values (${leg.trip_id}, (select road_pref from travel.legs where id = ${legId}), ${leg.seq + 1}, ${day2}, ${leg.mode}, ${leg.vehicle_id}, ${leg.support_vehicle_id},
        ${tx.json(morning ? { ...place, visit: here!.visit! } : place)}, ${tx.json(leg.to_place)}, ${tx.json(second)})`;
    await tx`insert into travel.stays (trip_id, seq, place, check_in, check_out, accommodation, added, keep, fixed)
      values (${leg.trip_id}, 0, ${tx.json(place)}, ${day1}, ${day2}, ${accommodation}, ${added}, true, ${fixed})`;
    await tx`update travel.stays s set seq = o.n from (
      select id, row_number() over (order by check_in, id) - 1 as n from travel.stays where trip_id = ${leg.trip_id}) o
      where s.id = o.id`;
  });
  if (r.error) return r;
  if (accommodation) await sql`insert into travel.options (type, value) values ('accommodation', ${accommodation}) on conflict do nothing`;
  revalidatePath(`/trips/${leg.trip_id}`, "layout");
  revalidatePath("/");
  return {};
}

export type AddDays =
  | { kind: "nights"; legId: number; nights: number; grow?: "later" | "earlier" }
  | { kind: "stop"; legId: number; place: Place; nights: number; accommodation: string | null; fixed?: boolean; grow?: "later" | "earlier" }
  | { kind: "extend"; place: Place | null; nightsBefore: number; nightsAfter: number; accommodation: string | null }
  | { kind: "earlier"; nights: number };

/** Add days to a trip: extra nights at a stop, a new stop on the way, more at the end, or leave earlier. */
export async function addTripDays(tripId: number, a: AddDays, anyway = false): Promise<Changed> {
  if (!(await owns("trips", tripId))) return GONE;
  if (a.kind === "stop") {
    if (a.nights < 1) return { error: "Choose at least one night." };
    return addOvernightStop(a.legId, a.place, a.grow === "earlier" ? "start" : "push", a.accommodation, a.nights, false, null, anyway, a.fixed);
  }
  const legs = await sql<{ id: number; seq: number; day: string; mode: string; vehicle_id: number | null; support_vehicle_id: number | null; to_place: Place }[]>`
    select id, seq, day::text as day, mode, vehicle_id, support_vehicle_id, to_place from travel.legs where trip_id = ${tripId} order by seq`;
  if (!legs.length) return { error: "This trip has no days to add to." };

  if (a.kind === "nights" || (a.kind === "extend" && !a.place)) {
    const n = a.kind === "nights" ? Math.round(a.nights) : Math.round(a.nightsBefore);
    if (n < 1) return { error: "Choose at least one night." };
    const leg = a.kind === "nights" ? legs.find((l) => String(l.id) === String(a.legId)) : legs[legs.length - 1];
    if (!leg) return { error: "That day no longer exists. Reload the page." };
    const [stay] = await sql<{ id: number }[]>`
      select id from travel.stays where trip_id = ${tripId} and check_in = ${leg.day} and place->>'name' = ${leg.to_place.name}`;
    if (a.kind === "nights" && a.grow === "earlier") {
      // Start earlier: every day up to and including the ride to this stop moves n days earlier; the end date stays.
      const [t] = await sql<{ start: string }[]>`select start_date::text as start from travel.trips where id = ${tripId}`;
      if (addDays(t.start, -n) < today()) return { error: "The trip can't start in the past. Let the later days move back instead." };
      const r = await changeDays(tripId, anyway, async (tx) => {
        await tx`update travel.legs set day = day - ${n}::int where trip_id = ${tripId} and seq <= ${leg.seq}`;
        await tx`update travel.stays set check_in = check_in - ${n}::int, check_out = check_out - ${n}::int where trip_id = ${tripId} and check_out <= ${leg.day}`;
        if (stay) await tx`update travel.stays set check_in = check_in - ${n}::int where id = ${stay.id}`;
        else await tx`insert into travel.stays (trip_id, seq, place, check_in, check_out) values (${tripId}, 0, ${tx.json(leg.to_place)}, ${addDays(leg.day, -n)}, ${leg.day})`;
        await tx`update travel.trips set start_date = start_date - ${n}::int where id = ${tripId}`;
        await tx`update travel.stays s set seq = o.n from (
          select id, row_number() over (order by check_in, id) - 1 as n from travel.stays where trip_id = ${tripId}) o where s.id = o.id`;
      });
      if (r.error) return r;
      revalidatePath(`/trips/${tripId}`, "layout");
      revalidatePath("/");
      return {};
    }
    const r = await changeDays(tripId, anyway, async (tx) => {
      await tx`update travel.legs set day = day + ${n}::int where trip_id = ${tripId} and seq > ${leg.seq}`;
      await tx`update travel.stays set check_in = check_in + ${n}::int, check_out = check_out + ${n}::int where trip_id = ${tripId} and check_in > ${leg.day}`;
      if (stay) await tx`update travel.stays set check_out = check_out + ${n}::int where id = ${stay.id}`;
      else await tx`insert into travel.stays (trip_id, seq, place, check_in, check_out) values (${tripId}, 0, ${tx.json(leg.to_place)}, ${leg.day}, ${addDays(leg.day, n)})`;
      await tx`update travel.trips set end_date = end_date + ${n}::int where id = ${tripId}`;
      await tx`update travel.stays s set seq = o.n from (
        select id, row_number() over (order by check_in, id) - 1 as n from travel.stays where trip_id = ${tripId}) o where s.id = o.id`;
    });
    if (r.error) return r;
  } else if (a.kind === "extend") {
    const last = legs[legs.length - 1];
    const before = Math.max(0, Math.round(a.nightsBefore));
    const after = Math.max(0, Math.round(a.nightsAfter));
    const day = addDays(last.day, before);
    const [stay] = await sql<{ id: number }[]>`
      select id from travel.stays where trip_id = ${tripId} and check_in = ${last.day} and place->>'name' = ${last.to_place.name}`;
    await sql.begin(async (tx) => {
      if (before === 0) {
        // Riding on the same day: the last ride carries on, with its old end as a via point.
        const [l] = await tx<{ via: Place[] }[]>`select via from travel.legs where id = ${last.id}`;
        await tx`update travel.legs set to_place = ${tx.json(a.place!)}, via = ${tx.json([...l.via, last.to_place])}, fuel = null, over_ok_km = null, short_ok = null where id = ${last.id}`;
      }
      if (before > 0) {
        if (stay) await tx`update travel.stays set check_out = ${day} where id = ${stay.id}`;
        else await tx`insert into travel.stays (trip_id, seq, place, check_in, check_out) values (${tripId}, 0, ${tx.json(last.to_place)}, ${last.day}, ${day})`;
      }
      if (before > 0) await tx`insert into travel.legs (trip_id, seq, day, mode, vehicle_id, support_vehicle_id, from_place, to_place, via)
        values (${tripId}, ${last.seq + 1}, ${day}, ${last.mode}, ${last.vehicle_id}, ${last.support_vehicle_id}, ${tx.json(last.to_place)}, ${tx.json(a.place!)}, '[]')`;
      if (after > 0) await tx`insert into travel.stays (trip_id, seq, place, check_in, check_out, accommodation)
        values (${tripId}, 0, ${tx.json(a.place!)}, ${day}, ${addDays(day, after)}, ${a.accommodation})`;
      await tx`update travel.trips set end_date = ${addDays(day, after)} where id = ${tripId}`;
      await tx`update travel.stays s set seq = o.n from (
        select id, row_number() over (order by check_in, id) - 1 as n from travel.stays where trip_id = ${tripId}) o where s.id = o.id`;
    });
    if (a.accommodation) await sql`insert into travel.options (type, value) values ('accommodation', ${a.accommodation}) on conflict do nothing`;
  } else {
    // Leave earlier: the first ride moves earlier and the extra nights go to its destination.
    const n = Math.round(a.nights);
    if (n < 1) return { error: "Choose at least one day." };
    const first = legs[0];
    const [stay] = await sql<{ id: number }[]>`
      select id from travel.stays where trip_id = ${tripId} and check_in = ${first.day} and place->>'name' = ${first.to_place.name}`;
    if (!stay) return { error: `There is no stay at ${first.to_place.name.split(",")[0]} for the extra nights. Add a stop instead.` };
    await sql.begin(async (tx) => {
      await tx`update travel.legs set day = day - ${n}::int where id = ${first.id}`;
      await tx`update travel.stays set check_in = check_in - ${n}::int where id = ${stay.id}`;
      await tx`update travel.trips set start_date = start_date - ${n}::int where id = ${tripId}`;
    });
  }
  revalidatePath(`/trips/${tripId}`, "layout");
  revalidatePath("/");
  return {};
}

// ---------- Review ----------
export async function neverPack(itemId: number, tripId: number) {
  if (!(await owns("packing_items", itemId)) || !(await owns("trips", tripId))) return;
  await switchOwn(itemId, false);
  revalidatePath(`/trips/${tripId}`, "layout");
}

export async function finishReview(tripId: number, notes: string) {
  if (!(await owns("trips", tripId))) return;
  await sql.begin(async (tx) => {
    const [t] = await tx<{ status: string }[]>`select status from travel.trips where id = ${tripId} for update`;
    if (t?.status !== "reviewed") {
      // Learn: count how often each master item is packed and left unused.
      await tx`update travel.packing_items pi set
          times_packed = times_packed + 1,
          times_unused = times_unused + (case when ti.unused then 1 else 0 end)
        from travel.trip_items ti where ti.trip_id = ${tripId} and ti.item_id = pi.id and ti.source <> 'forgot' and not ti.removed and not ti.other_carries
          and (ti.packed or not exists (select 1 from travel.trip_items x where x.trip_id = ${tripId} and x.packed))`;
    }
    await tx`update travel.trips set status = 'reviewed', review_notes = ${notes.trim() || null} where id = ${tripId}`;
  });
  revalidatePath("/");
  redirect(`/trips/${tripId}`);
}

// ---------- Settings ----------
const csv = (v: FormDataEntryValue | null) =>
  String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const num = (v: FormDataEntryValue | null, d = 0) => (String(v ?? "").trim() === "" ? d : Number(v));

/** The units a form was shown in: another tab may have changed the setting since. */
const formUnits = (form: FormData) => unitsFor(readUnits(form.get("units")));

export async function saveVehicle(form: FormData) {
  const rider = await me();
  const id = num(form.get("id"));
  if (!(await owns("vehicles", id || null))) return;
  const name = String(form.get("name") ?? "").trim();
  if (!name) return;
  const kind = form.get("kind") === "motorcycle" ? "motorcycle" : "car";
  // In the units the form was shown in. A number the rider didn't touch stays exactly what it was.
  const u = formUnits(form), [old] = id ? await sql<{ refuel_km: number; max_km: number; max_day_km: number | null }[]>`select refuel_km, max_km, max_day_km from travel.vehicles where id = ${id}` : [];
  const refuel = u.typed(num(form.get("refuel_km"), u.n(300)), old?.refuel_km);
  const max = Math.max(u.typed(num(form.get("max_km"), u.n(refuel)), old?.max_km), refuel);
  const active = form.get("active") !== "off";
  const dayRaw = num(form.get("max_day_km"), 0);
  const dayKm = kind === "motorcycle" && dayRaw > 0 ? u.typed(Math.round(dayRaw), old?.max_day_km ?? (await maxDayKm())) : null;
  const iconColor = ["orange", "red", "blue", "green", "yellow", "black", "grey", "white"].includes(String(form.get("icon_color"))) ? String(form.get("icon_color")) : "orange";
  const icon = ["superbike", "adventure", "offroad", "classic"].includes(String(form.get("icon"))) ? String(form.get("icon")) : "superbike";
  if (id) await sql`update travel.vehicles set name=${name}, kind=${kind}, refuel_km=${refuel}, max_km=${max}, active=${active}, max_day_km=${dayKm}, icon=${icon}, icon_color=${iconColor} where id=${id}`;
  const saved = id || (await sql<{ id: number }[]>`insert into travel.vehicles (name, kind, refuel_km, max_km, max_day_km, icon, icon_color) values (${name}, ${kind}, ${refuel}, ${max}, ${dayKm}, ${icon}, ${iconColor}) returning id`)[0].id;
  // The bike new trips start with. A bike that is hidden stops being it, and without the question on the form nothing changes.
  const can = active && kind === "motorcycle", asked = form.get("default_asked") === "1";
  if (can && asked && form.get("default_bike") === "on") await sql`insert into travel.settings (key, value) values ('default_bike', ${String(saved)})
    on conflict (rider_id, key) do update set value = excluded.value`;
  else if (!can || asked) await sql`delete from travel.settings where rider_id = ${rider} and key = 'default_bike' and value = ${String(saved)}`;
  revalidatePath("/settings");
  revalidatePath("/trips", "layout");
  redirect("/settings");
}

export type RuleInput = { name: string; days_per_item: number | null; fixed: number; min_qty: number; max_qty: number | null; cond: ClothingRule["cond"]; cond_value: string | null };

/** Save a clothing amount (id 0: a new one). */
export async function saveRule(id: number, d: RuleInput): Promise<{ error?: string }> {
  if (!(await owns("clothing_rules", id || null))) return GONE;
  const name = d.name.trim();
  const whole = (n: number) => Math.max(0, Math.round(Number(n) || 0));
  const days = d.days_per_item == null ? null : Number(d.days_per_item);
  if (!name) return { error: "Type what the clothing item is." };
  if (days != null && !(days > 0 && days <= 365)) return { error: "Type how many days one lasts, for example 2 or 0.5." };
  if (days == null && whole(d.fixed) < 1) return { error: "Type how many you pack." };
  if (["cold", "hot", "rain"].includes(d.cond) && !Number.isFinite(parseFloat(d.cond_value ?? ""))) return { error: "Type a number for the weather." };
  if (d.cond === "activity" && !d.cond_value) return { error: "Choose the activity." };
  const [was] = id ? await sql<{ name: string }[]>`select name from travel.clothing_rules where id = ${id}` : [];
  if (was?.name.toLowerCase() !== name.toLowerCase() && (await sql`select 1 from travel.packing_items where rider_id = ${await me()} and active and lower(name) = ${name.toLowerCase()} limit 1`).length)
    return { error: `${name} is already on your packing list. Take it off there first, or you pack it twice.` };
  const vals = {
    name, days_per_item: days, per_day: days ? Math.round(10000 / days) / 10000 : 0, fixed: whole(d.fixed), min_qty: whole(d.min_qty),
    max_qty: d.max_qty == null ? null : Math.max(1, whole(d.max_qty)), cond: d.cond, cond_value: d.cond === "always" ? null : d.cond_value, active: true,
  };
  if (id) await sql`update travel.clothing_rules set ${sql(vals)} where id = ${id}`;
  else await sql`insert into travel.clothing_rules ${sql({ ...vals, sort: 100 })}`;
  revalidatePath("/", "layout");
  return {};
}

/** Switch a clothing amount off or on again; it stays in Settings. */
export async function setRuleActive(id: number, active: boolean) {
  if (!(await owns("clothing_rules", id))) return;
  await sql`update travel.clothing_rules set active = ${active} where id = ${id}`;
  revalidatePath("/", "layout");
}

export async function saveLaundryDays(form: FormData) {
  await me();
  const n = Math.round(num(form.get("laundry_days"), 7));
  if (n < 1) return;
  await sql`insert into travel.settings (key, value) values ('laundry_days', ${String(n)})
    on conflict (rider_id, key) do update set value = excluded.value`;
  revalidatePath("/settings/clothing");
  revalidatePath("/trips", "layout");
}

export async function saveAllModes(form: FormData) {
  await me();
  const on = form.get("all_modes") === "on" ? "on" : "off";
  await sql`insert into travel.settings (key, value) values ('all_modes', ${on})
    on conflict (rider_id, key) do update set value = excluded.value`;
  revalidatePath("/", "layout");
}

export async function saveMaxDayKm(form: FormData) {
  await me();
  const u = formUnits(form), n = u.typed(Math.round(num(form.get("max_day_km"), u.n(400))), await maxDayKm());
  if (n < 1) return;
  await sql`insert into travel.settings (key, value) values ('max_day_km', ${String(n)})
    on conflict (rider_id, key) do update set value = excluded.value`;
  revalidatePath("/settings", "layout");
  revalidatePath("/trips", "layout");
}

export async function saveRideHours(form: FormData) {
  await me();
  const n = Math.round(num(form.get("max_ride_hours"), RIDE_HOURS) * 2) / 2;
  if (n < 1 || n > 16) return;
  await sql`insert into travel.settings (key, value) values ('max_ride_hours', ${String(n)})
    on conflict (rider_id, key) do update set value = excluded.value`;
  revalidatePath("/settings", "layout");
  revalidatePath("/trips", "layout");
}

/** How used the rider is to gravel. Every trip follows it, except one in a group with a lower level. */
export async function saveLevel(level: Level): Promise<{ error?: string }> {
  await me();
  if (!isLevel(level)) return { error: "Choose a level." };
  await sql`insert into travel.settings (key, value) values ('gravel_level', ${level})
    on conflict (rider_id, key) do update set value = excluded.value`;
  revalidatePath("/settings", "layout");
  revalidatePath("/trips", "layout");
  revalidatePath("/");
  return {};
}

/** Kilometres or miles, °C or °F. Only what the rider sees and types. */
export async function saveUnits(c: UnitChoice): Promise<{ error?: string }> {
  await me();
  if (!["km", "mi"].includes(c?.dist) || !["C", "F"].includes(c?.temp)) return { error: "Choose your units." };
  await keepUnits(c);
  revalidatePath("/", "layout");
  return {};
}

/** The order of the trips on My Trips. */
export async function saveTripSort(by: TripSort): Promise<{ error?: string }> {
  await me();
  if (!isTripSort(by)) return { error: "Choose how to sort." };
  await sql`insert into travel.settings (key, value) values ('trip_sort', ${by})
    on conflict (rider_id, key) do update set value = excluded.value`;
  revalidatePath("/");
  return {};
}

/** Show or hide the twisty parts, or the parts with gravel, in the list of every day. Only what is shown: the limits don't change. */
async function saveShown(key: "twisty_list" | "gravel_list", on: boolean) {
  await me();
  await sql`insert into travel.settings (key, value) values (${key}, ${on === true ? "on" : "off"})
    on conflict (rider_id, key) do update set value = excluded.value`;
  revalidatePath("/trips", "layout");
}
export async function saveTwistyList(on: boolean) { await saveShown("twisty_list", on); }
export async function saveGravelList(on: boolean) { await saveShown("gravel_list", on); }

/**
 * A rider who knows the road says what it is like (Jesse, Dec 27), for a part of a day, in km from the start. It counts on their own trips
 * at once, and for others after an admin's check. "unknown" takes back what they said before.
 */
export async function tellRoad(legId: number, from: number, to: number, surface: "tar" | "gravel" | "unknown"): Promise<{ error?: string }> {
  if (!(await owns("legs", legId))) return GONE;
  const c = await fuelContext(legId);
  if ("error" in c) return { error: c.error };
  const f = c.fuel;
  if (!f?.surface) return { error: "This day changed. Go back and look at it again." };
  if (![from, to].every(Number.isInteger) || from < 0 || to > f.route_km || from >= to || !["tar", "gravel", "unknown"].includes(surface)) return { error: `Give two distances between 0 and ${(await units()).d(f.route_km)}, the smaller one first.` };
  let road: Awaited<ReturnType<typeof roadOf>>;
  try { road = await roadOf(c.points, f); } catch (e) { console.error("Road for an answer failed", e); return { error: "The map service didn't answer. Try again in a minute." }; }
  if (!road) return { error: "The map service now gives another road for this day. Look for fuel stops again first, under Change this day." };
  // An earlier answer goes when the new one covers all of it, or takes it back.
  const old = f.surface.told.filter((t) => (surface === "unknown" ? t.at[0] < to && t.at[1] > from : t.at[0] >= from - 1 && t.at[1] <= to + 1)).map((t) => t.id);
  const line = stretchOf(road.line, f.route_km, from, to), name = (p: Place) => p.name.split(",")[0];
  await sql.begin(async (tx) => {
    if (old.length) await tx`delete from travel.road_fixes where rider_id = travel.me() and id in ${tx(old)}`;
    if (surface !== "unknown") await tx`insert into travel.road_fixes (surface, line, place, km) values (${surface}, ${sql.json(line)}, ${`${name(c.points[0])} to ${name(c.points[c.points.length - 1])}`}, ${to - from})`;
  });
  const now = await surfaceOf(road.line, f.route_km, await loadFixes(), road.sea);
  if (now) await sql`update travel.legs set fuel = fuel || ${sql.json({ surface: now })} where id = ${legId} and (fuel->>'route_km')::int = ${f.route_km}`;
  revalidatePath(`/trips/${c.tripId}`, "layout");
  return {};
}

/** Save an item in Settings, on the rider's own list or on the Default list (id 0: a new one, which also goes onto planned trips). A change on the rider's own list follows on planned trips; the Default list never touches a rider who has a list. */
export async function saveListItem(list: "own" | "default", id: number, input: ItemInput): Promise<{ error?: string }> {
  if (list === "own" && !(await owns("packing_items", id || null))) return GONE;
  const d = { ...input, name: input.name.trim(), qty: Math.max(1, Math.round(Number(input.qty) || 1)) };
  if (!d.name) return { error: "Type what the item is." };
  if (!d.category?.trim()) return { error: "Choose a category." };
  if (noCondition(d)) return { error: "Choose which trips it is for." };
  if ((list !== "own" || d.toDefault) && !(await isAdmin())) return { error: "Only an admin can change the Default list." };
  const table = sql(list === "own" ? "travel.packing_items" : "travel.default_items");
  const [twin] = await sql`select 1 from ${table} where lower(name) = ${d.name.toLowerCase()} and id <> ${id} ${list === "own" ? sql`and active and rider_id = ${await me()}` : sql``}`;
  if (twin) return { error: `${d.name} is already on this list.` };
  const category = await normaliseCategory(d.category);
  const old = list === "own" && id ? await ownItem(id) : null;
  if (list === "own" && old?.name.toLowerCase() !== d.name.toLowerCase() && (await inClothing(d.name))) return { error: `${d.name} is one of your clothing amounts already. Change it in My Settings, under Clothing amounts.` };
  if (id) await sql`update ${table} set ${sql({ name: d.name, category, qty: d.qty, ...conditions(d) })} where id = ${id}`;
  else if (list !== "own") await saveOnDefault(d, category);
  else await saveOnOwn(d, category, d.toDefault ? await saveOnDefault(d, category) : null);
  if (old) {
    await followPlanned(id, old);
    // An admin's tick on an existing item: only a change of the tick does something, the Default list keeps its own version of the item.
    if (await isAdmin()) await setDefault(d, category, id, !!d.toDefault);
  }
  revalidatePath("/settings", "layout");
  return {};
}

/** Take an item off the rider's own list, or put it back. Planned trips follow (followPlanned). */
export async function setOwnActive(id: number, active: boolean) {
  if (!(await owns("packing_items", id))) return;
  await switchOwn(id, active);
  revalidatePath("/settings", "layout");
}

export async function deleteDefaultItem(id: number) {
  if (!(await isAdmin())) return;
  await sql`delete from travel.default_items where id = ${id}`;
  revalidatePath("/settings", "layout");
}

export async function saveCheckTemplate(form: FormData) {
  const id = num(form.get("id"));
  if (!(await owns("check_templates", id || null))) return;
  const text = String(form.get("text") ?? "").trim();
  if (!text) return;
  const modes = csv(form.get("modes"));
  const active = form.get("active") !== "off";
  if (id) await sql`update travel.check_templates set text=${text}, modes=${modes}, active=${active} where id=${id}`;
  else await sql`insert into travel.check_templates (text, modes, sort) values (${text}, ${modes}, 200)`;
  revalidatePath("/settings/checklist");
}

export async function deleteOption(type: string, value: string) {
  const rider = await me();
  await sql`delete from travel.options where rider_id = ${rider} and type = ${type} and value = ${value}`;
  revalidatePath("/settings", "layout");
}

// ---------- Plan the overnight stops again ----------
/**
 * Put a new plan of overnight stops in place (from /api/trips/[id]/replan, accepted by the rider).
 * Days that match an old day keep their planned route and fuel stops; new days are planned by AutoPlan.
 */
export async function applyReplan(tripId: number, plan: Pick<Replan, "stops" | "legs" | "choices" | "delta" | "destStop">, choice: Choice["key"]): Promise<{ error?: string }> {
  if (!(await owns("trips", tripId))) return GONE;
  const c = plan.choices.find((x) => x.key === choice);
  if (!c || plan.stops.length !== plan.legs.length || !plan.legs.length) return { error: "That plan is out of date. Work it out again." };
  const [trip] = await sql<{ start: string }[]>`select start_date::text as start from travel.trips where id = ${tripId}`;
  if (!trip) return { error: "This trip no longer exists." };
  const old = await sql<{ id: number; mode: string; vehicle_id: number | null; support_vehicle_id: number | null; fuel: unknown; fuel_at: string | null; over_ok_km: number | null; fuel_error: string | null }[]>`
    select id, mode, vehicle_id, support_vehicle_id, fuel, fuel_at, over_ok_km, fuel_error from travel.legs where trip_id = ${tripId} order by seq`;
  const first = old.find((l) => l.mode !== "air");
  if (!first) return { error: "This trip has no riding days." };
  // This older screen (hidden) doesn't know about fixed days.
  if ((await sql`select 1 from travel.stays where trip_id = ${tripId} and fixed limit 1`).length) return { error: "This trip has fixed days, so its stops can't be planned again this way." };
  const stops = plan.stops.map((s) => ({ ...s }));
  if (choice === "stay_longer" && plan.destStop >= 0) stops[plan.destStop].nights += -plan.delta;
  let day = c.start;
  await sql.begin(async (tx) => {
    await tx`delete from travel.stays where trip_id = ${tripId}`;
    await tx`delete from travel.legs where trip_id = ${tripId}`;
    for (let k = 0; k < plan.legs.length; k++) {
      const nl = plan.legs[k];
      const keep = nl.keepLegId != null ? old.find((l) => String(l.id) === String(nl.keepLegId)) : undefined;
      await tx`insert into travel.legs (trip_id, seq, day, mode, vehicle_id, support_vehicle_id, from_place, to_place, via, fuel, fuel_at, over_ok_km, fuel_error)
        values (${tripId}, ${k}, ${day}, ${first.mode}, ${first.vehicle_id}, ${first.support_vehicle_id}, ${tx.json(nl.from)}, ${tx.json(nl.to)}, ${tx.json(nl.via)},
          ${keep?.fuel ? tx.json(keep.fuel as never) : null}, ${keep?.fuel_at ?? null}, ${keep?.over_ok_km ?? null}, ${keep?.fuel_error ?? null})`;
      const s = stops[k];
      if (s.nights > 0) {
        await tx`insert into travel.stays (trip_id, seq, place, check_in, check_out, accommodation, added, keep)
          values (${tripId}, ${k}, ${tx.json(s.place)}, ${day}, ${addDays(day, s.nights)}, ${s.accommodation}, ${s.added}, ${s.keep})`;
        day = addDays(day, s.nights);
      }
    }
    await tx`update travel.trips set start_date = ${c.start}, end_date = ${day} where id = ${tripId}`;
  });
  revalidatePath(`/trips/${tripId}`, "layout");
  revalidatePath("/");
  return {};
}


/** Rename a trip. It always keeps a name. */
export async function renameTrip(tripId: number, name: string): Promise<{ error?: string }> {
  if (!(await owns("trips", tripId))) return GONE;
  const n = name.trim().slice(0, NAME_MAX);
  if (!n) return { error: NO_NAME };
  await sql`update travel.trips set name = ${n} where id = ${tripId}`;
  revalidatePath(`/trips/${tripId}`, "layout");
  revalidatePath("/");
  return {};
}

/** A rider agrees with an approved tip of somebody else, or disputes it with a reason (Jesse, Dec 30). One answer each, which they can change. */
export async function answerTip(id: number, agrees: boolean, reason?: DisputeReason, note?: string): Promise<{ error?: string }> {
  const t = await openedTip(Number(id));
  if (!t || t.mine) return { error: "This tip is no longer shared." };
  const why = agrees ? null : reason ?? null, more = agrees ? "" : String(note ?? "").trim().slice(0, 500);
  if (!agrees && !DISPUTE.some((d) => d.reason === why)) return { error: "Choose what is wrong." };
  try {
    await sql`insert into travel.tip_answers (tip_id, agrees, reason, note) values (${t.id}, ${!!agrees}, ${why}, ${more})
      on conflict (tip_id, rider_id) do update set agrees = excluded.agrees, reason = excluded.reason, note = excluded.note`;
  } catch (e) {
    if ((e as { code?: string }).code === "42501") return { error: "This tip is no longer shared." }; // taken away a moment ago
    throw e;
  }
  revalidatePath("/", "layout");
  return {};
}

/** The rider has seen the thank-you for these approved tips and answers about roads: it doesn't come back. */
export async function thanked(tips: number[], roads: number[]) {
  const rider = await me(), ids = (l: unknown) => (Array.isArray(l) ? l.map(Number).filter(Number.isSafeInteger).slice(0, 1000) : []);
  const t = ids(tips), r = ids(roads);
  if (t.length) await sql`update travel.tips set thanked_at = now() where rider_id = ${rider} and status = 'approved' and id in ${sql(t)}`;
  if (r.length) await sql`update travel.road_fixes set thanked_at = now() where rider_id = ${rider} and status = 'approved' and id in ${sql(r)}`;
  revalidatePath("/", "layout");
}
