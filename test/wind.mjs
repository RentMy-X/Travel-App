/*
 * Warnings about strong wind from the front (Jesse, Dec 22) and from the side (Jesse, Jan 1). Made-up forecasts first, then the screens of the
 * built app (npm run build) with a throwaway database and a phone-sized browser:  npm run test:wind
 * SHOTS=folder: pictures of the screens.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { seed } from "./seed.mjs";

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith("@/") || (spec.startsWith(".") && ctx.parentURL?.includes("/src/"))) {
      const url = spec.startsWith("@/") ? new URL(`../src/${spec.slice(2)}`, import.meta.url) : new URL(spec, ctx.parentURL);
      for (const end of ["", ".ts", ".tsx"]) { const u = url.href + end; if (/\.\w+$/.test(u) && existsSync(fileURLToPath(u))) return { url: u, shortCircuit: true }; }
    }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    return url.endsWith(".json") && url.includes("/src/") ? { format: "module", source: `export default ${readFileSync(fileURLToPath(url), "utf8")}`, shortCircuit: true } : next(url, ctx);
  },
});
const { checkWind, samplePoints, windFresh, windTag, windText } = await import("../src/lib/wind.ts");
const { unitsFor, METRIC } = await import("../src/lib/units.ts");
const u = unitsFor(METRIC), DAY = new Date(Date.now() + 2 * 3600000 + 86400000).toISOString().slice(0, 10);

// ---------- The check ----------
// Straight north from A past B to C, about 320 km, in the Karoo.
const line = Array.from({ length: 33 }, (_, i) => [-33 + i * 0.09, 22]);
const leg = (more = {}) => ({ day: DAY, mode: "motorcycle", from_place: { name: "A" }, to_place: { name: "C" }, fuel: { route_km: 320, line, stops: [{ km: 160, name: "B" }] }, ...more });
const sky = (at) => { globalThis.fetch = async (url) => { const lat = +new URL(url).searchParams.get("lat"); return Response.json({ properties: { timeseries: Array.from({ length: 24 }, (_, h) => {
  const time = `${DAY}T${String(h).padStart(2, "0")}:00:00Z`, [from, kmh, gust] = at(lat, h);
  return { time, data: { instant: { details: { wind_from_direction: from, wind_speed: kmh / 3.6, ...(gust ? { wind_speed_of_gust: gust / 3.6 } : {}) } } } };
}) } }); }; };
const real = globalThis.fetch, told = async (at, l = leg()) => { sky(at); const r = await checkWind(l); return [r.warnings.map((w) => windText(w, u)), r.warnings.length ? windTag(r.warnings) : "", r]; };
const PUSH = "It can push your bike sideways, so slow down and take extra care when you pass trucks.", FUEL = "You may use more fuel and take longer.";

// From the left and the right, on either side of straight across.
for (const from of [270, 90, 50, 130, 310, 230]) assert.deepEqual((await told(() => [from, 40])).slice(0, 2), [[`Strong side wind expected between A and C, about 40 km/h. ${PUSH}`], "Strong side wind"], `${from}`);
// From behind, or under 30 km/h: nothing.
for (const [from, kmh] of [[180, 60], [140, 60], [220, 60], [270, 29], [0, 29]]) assert.deepEqual((await told(() => [from, kmh]))[0], [], `${from} ${kmh}`);
// Headwind stays as it was.
assert.deepEqual((await told(() => [0, 40])).slice(0, 2), [[`Strong headwind expected between A and C, about 40 km/h. ${FUEL}`], "Strong headwind"]);
assert.deepEqual((await told(() => [35, 40]))[0], [`Strong wind from the front at an angle expected between A and C, about 40 km/h. ${FUEL}`]);
// Turning on the way is one warning. Two places with calm between them are two.
assert.deepEqual((await told((lat) => [lat < -31.5 ? 0 : 270, 40])).slice(0, 2), [[`Strong wind from the front and the side expected between A and C, about 40 km/h. ${PUSH} ${FUEL}`], "Strong headwind and side wind"]);
assert.deepEqual((await told((lat) => [lat < -32.3 ? 0 : 270, lat < -32.3 || lat > -31 ? 40 : 10])).slice(0, 2), [[`Strong headwind expected between A and B, about 40 km/h. ${FUEL}`, `Strong side wind expected between B and C, about 40 km/h. ${PUSH}`], "Strong headwind and side wind"]);
// Gusts, and miles.
assert.deepEqual((await told(() => [90, 40, 65]))[0], [`Strong side wind expected between A and C, about 40 km/h, gusts up to 65 km/h. ${PUSH}`]);
// In a car only headwind counts.
assert.deepEqual((await told(() => [90, 50], leg({ mode: "car" })))[0], []); assert.equal((await told(() => [0, 50], leg({ mode: "car" })))[0].length, 1);
assert.equal((await told(() => [90, 50], leg({ mode: "moto_support" })))[0].length, 1);
// A check from before side wind is done again.
const [, , now] = await told(() => [90, 40]); assert(windFresh(now, leg())); assert(!windFresh({ ...now, v: undefined }, leg()));
// The riding day is by the clock there: 08:00 in South Africa is 06:00 UTC, in Denver about 15:00 UTC.
assert.equal(samplePoints(line, DAY)[0].at.slice(11, 13), "06"); assert.equal(samplePoints(line.map(([a]) => [-a, -105]), DAY)[0].at.slice(11, 13), "15");
globalThis.fetch = real;

// ---------- The screens ----------
const SHOTS = process.env.SHOTS, PORT = 3247, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, TOKEN = createHash("sha256").update("wind").digest("base64url");
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", "wind");
const sql = postgres(`postgres://postgres@${PG}/wind`, { onnotice() {} });
await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (2, 'Test', false, 'done', now())`;
await sql`insert into travel.agreements (rider_id, version, wording) values (2, 999, 'For the test')`;
await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(TOKEN).digest("hex")}, 2, (now() + interval '2 hours')::date)`;
await seed(sql, 2, 2000, "T");
await sql`delete from travel.trips where id = 2003`; await sql`delete from travel.tips where rider_id = 2`;
await sql`update travel.trips set start_date = ${DAY}, end_date = ${DAY}::date + 2, name = 'Karoo weekend' where id = 2001`;
await sql`update travel.stays set check_in = ${DAY}::date + seq, check_out = ${DAY}::date + seq + 1 where trip_id = 2001`;
const names = [["Beaufort West", "Britstown"], ["Britstown", "Colesberg"], ["Colesberg", "Beaufort West"]], warn = [[{ from: "Beaufort West", to: "Victoria West", kmh: 42, gust_kmh: null, angled: false, side: "only" }], [{ from: "Britstown", to: "Colesberg", kmh: 35, gust_kmh: null, angled: false, side: "also" }], []];
for (const i of [0, 1, 2]) {
  const day = new Date(Date.parse(DAY) + i * 86400000).toISOString().slice(0, 10), id = 2001 + i, [{ km }] = await sql`select (fuel->>'route_km')::float as km from travel.legs where id = ${id}`;
  await sql`update travel.legs set day = ${day}, from_place = from_place || ${sql.json({ name: names[i][0] })}, to_place = to_place || ${sql.json({ name: names[i][1] })}, wind = ${sql.json({ v: 2, day, route_km: km, warnings: warn[i], checked_at: new Date().toISOString() })} where id = ${id}`;
}
const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/wind`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }
const browser = await createRequire("/")("playwright").chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: SHOTS ? 2 : 1 }); ctx.setDefaultTimeout(10000);
  await ctx.addCookies([{ name: "travel_rider", value: TOKEN, domain: "localhost", path: "/" }]); await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
  const p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));
  const shot = async (n) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(1500); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
  await p.goto(`${URL0}/trips/2001`);
  await p.getByText("Strong side wind", { exact: true }).waitFor(); await p.getByText("Strong headwind and side wind", { exact: true }).waitFor();
  assert.equal(await p.getByText(/^Strong /).count(), 2, "a calm day has a warning");
  await p.getByText("Strong side wind", { exact: true }).scrollIntoViewIfNeeded(); await shot("1-trip");
  await p.goto(`${URL0}/trips/2001/day/2001`);
  const w = p.getByText(`Strong side wind expected between Beaufort West and Victoria West, about 42 km/h. ${PUSH}`); await w.waitFor(); await w.evaluate((e) => e.scrollIntoView({ block: "center" })); await shot("2-day");
  assert.deepEqual(errors, []);
  console.log("The wind warnings are fine");
} finally { await browser.close(); await sql.end(); }
process.exit(0);
