/*
 * Stops and nights (Jesse, Dec 30): on a trip that exists already, each stop is switched between ride through, visit and sleep there. Clicks through it on
 * a small phone and checks the days that are saved: a loop, a long trip, a trip of one day, fixed days, an old screen. Built app, throwaway database:  npm run test:stops
 * SHOTS=folder: also saves pictures, on a common phone.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import postgres from "postgres";
import { seed } from "./seed.mjs";

const SHOTS = process.env.SHOTS, NAME = "stops", PORT = 3241, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`;
const TOKEN = createHash("sha256").update("stops").digest("base64url");
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (2, 'Test', false, 'done', now())`;
await sql`insert into travel.agreements (rider_id, version, wording) values (2, 999, 'For the test')`;
await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(TOKEN).digest("hex")}, 2, '2027-01-01')`;
await seed(sql, 2, 2000, "T"); await sql`delete from travel.trips where rider_id = 2`; await sql`delete from travel.tips where rider_id = 2`; await sql`update travel.vehicles set name = 'BMW R1200 GS' where id = 2001`;

const add = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10), J = (x) => sql.json(x);
const AT = { George: [-33.96, 22.46], Knysna: [-34.035, 23.05], "De Vlugt": [-33.8, 23.17], Uniondale: [-33.657, 23.125] };
const P = (n, more = {}) => ({ name: n, lat: AT[n]?.[0] ?? -30 - (n.charCodeAt(5) % 9), lon: AT[n]?.[1] ?? 22 + n.length + (n.charCodeAt(5) % 5), ...more });
/** `days`: [day number, from, to, places on the way, km]. A night is wherever the next ride starts later; `fixed`: that town's days are fixed. */
async function trip(id, name, direction, from, days, { fixed, towns } = {}) {
  const last = days[days.length - 1][0];
  await sql`insert into travel.trips (id, name, kind, direction, mode, start_date, end_date, status, new_list, towns_km, created_at, rider_id) values (${id}, ${name}, 'Leisure', ${direction}, 'motorcycle', ${from}, ${add(from, last - 1)}, 'planning', true, ${towns ?? null}, now(), 2)`;
  for (const [i, [n, a, b, via, km]] of days.entries()) {
    const pts = [P(a), ...via, P(b)], day = add(from, n - 1), next = days[i + 1];
    await sql`insert into travel.legs (id, trip_id, seq, day, mode, vehicle_id, from_place, to_place, via, fuel, fuel_at, rider_id) values (${id * 100 + i}, ${id}, ${i}, ${day}, 'motorcycle', 2001, ${J(P(a))}, ${J(P(b))}, ${J(via)},
      ${J({ route_km: km, ride_min: km, line: pts.map((p) => [p.lat, p.lon]), stops: [], max_km: 300, refuel_km: 250, final_gap_km: 100, dest_fuel: true, start_used: 0, warnings: [], closer_km: 0, side: [], twisty_km: 0, twisty_at: [], twisty_v: 99, vehicle: "BMW", surface: { v: 1, sig: "", gravel: [], unknown: [], told: [] } })}, now(), 2)`;
    if (next && next[0] > n) await sql`insert into travel.stays (id, trip_id, seq, place, check_in, check_out, accommodation, fixed, rider_id) values (${id * 100 + i}, ${id}, ${i}, ${J(P(b))}, ${day}, ${add(from, next[0] - 1)}, 'Hotel', ${b === fixed}, 2)`;
  }
}
const loop = (id, opt) => trip(id, "Garden Route loop", "circular", "2027-01-02", [[1, "George", "Uniondale", [P("Knysna"), P("De Vlugt", { back: true })], 163], [2, "Uniondale", "George", [], 97]], opt);
await loop(11); await loop(12, { fixed: "Uniondale" }); await loop(13); await loop(14);
const names = ["Town A", "Town B", "Town C", "Town D", "Town E", "Town F", "Town G", "Town H"];
await trip(15, "Long way", "return", "2027-01-02", ["Start", ...names, "Start"].slice(1).map((b, i, all) => [i + 1 + (i > 3 ? 2 : 0), i ? all[i - 1] : "Start", b, i === 1 ? [P("Town X")] : [], 300]), { towns: 400 }); // three nights in Town D
await trip(16, "Day out", "sameday", "2027-01-05", [[1, "George", "Uniondale", [], 97], [1, "Uniondale", "George", [], 97]]);
await trip(17, "Under way", "circular", "2026-12-31", [[1, "George", "Knysna", [P("De Vlugt")], 60], [2, "Knysna", "Uniondale", [], 90], [3, "Uniondale", "George", [], 97]]);
await trip(18, "No dates", "circular", "2100-01-01", [[1, "George", "Uniondale", [], 97], [2, "Uniondale", "George", [], 97]]);

const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, CLOCK: "2027-01-01T10:00:00+02:00", NODE_OPTIONS: `--import ${process.cwd()}/test/clock.mjs`, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const { chromium } = createRequire("/")("playwright"), browser = await chromium.launch(), failed = [];
/** The trip as saved: "day from>to (via)" and "town in/out", days counted from the start. */
async function saved(id) {
  const [t] = await sql`select start_date::text s, end_date - start_date + 1 as n, direction, towns_km from travel.trips where id = ${id}`;
  const v = (p) => p.name + (p.visit ? `=${p.visit}` : "");
  return { days: t.n, direction: t.direction, towns: t.towns_km,
    legs: (await sql`select day - ${t.s}::date + 1 as d, from_place f, to_place t, via, fuel is not null as planned, vehicle_id v from travel.legs where trip_id = ${id} order by seq`).map((l) => { assert.equal(String(l.v), "2001"); return `${l.d} ${v(l.f)}>${l.t.name}${l.via.length ? ` (${l.via.map(v).join(", ")})` : ""}${l.planned ? "" : " new"}`; }),
    stays: (await sql`select place p, check_in - ${t.s}::date + 1 as i, check_out - ${t.s}::date + 1 as o from travel.stays where trip_id = ${id} order by seq`).map((s) => `${s.p.name} ${s.i}-${s.o}`) };
}
async function on(id, body, [width, height] = SHOTS ? [390, 844] : [360, 640]) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addCookies([{ name: "travel_rider", value: TOKEN, domain: "localhost", path: "/" }]); await ctx.addInitScript(() => sessionStorage.setItem("opened", "1")); ctx.setDefaultTimeout(10000);
  const p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/api/legs/*/fuel*", (r) => r.abort()); await p.route("**/api/trips/*/plan*", (r) => r.abort());
  const town = (n) => p.getByRole("group", { name: `What will you do in ${n}?` });
  const s = { p, town, set: async (n, k) => { const line = p.getByRole("button", { name: new RegExp(`^${n}`) }); await town(n).or(line).first().waitFor(); if (await line.count()) await line.click(); await town(n).getByRole("button", { name: k, exact: true }).click(); },
    open: (n) => p.getByRole("button", { name: new RegExp(`^${n}`) }).click(),
    says: (t) => p.getByText(t).first().waitFor(), save: async () => { await p.getByRole("button", { name: "Save", exact: true }).click(); await p.waitForURL((u) => u.pathname === `/trips/${id}`); },
    shot: async (n) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } },
    /** Without scrolling: every stop is in view above the box, and the box with Save above the bar and its round button. */
    fits: async (what) => {
      const over = await p.evaluate(() => {
        const box = document.querySelector("main .sticky"), list = document.querySelector("main > div").getBoundingClientRect(), bar = innerHeight - 68, low = box?.lastElementChild.getBoundingClientRect().bottom;
        return Math.max(scrollY, list.bottom - (box ? box.getBoundingClientRect().top : bar), box ? low - (bar - 14) : 0);
      });
      assert(over <= 0, `${what}: ${over} px too long`);
    } };
  try { await p.goto(`${URL0}/trips/${id}/details/stops`); await body(s); assert.deepEqual(errors, []); }
  catch (e) { failed.push(`Trip ${id}: ${e.message}`); await p.screenshot({ path: `/tmp/stops-fail-${id}.png` }); }
  await ctx.close();
}
await Promise.all([
  // A loop like the one a rider reported: from the trip's page, its only night becomes a ride-through.
  on(11, async (s) => {
    await s.p.goto(`${URL0}/trips/11`); await s.shot("route"); await s.p.getByRole("link", { name: "Edit this trip" }).click(); await s.p.waitForURL(/details$/); await s.shot("settings");
    await s.p.getByRole("link", { name: /^Stops and nights 3 stops, 1 night/ }).click(); await s.p.getByText("Uniondale", { exact: true }).waitFor(); await s.fits("three stops");
    assert.equal(await s.p.getByRole("button", { name: "Save", exact: true }).count(), 0, "nothing to save yet");
    await s.set("Uniondale", "Ride through"); await s.says("One night less"); await s.says("The trip takes 1 day instead of 2, about 260 km. You are home on Sat, 2 January."); await s.says("Currently 1 night there"); await s.shot("stops"); await s.fits("three stops, one switched");
    await s.save(); await s.says("Your stops are changed. The trip now takes 1 day instead of 2"); await s.says("George - Uniondale - George"); await s.shot("after");
    assert.deepEqual(await saved(11), { days: 1, direction: "circular", towns: null, legs: ["1 George>George (Knysna, De Vlugt, Uniondale) new"], stays: [] });
    // And back again.
    await s.p.goto(`${URL0}/trips/11/details/stops`); await s.set("Uniondale", "Sleep there"); await s.says("One night more"); await s.says("The trip takes 2 days instead of 1."); await s.save();
    assert.deepEqual((await saved(11)).legs, ["1 George>Uniondale (Knysna, De Vlugt) new", "2 Uniondale>George new"]); assert.deepEqual((await saved(11)).stays, ["Uniondale 1-2"]);
  }),
  // A town on fixed days only goes when the rider says so twice.
  on(12, async (s) => {
    await s.set("Uniondale", "Ride through"); await s.p.getByRole("button", { name: "Save", exact: true }).click(); await s.says("Uniondale is fixed on 2 to 3 January. This would change that."); assert.equal((await saved(12)).days, 2);
    await s.p.getByRole("button", { name: "Do it anyway" }).click(); await s.p.waitForURL((u) => u.pathname === "/trips/12"); assert.equal((await saved(12)).days, 1);
  }),
  // Only a visit: the road, its fuel stops and the dates stay. Then two nights instead of a visit and a ride-through.
  on(13, async (s) => {
    await s.set("Knysna", "Visit"); await s.set("Knysna", "Half a day"); await s.says("Your dates stay the same."); await s.fits("a visit"); await s.save();
    assert.deepEqual(await saved(13), { days: 2, direction: "circular", towns: null, legs: ["1 George>Uniondale (Knysna=half, De Vlugt)", "2 Uniondale>George"], stays: ["Uniondale 1-2"] });
    await s.p.goto(`${URL0}/trips/13/details/stops`); await s.set("Knysna", "Sleep there"); await s.set("De Vlugt", "Sleep there"); await s.set("Uniondale", "Visit"); await s.says("One night more"); await s.save();
    assert.deepEqual(await saved(13), { days: 3, direction: "circular", towns: null, legs: ["1 George>Knysna new", "2 Knysna>De Vlugt new", "3 De Vlugt>George (Uniondale=2h) new"], stays: ["Knysna 1-2", "De Vlugt 2-3"] });
  }),
  // The trip was changed on another phone meanwhile.
  on(14, async (s) => {
    await s.set("Uniondale", "Ride through"); await sql`update travel.stays set accommodation = 'Camping' where trip_id = 14`; await s.p.getByRole("button", { name: "Save", exact: true }).click(); await s.says(/changed in the meantime, so nothing was saved/); assert.equal((await saved(14)).days, 2);
    // The page then shows the trip as it is, and still says why.
    await s.p.getByRole("button", { name: "Save", exact: true }).waitFor({ state: "detached" }); await s.p.waitForTimeout(1500); await s.says(/changed in the meantime, so nothing was saved/); await s.fits("changed in the meantime");
    await s.set("Uniondale", "Ride through"); await s.p.getByText(/changed in the meantime/).waitFor({ state: "detached" }); await s.save(); assert.equal((await saved(14)).days, 1);
  }),
  // Many stops: one line each. Three nights go at one, one at the next, and a new one comes before them.
  on(15, async (s) => {
    await s.shot("many"); await s.open("Town X"); await s.set("Town X", "Sleep there"); await s.open("Town D"); await s.says("Day 6, 3 nights".replace("6", "4")); await s.shot("many-open"); await s.set("Town D", "Ride through"); await s.says("2 nights less"); await s.says("Town C to Town E becomes one ride of about 600 km.");
    await s.open("Town G"); await s.set("Town G", "Visit"); await s.says("3 nights less"); await s.shot("many-switched");
    const box = await s.p.getByRole("button", { name: "Save", exact: true }).boundingBox(), h = s.p.viewportSize().height; assert(box.y + box.height <= h - 68 - 14, "Save is not in view"); await s.save();
    const t = await saved(15); assert.deepEqual([t.days, t.direction, t.towns], [8, "return", 400]);
    assert.deepEqual(t.legs, ["1 Start>Town A", "2 Town A>Town X new", "3 Town X>Town B new", "4 Town B>Town C", "5 Town C>Town E (Town D) new", "6 Town E>Town F", "7 Town F>Town H (Town G=2h) new", "8 Town H>Start"]);
    assert.deepEqual(t.stays, ["Town A 1-2", "Town X 2-3", "Town B 3-4", "Town C 4-5", "Town E 5-6", "Town F 6-7", "Town H 7-8"]);
  }),
  on(16, async (s) => {
    await s.set("Uniondale", "Sleep there"); await s.save(); assert.deepEqual(await saved(16), { days: 2, direction: "return", towns: null, legs: ["1 George>Uniondale", "2 Uniondale>George"], stays: ["Uniondale 1-2"] });
  }),
  // Yesterday's ride can't change any more; today's can.
  on(17, async (s) => {
    await s.town("Uniondale").waitFor(); assert.equal(await s.p.getByRole("group").count(), 1); await s.set("Uniondale", "Ride through"); await s.save();
    assert.deepEqual((await saved(17)).legs, ["1 George>Knysna (De Vlugt)", "2 Knysna>George (Uniondale) new"]);
  }),
  on(18, async (s) => { await s.set("Uniondale", "Ride through"); await s.says("The trip takes 1 day instead of 2, about 194 km. The app tells you if a day gets too long."); await s.save(); assert.equal((await saved(18)).days, 1); }),
]);
await browser.close(); await sql.end();
if (failed.length) { console.error(failed.join("\n\n")); process.exit(1); }
console.log("Stops and nights: all good."); process.exit(0);
