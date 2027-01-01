/*
 * Time for breaks on one day (Jesse, Jan 1): the daylight by place and date, the words, and the screen on a small phone, against the built app
 * (npm run build) and a throwaway database:  npm run test:breaks.  SHOTS=folder: also saves pictures, on a common phone.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import postgres from "postgres";
import { seed } from "./seed.mjs";

registerHooks({ resolve: (s, c, next) => next(/^\.\/\w+$/.test(s) && c.parentURL?.includes("/src/lib/") ? `${s}.ts` : s, c) });
const { daylightHours } = await import("../src/lib/daylight.ts"), { dayFits } = await import("../src/lib/breaks.ts");

// ---------- The daylight, within 5 minutes of published times ----------
const near = (a, b) => assert(Math.abs(a - b) < 0.09, `${a} is not ${b}`), light = (d, a, b = a) => daylightHours(d, a, b);
near(light("2027-06-21", { lat: 51.5074, lon: -0.1278 }), 16.64); near(light("2027-12-21", { lat: 51.5074, lon: -0.1278 }), 7.83); // London's longest and shortest day
near(light("2027-06-21", { lat: -33.925, lon: 18.424 }), 9.89); near(light("2027-12-21", { lat: -33.925, lon: 18.424 }), 14.42); // Cape Town
near(light("2027-03-20", { lat: 0, lon: 0 }), 12.11);
assert.equal(light("2027-06-21", { lat: 69.65, lon: 18.96 }), 24); assert.equal(light("2027-12-21", { lat: 69.65, lon: 18.96 }), 0); // Tromsø
assert(light("2027-03-20", { lat: 0, lon: 30 }, { lat: 0, lon: 15 }) > 13); // riding west, the sun goes down an hour later
near(light("2027-06-21", { lat: -36.85, lon: 174.76 }), 9.63); // Auckland: sunrise is on the day before in UTC

// ---------- The words ----------
const d = { ride: 5.4, other: 0, plus: "fuel stops", light: 7.08, date: "4 December" };
assert.deepEqual(dayFits(d, 120), { late: true, title: "Longer than the daylight", text: "About 5½ hours of riding and 2 hours of breaks make 7½ hours, plus fuel stops. On 4 December it is light for about 7 hours here." });
assert.deepEqual(dayFits(d, 0), { late: false, title: "Enough daylight", text: "About 5½ hours of riding, plus fuel stops. On 4 December it is light for about 7 hours here." });
assert.deepEqual([dayFits({ ...d, ride: 6 }, 60).title, dayFits({ ...d, ride: 6 }, 60).late, dayFits({ ...d, light: 24 }, 120).late, dayFits({ ...d, light: 0 }, 0).late, dayFits({ ...d, ride: null }, 60).title, dayFits({ ...d, light: null }, 30).title], ["As long as the daylight", true, false, true, "This day is not planned yet", "No dates yet"]);
assert.match(dayFits({ ...d, other: 60 }, 30).text, /1½ hours of breaks make 7 hours/); assert.match(dayFits(d, 30).text, /30 minutes of breaks make 6 hours/);

// ---------- The screen ----------
const SHOTS = process.env.SHOTS, NAME = "breaks", PORT = 3257, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, TOKEN = createHash("sha256").update("breaks").digest("base64url");
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" }); run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} }), J = (x) => sql.json(x);
await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (2, 'Test', false, 'done', now())`;
await sql`insert into travel.agreements (rider_id, version, wording) values (2, 999, 'For the test')`;
await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(TOKEN).digest("hex")}, 2, '2027-01-01')`;
await seed(sql, 2, 2000, "T"); await sql`delete from travel.trips where rider_id = 2`; await sql`delete from travel.tips where rider_id = 2`;
const AT = { George: [-33.96, 22.46], Uniondale: [-33.657, 23.125], Inverness: [57.478, -4.225], Edinburgh: [55.953, -3.188] }, P = (n) => ({ name: n, lat: AT[n][0], lon: AT[n][1] });
/** `days`: [date, from, to, riding minutes, not planned]. */
async function trip(id, direction, days) {
  await sql`insert into travel.trips (id, name, kind, direction, mode, start_date, end_date, status, new_list, created_at, rider_id) values (${id}, ${`Trip ${id}`}, 'Leisure', ${direction}, 'motorcycle', ${days[0][0]}, ${days.at(-1)[0]}, 'planning', true, now(), 2)`;
  for (const [i, [day, a, b, min, bare]] of days.entries()) {
    const fuel = { route_km: 163, ride_min: min, line: [AT[a], AT[b]], stops: [], max_km: 300, refuel_km: 250, final_gap_km: 100, dest_fuel: true, start_used: 0, warnings: [], closer_km: 0, side: [], twisty_km: 0, twisty_at: [], twisty_v: 99, vehicle: "BMW", surface: { v: 1, sig: "", gravel: [], unknown: [], told: [] } };
    await sql`insert into travel.legs (id, trip_id, seq, day, mode, vehicle_id, from_place, to_place, via, fuel, fuel_at, rider_id) values (${id * 100 + i}, ${id}, ${i}, ${day}, 'motorcycle', 2001, ${J(P(a))}, ${J(P(b))}, '[]', ${bare ? null : J(fuel)}, ${bare ? null : new Date()}, 2)`;
    if (days[i + 1] && days[i + 1][0] > day) await sql`insert into travel.stays (id, trip_id, seq, place, check_in, check_out, rider_id) values (${id * 100 + i}, ${id}, ${i}, ${J(P(b))}, ${day}, ${days[i + 1][0]}, 2)`;
  }
}
await trip(11, "return", [["2027-01-16", "George", "Uniondale", 270], ["2027-01-17", "Uniondale", "George", 120]]);
await trip(12, "oneway", [["2027-12-04", "Inverness", "Edinburgh", 330]]);
await trip(13, "sameday", [["2027-06-19", "George", "Uniondale", 270], ["2027-06-19", "Uniondale", "George", 270]]);
await trip(14, "oneway", [["2100-01-01", "George", "Uniondale", 270]]);
await trip(15, "oneway", [["2027-01-20", "George", "Uniondale", 0, true]]);
await trip(16, "oneway", [["2026-12-20", "George", "Uniondale", 270]]);

const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, CLOCK: "2027-01-01T10:00:00+02:00", NODE_OPTIONS: `--import ${process.cwd()}/test/clock.mjs`, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: "ignore", detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }
const { chromium } = createRequire("/")("playwright"), browser = await chromium.launch(), failed = [];
const saved = async (leg) => (await sql`select break_min from travel.legs where id = ${leg}`)[0].break_min;
async function on(leg, body) {
  const [width, height] = SHOTS ? [390, 844] : [360, 640], id = Math.floor(leg / 100), day = `${URL0}/trips/${id}/day/${leg}`;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addCookies([{ name: "travel_rider", value: TOKEN, domain: "localhost", path: "/" }]); await ctx.addInitScript(() => sessionStorage.setItem("opened", "1")); ctx.setDefaultTimeout(10000);
  const p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/api/legs/*/fuel*", (r) => r.abort()); await p.route("**/api/trips/*/plan*", (r) => r.abort());
  const s = { p, day, says: (t) => p.getByText(t).first().waitFor(), pick: (n) => p.getByRole("button", { name: n, exact: true }).click(), open: () => p.goto(`${day}/change?do=breaks`),
    save: async () => { await p.getByRole("button", { name: "Save", exact: true }).click(); await p.waitForURL((u) => u.href === day); },
    shot: async (n) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(600); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } },
    fits: async (what) => { const b = await p.getByRole("button", { name: "Save", exact: true }).boundingBox(), over = b.y + b.height - (height - 68 - 14); assert(over <= 0 && (await p.evaluate(() => scrollY)) === 0, `${what}: Save is ${over} px too low`); } };
  try { await body(s); assert.deepEqual(errors, []); } catch (e) { failed.push(`Day ${leg}: ${e.message}`); await p.screenshot({ path: `/tmp/breaks-fail-${leg}.png` }); }
  await ctx.close();
}
await Promise.all([
  on(1100, async (s) => {
    await s.p.goto(s.day); await s.p.getByRole("link", { name: "Change this day" }).click(); await s.says("See if the day still fits the daylight"); await s.shot("menu"); await s.p.getByRole("link", { name: /^Time for breaks/ }).click();
    await s.says("Enough daylight"); await s.says("About 4½ hours of riding, plus fuel stops. On 16 January it is light for about 14 hours here."); await s.pick("2 hours"); await s.says("About 4½ hours of riding and 2 hours of breaks make 6½ hours, plus fuel stops."); await s.fits("enough"); await s.shot("enough"); await s.save();
    await s.says("You planned 2 hours of breaks. About 4½ hours"); assert.equal(await saved(1100), 120);
    const [l] = await sql`select fuel is not null as planned, over_ok_km from travel.legs where id = 1100`, [t] = await sql`select end_date::text e, (select count(*)::int from travel.legs where trip_id = 11) n from travel.trips where id = 11`; assert.deepEqual([l.planned, l.over_ok_km, t.e, t.n], [true, null, "2027-01-17", 2]);
    if (SHOTS) { await s.p.getByText("You planned 2 hours").scrollIntoViewIfNeeded(); await s.shot("day"); }
    // Currently, and off again. Without a connection nothing is lost.
    await s.p.goto(`${s.day}/change`); await s.says("Currently 2 hours"); await s.open(); await s.pick("No breaks planned"); await s.p.route("**/change?do=breaks", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
    await s.p.getByRole("button", { name: "Save", exact: true }).click(); await s.says("Not saved. Check your connection and try again."); await s.p.unroute("**/change?do=breaks"); await s.save(); assert.equal(await saved(1100), null); assert.equal(await s.p.getByText(/of breaks/).count(), 0);
  }),
  on(1200, async (s) => { await s.open(); await s.pick("2 hours"); await s.says("Longer than the daylight"); await s.says(/it is light for about 7 hours here\. You can still save it, and no day is added\./); await s.fits("too long"); await s.shot("too-long"); await s.save(); await s.says(/^You planned 2 hours of breaks\. Longer than the daylight: about 5½ hours/); assert.equal(await saved(1200), 120); }),
  // There and back on one day: both rides count, and the breaks on both.
  on(1300, async (s) => { await sql`update travel.legs set break_min = 60 where id = 1301`; await s.open(); await s.pick("30 minutes"); await s.says("About 9 hours of riding and 1½ hours of breaks make 10½ hours"); await s.says("Longer than the daylight"); await s.fits("two rides"); }),
  on(1400, async (s) => { await s.open(); await s.pick("1 hour"); await s.says("No dates yet"); await s.fits("no dates"); await s.save(); await s.says("You planned 1 hour of breaks."); }),
  on(1500, async (s) => { await s.open(); await s.says("This day is not planned yet"); await s.pick("1 hour"); await s.save(); assert.equal(await saved(1500), 60); }),
  on(1600, async (s) => { await s.p.goto(`${s.day}/change`); await s.says("Make it a rest day"); assert.equal(await s.p.getByText("Time for breaks").count(), 0); }), // ridden already
]);
await browser.close(); await sql.end(); assert.deepEqual(failed, []); console.log("Time for breaks: all fine"); process.exit(0);
