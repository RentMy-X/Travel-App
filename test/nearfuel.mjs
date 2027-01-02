/*
 * No fuel where a day ends (Jesse, Jan 2 2027: a rider in Jacobsbaai was sent to Ysterfontein, with fuel 11 km away in Vredenburg). First the planning, with
 * made-up answers of the map services; then the screens of the built app (npm run build), with a throwaway database:  npm run test:nearfuel
 * SHOTS=folder: pictures of the screens, with real maps and OSRM's roads.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { seed } from "./seed.mjs";
import { FUEL, maps, WEST } from "./nearfuel-maps.mjs";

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
const { planFuel } = await import("../src/lib/fuel.ts");
const { filledAt, fuelPlace, tankAfter } = await import("../src/lib/nearFuel.ts");
const { needsPlan } = await import("../src/lib/tips.ts");
const P = (name, [lat, lon]) => ({ name, lat, lon });
const CT = P("Cape Town, Western Cape", WEST[0]), JB = P("Jacobsbaai, Western Cape", WEST[7]), LB = P("Lambert's Bay, Western Cape", [-32.092, 18.305]);
const bike = { name: "T-Bike", kind: "motorcycle", refuel_km: 200, max_km: 250 };

// ---------- The planning ----------
const plan = (v = {}, opts = {}) => planFuel([CT, JB], { ...bike, ...v }, opts);
let p = await plan();
assert.deepEqual([p.dest_fuel, p.stops.length, p.dest_near.name, p.dest_near.km, p.dest_near.fill], [false, 0, "Vredenburg", 11, true], "Vredenburg, and no stop in Ysterfontein");
assert.equal(p.dest_note, "No fuel found in Jacobsbaai. The closest is in Vredenburg, 11 km away: fill up there when you arrive, or before you ride on.");
assert.deepEqual([tankAfter(p), filledAt(p)], [11, "Vredenburg"]);
// The tank has to last to Vredenburg, not only to Jacobsbaai: one stop more on the way.
const day = p.route_km;
p = await plan({ refuel_km: day, max_km: day + 5 });
assert.deepEqual([p.stops.map((s) => [s.name, !!s.for_next_day]), p.dest_near.fill, tankAfter(p)], [[["Ysterfontein", false]], true, 11]);
// That station is out after a tip, or skipped: the next closest. All of them out: as before, back to the last one on the way.
const out = (list) => list.map(([, lat, lon]) => ({ lat, lon, m: 300 }));
p = await plan({}, { blocked: out([FUEL[2]]) });
assert.deepEqual([p.dest_near.name, p.dest_near.lat !== FUEL[2][1], p.dest_near.km > 11], ["Vredenburg", true, true]);
p = await plan({}, { skipped: out([FUEL[2]]) });
assert.notEqual(p.dest_near.lat, FUEL[2][1]);
p = await plan({}, { blocked: out(FUEL.slice(1)) });
assert.deepEqual([p.dest_near, p.stops.map((s) => [s.name, !!s.for_next_day]), filledAt(p)], [null, [["Ysterfontein", true]], null]);
assert.equal(tankAfter(p), p.final_gap_km);
// Only across the water: that doesn't count.
maps.ferry = true; p = await plan(); maps.ferry = false;
assert.deepEqual([p.dest_near, p.stops.length], [null, 1]);
// No answer from the map service about fuel is never "no fuel"; the day then can't be planned at all.
maps.fail = true; await assert.rejects(plan()); maps.fail = false;
// Fuel on the way, shortly before the end: fill up there, without a detour, and don't name another one that is hardly closer.
const near = [-32.9811, 18.0886]; FUEL.push(["Caltex", ...near]);
p = await plan(); assert.equal(p.stops.length, 1); assert.deepEqual([p.stops[0].for_next_day, p.stops[0].lat, !!p.dest_near?.fill], [true, near[0], false]); FUEL.pop();
// Fuel where the day ends: no roads asked for.
FUEL.push(["Engen", -32.967, 17.889]); maps.asked = 0;
p = await plan(); assert.deepEqual([p.dest_fuel, p.dest_near, maps.asked], [true, undefined, 1]); FUEL.pop();
// The day after starts with the way back from Vredenburg on the tank.
p = await planFuel([JB, LB], bike, { startUsed: 11, startNear: "Vredenburg" });
assert.deepEqual([p.start_used, p.start_near], [11, "Vredenburg"]);
assert.deepEqual(["near Vredenburg", "Vredenburg", "Shell · 22 km from Vredenburg", "Refueling Point (town lookup failed, tap Re-plan)"].map(fuelPlace), ["near Vredenburg", "in Vredenburg", "at a Refueling Point 22 km from Vredenburg", "at a Refueling Point"]);
// Days planned before this are planned again once; a closed station near the end counts too.
const TOMORROW = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10), leg = (fuel) => ({ day: TOMORROW, mode: "motorcycle", fuel_at: "x", fuel: { stops: [], line: WEST, closer_km: 0, ...fuel } });
assert.deepEqual([{ dest_fuel: false }, { dest_fuel: false, dest_near: null }, { dest_fuel: true }].map((f) => needsPlan(leg(f), [])), [true, false, false]);
console.log("✓ the planning");

// ---------- The screens ----------
const NAME = "nearfuel", PORT = 3259, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const TOKEN = createHash("sha256").update(NAME).digest("base64url");
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (2, 'Test', true, 'done', now())`;
await sql`insert into travel.agreements (rider_id, version, wording) values (2, 999, 'For the test'), (2, -1, 'For the test')`;
await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(TOKEN).digest("hex")}, 2, (now() + interval '2 hours')::date)`;
await seed(sql, 2, 2000, "T");
// Planned before this: a stop in Ysterfontein for the next day, which then starts with the rest of that tank.
const old = { route_km: 141, line: WEST, max_km: 250, refuel_km: 200, final_gap_km: 69, vehicle: "T-Bike", closer_km: 0, dest_fuel: false, dest_note: "No fuel found at Jacobsbaai: fill up in Ysterfontein (69 km before), so the tank also covers the start of the next day.", twisty_km: 0, twisty_at: [], twisty_v: 99, surface: null, side: [], warnings: [],
  stops: [{ km: 72, name: "Ysterfontein", lat: FUEL[0][1], lon: FUEL[0][2], offset_m: 0, gap_km: 72, for_next_day: true }] };
await sql`update travel.trips set name = 'West Coast' where id = 2001`;
await sql`update travel.vehicles set refuel_km = 200, max_km = 250 where id = 2001`;
await sql`update travel.stays set place = ${sql.json(JB)} where id = 2001`; await sql`update travel.stays set place = ${sql.json(LB)} where id = 2002`;
await sql`update travel.legs set from_place = ${sql.json(CT)}, to_place = ${sql.json(JB)}, fuel = ${sql.json(old)} where id = 2001`;
await sql`update travel.legs set from_place = ${sql.json(JB)}, to_place = ${sql.json(LB)}, fuel = ${sql.json({ ...old, dest_fuel: true, dest_note: null, stops: [], start_used: 69 })} where id = 2002`;
await sql`update travel.legs set from_place = ${sql.json(LB)} where id = 2003`;

const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "", ...(SHOTS ? { REAL_ROADS: "1", NODE_USE_ENV_PROXY: "1" } : {}), NODE_OPTIONS: `--import=${new URL("./nearfuel-maps.mjs", import.meta.url)}` }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const { chromium } = createRequire("/")("playwright");
const browser = await chromium.launch(), errors = [];
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
async function open(path) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addCookies([{ name: "travel_rider", value: TOKEN, domain: "localhost", path: "/" }]);
  await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
  ctx.setDefaultTimeout(20000);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/tile/**", async (r) => {
    if (!SHOTS) return r.fulfill({ contentType: "image/png", body: PIXEL });
    const [z, x, y] = r.request().url().split("/api/tile/")[1].split("/").map((v) => parseInt(v, 10));
    try { return await r.fulfill({ contentType: "image/png", body: execFileSync("curl", ["-sf", "-m", "20", "-A", "travel-planner-test/1.0", `https://tile.openstreetmap.org/${z}/${x}/${y}.png`]) }); } catch { return r.abort(); }
  });
  await page.goto(URL0 + path);
  return page;
}
const shot = async (page, n) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(3500); await page.screenshot({ path: `${SHOTS}/${n}.png` }); };

try {
  // The old plan is replaced by itself when the day is opened.
  let page = await open("/trips/2001/day/2001");
  await page.getByText("No fuel found there. The closest is in Vredenburg, 11 km away.").waitFor();
  assert.equal(await page.getByText("Ysterfontein").count(), 0);
  await page.getByText("fill up there when you arrive, or before you ride on").first().waitFor();
  assert.equal(await page.locator(".leaflet-marker-icon").count(), 3, "start, end and the closest fuel on the map");
  await shot(page, "1-day");
  // The next day starts from there.
  page = await open("/trips/2001/day/2002");
  await page.getByText("No fuel in Jacobsbaai. Fill up in Vredenburg first, 11 km away, if you haven't yet").waitFor();
  const [next] = await sql`select (fuel->>'start_used')::int as used from travel.legs where id = 2002`; assert.equal(next.used, 11);
  await shot(page, "2-next");
  assert.deepEqual(errors, []);
  console.log("✓ the screens");
} finally { await browser.close(); await sql.end(); try { process.kill(-server.pid); } catch { /* gone */ } }
process.exit(0);
