/*
 * A place at the end of a long side road (Jesse, Dec 29: Big Sur made a day of 370 km one of 427 km and 12 hours). First the search for the
 * turn-off, on lines made up here; then the question on the day's screen, clicked through against the built app (npm run build) and a throwaway
 * database, with a phone-sized browser:  npm run test:sideroad
 * REAL=1: also real roads from OSRM. SHOTS=folder: pictures of the screens, with real maps and OSRM's roads.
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
const { maybeSide, openSides, sideRoads, turnOff, turnPlace } = await import("../src/lib/sideRoad.ts");
const { cumulative } = await import("../src/lib/visits.ts");

// ---------- The turn-off ----------
/** A road through these corners, with a point about every 100 m. */
const road = (...c) => c.slice(1).flatMap((b, i) => { const a = c[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 1000); return Array.from({ length: n }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }).concat([c[c.length - 1]]);
const kmOf = (line) => cumulative(line).at(-1), P = (name, [lat, lon], more = {}) => ({ name, lat, lon, ...more });
const A = [36, -120], T = [36, -119], B = [36, -118], IN = [36.25, -119]; // about 28 km in from T
const spur = road(A, T, IN, T, B), main = road(A, T, B), thin = (l) => l.filter((_, i) => i % 11 === 0 || i === l.length - 1);
let t = turnOff(spur, P("In", IN));
assert(Math.abs(t.at[0] - 36) < 0.01 && Math.abs(t.at[1] + 119) < 0.01 && Math.abs(t.km - 28) < 1, JSON.stringify(t));
assert(turnOff(thin(spur), P("In", IN), 1), "also on a saved line, with a point per km");
assert.equal(turnOff(main, P("On the road", T)), null);
assert.equal(turnOff(road(A, T, [36.05, -119], T, B), P("Just off", [36.05, -119])), null, "5 km in is no long side road");
assert.equal(turnOff(road(A, T, IN, [36.25, -118.6], [36, -118.6], B), P("Over the hills", IN)), null, "the road goes on from there");
assert.equal(turnOff(road(A, T, IN, [36.25, -119.3], [36, -119.3], T, B), P("Round", IN)), null, "back by another road");

const ask = async (via, line = spur, to = B) => { let asked = 0; const s = await sideRoads([P("A", A), ...via, P("B", to)], line, kmOf(line), async () => { asked++; return { line: main, route_km: Math.round(kmOf(main)) }; }); return { s, asked }; };
let r = await ask([P("In", IN)]);
assert.equal(r.s.length, 1); assert.equal(r.s[0].km, 28); assert.equal(r.asked, 1);
r = await ask([P("On the road", T)], main); assert.deepEqual(r, { s: [], asked: 0 }, "an ordinary town costs no extra question to the map service");
r = await ask([P("In", IN)], road(A, T, IN, T, A), A); assert.equal(r.s.length, 0, "there and back in a day is what the rider wants");
r = await ask([P("In", IN, { side: "past" })]); assert.equal(r.s.length, 0);
const side = (await ask([P("In", IN)])).s, leg = (via, fuel = { line: thin(spur), side }) => ({ from_place: P("A", A), to_place: P("B", B), via, fuel });
assert.equal(openSides(leg([P("In", IN)])).length, 1);
for (const x of [{ side: "go" }, { visit: "2h" }]) assert.equal(openSides(leg([P("In", IN, x)])).length, 0);
assert.equal(openSides(leg([P("Else", T)])).length, 0);
assert.deepEqual(turnPlace(P("In, Hills", IN, { back: true }), side[0]), { name: "Turn-off to In, Hills", lat: side[0].turn[0], lon: side[0].turn[1], back: true, side: "past" });
// Days planned before this: only those that seem to have a side road are planned again, and only once.
assert.equal(maybeSide(leg([P("In", IN)], { line: thin(spur) })), true);
assert.equal(maybeSide(leg([P("In", IN)], { line: thin(spur), side: [] })), false);
assert.equal(maybeSide(leg([P("T", T)], { line: thin(main) })), false);
console.log("✓ the turn-off");

if (process.env.REAL) {
  const osrm = async (ps) => { for (let i = 0; ; i++) try { const x = JSON.parse(execFileSync("curl", ["-sf", "-m", "20", "-A", "travel-planner-test/1.0", `https://router.project-osrm.org/route/v1/driving/${ps.map((p) => `${p.lon},${p.lat}`).join(";")}?overview=full&geometries=geojson`], { maxBuffer: 1e8 })).routes[0]; return { line: x.geometry.coordinates.map(([a, b]) => [b, a]), route_km: x.distance / 1000, ride_min: x.duration / 60 }; } catch (e) { if (i > 3) throw e; } };
  for (const [what, long, ...c] of [["Big Sur, inland", true, [34.4208, -119.6982], [36.15, -121.56], [36.6002, -121.8947]], ["Big Sur village", false, [34.4208, -119.6982], [36.2704, -121.8078], [36.6002, -121.8947]],
    ["Gamkaskloof", true, [-33.59, 22.2], [-33.3617, 21.6283], [-33.2247, 22.0297]], ["Siena", false, [43.7696, 11.2558], [43.3188, 11.3308], [43.0997, 11.7867]], ["Clarens", false, [-28.2308, 28.3069], [-28.5163, 28.4233], [-28.8773, 27.8786]],
    ["Hogsback", false, [-31.8976, 26.8753], [-32.5953, 26.9297], [-32.7831, 26.8339]], ["Lucca", false, [43.7696, 11.2558], [43.843, 10.5027], [44.1025, 9.8241]]]) {
    const ps = c.map((x, i) => P(`${what} ${i}`, x)), w = await osrm(ps), s = await sideRoads(ps, w.line, w.route_km, osrm);
    console.log(`  ${what}: ${Math.round(w.route_km)} km, ${(w.ride_min / 60).toFixed(1)} h`, s.map((x) => `| ${x.km} km in, without ${Math.round(x.route_km)} km, ${(x.ride_min / 60).toFixed(1)} h`).join(""));
    assert.equal(s.length > 0, long, what);
  }
}

// ---------- The screens ----------
const NAME = "sideroad", PORT = 3220, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const TOKEN = createHash("sha256").update("sideroad").digest("base64url");
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (2, 'Test', true, 'done', now())`;
await sql`insert into travel.agreements (rider_id, version, wording) values (2, 999, 'For the test'), (2, -1, 'For the test')`;
await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(TOKEN).digest("hex")}, 2, (now() + interval '2 hours')::date)`;
await seed(sql, 2, 2000, "T");
const SB = P("Santa Barbara, California", [34.4208, -119.698]), MO = P("Monterey, California", [36.6002, -121.8947]), BS = P("Big Sur, California", [36.15, -121.56], { back: true });
const COAST = [[34.42, -119.7], [34.95, -120.43], [35.28, -120.66], [35.56, -121.08], [36.0, -121.5], [36.2248, -121.7584]], UP = [[36.2248, -121.7584], [36.15, -121.56]], ON = [[36.2248, -121.7584], [36.27, -121.81], [36.6, -121.89]];
const line = thin(road(...COAST, UP[1], ...ON)), calm = { line: thin(road(...COAST, ...ON.slice(1))), route_km: 370, ride_min: 313, twisty_km: 0, twisty_at: [], surface: null };
const plan = { route_km: 427, ride_min: 734, line, stops: [], warnings: [], max_km: 300, refuel_km: 250, final_gap_km: 200, vehicle: "T-Bike", closer_km: 0, dest_fuel: true, twisty_km: 0, twisty_at: [], twisty_v: 99, surface: null };
const SIDE = [{ place: P(BS.name, [BS.lat, BS.lon]), km: 29, turn: [36.22478, -121.75845], ...calm }];
const reset = async (fuel, via = [BS]) => { await sql`update travel.legs set from_place = ${sql.json(SB)}, to_place = ${sql.json(MO)}, via = ${sql.json(via)}, fuel = ${sql.json(fuel)}, fuel_at = now(), fuel_error = null where id = 2001`; };
await sql`update travel.trips set name = 'California' where id = 2001`;
await sql`update travel.stays set place = ${sql.json(MO)} where id = 2001`;
await sql`update travel.legs set from_place = ${sql.json(MO)} where id = 2002`;
await reset({ ...plan, side: SIDE });

// The map services answer here with made-up roads: no network, so that the plan after "Stay on the main road" is always the same.
const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "", ...(SHOTS ? { REAL_ROADS: "1", NODE_USE_ENV_PROXY: "1" } : {}), NODE_OPTIONS: `--import=${new URL("./sideroad-maps.mjs", import.meta.url)}` }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const { chromium } = createRequire("/")("playwright");
const browser = await chromium.launch(), errors = [];
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
async function open(path) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addCookies([{ name: "travel_rider", value: TOKEN, domain: "localhost", path: "/" }]);
  await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
  ctx.setDefaultTimeout(15000);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/api/tile/**", async (r) => {
    if (!SHOTS) return r.fulfill({ contentType: "image/png", body: PIXEL });
    const [z, x, y] = r.request().url().split("/api/tile/")[1].split("/").map((v) => parseInt(v, 10));
    try { return await r.fulfill({ contentType: "image/png", body: execFileSync("curl", ["-sf", "-m", "20", "-A", "travel-planner-test/1.0", `https://tile.openstreetmap.org/${z}/${x}/${y}.png`]) }); } catch { return r.abort(); }
  });
  await p.goto(URL0 + path);
  return p;
}
const shot = async (p, n) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(2500); await p.screenshot({ path: `${SHOTS}/${n}.png` }); };
const via = async () => (await sql`select via from travel.legs where id = 2001`)[0].via;
const TITLE = "Big Sur is on a long side road", DAY = "/trips/2001/day/2001", box = (p) => p.getByRole("heading", { name: TITLE });
const ready = (p) => p.getByText("Start in Santa Barbara").waitFor();

try {
  // The trip says there is something to decide, and the day asks it.
  let p = await open("/trips/2001");
  await p.getByText("Long side road").first().waitFor(); await p.getByText(TITLE).first().waitFor(); await shot(p, "1-trip");
  p = await open(DAY); await box(p).waitFor();
  const text = await p.locator("section.problem").innerText(); console.log(text);
  assert.match(text, /It is about 29 km in, and the same way back\. That takes about 7 hours\. Without it, this day is about 370 km and 5 hours of riding\./);
  assert(await p.locator("section.problem a", { hasText: "Pick the right spot on the map" }).getAttribute("href") === `${DAY}/change?do=via`);
  await shot(p, "2-question");
  // Riding there anyway: no question any more, the plan stays, and changing nothing in the list of towns keeps it that way.
  await p.getByRole("button", { name: "Ride to Big Sur anyway" }).click(); await box(p).waitFor({ state: "detached" });
  assert.equal((await via())[0].side, "go"); assert.equal((await sql`select (fuel->>'route_km')::int as km from travel.legs where id = 2001`)[0].km, 427);
  await p.getByText("through Big Sur").waitFor();
  p = await open(`${DAY}/change?do=via`); await p.getByRole("button", { name: "Save" }).click(); await p.waitForURL(`**${DAY}`); await ready(p);
  assert.equal((await via())[0].side, "go"); assert.equal(await box(p).count(), 0);
  // Staying on the main road: the busy sign, then the day by the turn-off.
  await reset({ ...plan, side: SIDE }); p = await open(DAY);
  const stay = p.getByRole("button", { name: "Stay on the main road" }); await stay.click(); await p.getByText("Planning again…").waitFor();
  assert.equal(await p.locator("section.problem button").first().isDisabled(), true);
  await box(p).waitFor({ state: "detached", timeout: 60000 }); await p.getByText("Turn-off to Big Sur").waitFor(); await p.getByText("You ride past it, without going in").waitFor();
  assert.deepEqual(await via(), [{ name: "Turn-off to Big Sur, California", lat: 36.22478, lon: -121.75845, back: true, side: "past" }]);
  assert.equal(await p.getByText("through").count(), 0);
  const [{ fuel }] = await sql`select fuel from travel.legs where id = 2001`; assert.deepEqual(fuel.side, []); assert(fuel.route_km < 400, `${fuel.route_km} km`);
  await p.setViewportSize({ width: 390, height: 1010 }); await shot(p, "3-main-road");
  p = await open("/trips/2001"); await p.getByText("Santa Barbara - Monterey").first().waitFor(); assert.equal(await p.getByText("Long side road").count(), 0); assert.equal(await p.getByText(/Via Turn-off/).count(), 0);
  // An answer on an old screen doesn't change a day that is different by then.
  await reset({ ...plan, side: SIDE }); p = await open(DAY); await box(p).waitFor(); await reset({ ...plan, side: [] }, []);
  await p.getByRole("button", { name: "Stay on the main road" }).click(); await p.getByText("This day changed. Reload the page.").waitFor(); assert.deepEqual(await via(), []);
  // A day planned before this is planned again by itself, and then asks.
  await reset(plan); p = await open(DAY); await box(p).waitFor({ timeout: 60000 }); await shot(p, "4-planned-again");
  // Less than an hour more: no question.
  await reset({ ...plan, ride_min: 360, side: SIDE }); p = await open(DAY); await ready(p); assert.equal(await box(p).count(), 0);
  assert.deepEqual(errors, []);
  console.log("✓ the screens");
} finally { await browser.close(); await sql.end(); }
process.exit(0);
