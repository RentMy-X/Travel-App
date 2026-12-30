/*
 * What the app says about gravel when a day has a shorter road (Jesse, Dec 29): gravel only where the app knows there is some, and where it
 * doesn't know the surface it says so. The texts first, then days planned by the built app (npm run build) with a throwaway database, a
 * phone-sized browser and real roads kept in test/shorter-roads.json:  npm run test:shorter
 * SHOTS=folder: pictures of the screens, with real maps.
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
const { shorterText, lookAtShorter } = await import("../src/lib/gravel.ts");
const { unitsFor, METRIC } = await import("../src/lib/units.ts");

// ---------- The texts ----------
const u = unitsFor(METRIC), s = (gravel, unknown) => ({ v: 1, sig: "", told: [], gravel: gravel ? [[0, gravel, gravel]] : [], unknown: unknown ? [[0, unknown, unknown]] : [] });
const alt = (surface, more = {}) => ({ route_alt: { short_km: 100, long_km: 150, chosen: "long", decided: false, kind: "shorter", surface, ...more } });
const NOT_KNOWN = "The road surface here isn't known, so check it before you go.";
assert.equal(shorterText(alt(s(0, 0)), u), "");
assert.equal(shorterText(alt(s(35, 0)), u), "About 35 km of the shorter road is gravel or dirt road.");
assert.equal(shorterText(alt(s(35, 12)), u), "About 35 km of the shorter road is gravel or dirt road. The surface of another 12 km isn't known, so check it before you go.");
assert.equal(shorterText(alt(s(0, 12)), u), "The surface of 12 km of the shorter road isn't known, so check it before you go.");
for (const x of [null, undefined, s(0, 100)]) assert.equal(shorterText(alt(x), u), NOT_KNOWN);
assert.equal(shorterText(alt(s(0, 0), { short_border: true }), u), "The shorter road may use a smaller border post.");
assert.equal(shorterText(alt(null, { kind: undefined }), u), `${NOT_KNOWN} The shorter road may use a smaller border post.`);
assert.equal(shorterText(alt(s(0, 0), { kind: undefined, short_border: false }), u), "");
// Once chosen, the day's own road is the shorter one.
assert.equal(shorterText({ ...alt(undefined, { chosen: "short", decided: true }), surface: s(20, 0) }, u, "this road"), "About 20 km of this road is gravel or dirt road.");
const CAPE = [[-33, 20], [-32.5, 20.5]], US = [[36, -121], [36.5, -121.5]];
assert.equal(lookAtShorter(alt(undefined, { other: CAPE }), []), true, "planned before this: looked up once");
for (const f of [alt(s(0, 0), { other: CAPE }), alt(undefined, { other: US }), alt(undefined, { other: CAPE, decided: true }), alt(undefined), {}, null]) assert.equal(lookAtShorter(f, []), false);
console.log("✓ the texts");

// ---------- The screens ----------
const NAME = "shorter", PORT = 3222, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const TOKEN = createHash("sha256").update("shorter").digest("base64url");
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (2, 'Test', true, 'done', now())`;
await sql`insert into travel.agreements (rider_id, version, wording) values (2, 999, 'For the test'), (2, -1, 'For the test')`;
await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(TOKEN).digest("hex")}, 2, (now() + interval '2 hours')::date)`;
await seed(sql, 2, 2000, "T");
await sql`delete from travel.road_fixes`;
const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_API_KEY: "test", NODE_OPTIONS: `--import=${new URL("./shorter-maps.mjs", import.meta.url)}` }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const { chromium } = createRequire("/")("playwright");
const browser = await chromium.launch(), errors = [];
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const cookie = { name: "travel_rider", value: TOKEN };
async function open(path, before) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addCookies([{ ...cookie, domain: "localhost", path: "/" }]);
  await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
  ctx.setDefaultTimeout(20000);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/api/tile/**", async (r) => {
    if (!SHOTS) return r.fulfill({ contentType: "image/png", body: PIXEL });
    const [z, x, y] = r.request().url().split("/api/tile/")[1].split("/").map((v) => parseInt(v, 10));
    try { return await r.fulfill({ contentType: "image/png", body: execFileSync("curl", ["-sf", "-m", "20", "-A", "travel-planner-test/1.0", `https://tile.openstreetmap.org/${z}/${x}/${y}.png`]) }); } catch { return r.abort(); }
  });
  await before?.(p);
  await p.goto(URL0 + path);
  return p;
}
const shot = async (p, n) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(4000); await p.screenshot({ path: `${SHOTS}/${n}.png` }); };
const DAY = "/trips/2001/day/2001", box = (p) => p.locator("section.problem");
const P = (name, lat, lon) => ({ name, lat, lon });
const day = async (from, to) => { await sql`update travel.legs set from_place = ${sql.json(from)}, to_place = ${sql.json(to)}, via = '[]', fuel = null, fuel_at = null, fuel_error = null where id = 2001`; await sql`update travel.stays set place = ${sql.json(to)} where id = 2001`; await sql`update travel.legs set from_place = ${sql.json(to)} where id = 2002`; };
const plan = async () => (await sql`select fuel from travel.legs where id = 2001`)[0].fuel;
const pdf = async () => { const r = await fetch(`${URL0}/trips/2001/pdf`, { headers: { cookie: `${cookie.name}=${cookie.value}` } }); assert.equal(r.status, 200); return r.arrayBuffer(); };
const old = () => sql`update travel.legs set fuel = fuel #- '{route_alt,surface}' where id = 2001`;

try {
  // Gravel that the app knows of.
  await day(P("Ceres, Western Cape", -33.369, 19.311), P("Sutherland, Northern Cape", -32.393, 20.662));
  let p = await open(DAY); await box(p).getByText("Two roads for this day").waitFor({ timeout: 60000 });
  let t = await box(p).innerText(); console.log(t);
  assert.match(t, /One is \d+ km shorter\. About 1\d\d km of the shorter road is gravel or dirt road\.\n/); assert(!/may include|isn't known/.test(t));
  await shot(p, "1-gravel");
  p = await open("/trips/2001"); await p.getByText("The shorter one has some gravel or dirt road.").first().waitFor();
  // A plan from before this: looked up once more by itself.
  const known = (await plan()).route_alt.surface; assert(known.gravel.length); await old();
  p = await open(DAY); await box(p).getByText(/About 1\d\d km of the shorter road/).waitFor();
  assert.deepEqual((await plan()).route_alt.surface, known);
  // Two screens of the same day: the second one's question comes when the first has just saved the answer. It shows it too, without a reload.
  await old(); const twice = [];
  p = await open(DAY, (q) => q.route("**/api/legs/2001/twisty", async (x) => {
    if (!twice.length) await fetch(`${URL0}/api/legs/2001/twisty`, { method: "POST", headers: { cookie: `${cookie.name}=${cookie.value}`, origin: URL0 } }).then(async (a) => twice.push(await a.json()));
    twice.push("asked"); await x.continue();
  }));
  await box(p).getByText(/About 1\d\d km of the shorter road/).waitFor(); await p.waitForTimeout(1500);
  assert.deepEqual(twice, [{ done: true }, "asked"], "each screen asks once");
  // Chosen: the day's notes say it about the road itself.
  await box(p).getByRole("button", { name: /^Via|^The shorter road/ }).first().click(); await box(p).getByText("Two roads").waitFor({ state: "detached", timeout: 60000 });
  await p.getByText(/You take the shorter road.*About 1\d\d km of this road is gravel or dirt road\./).waitFor(); await pdf();

  // Tar all the way: nothing about gravel.
  await day(P("Bloemfontein, Free State", -29.1183, 26.2141), P("De Aar, Northern Cape", -30.6496, 24.0123));
  p = await open(DAY); await box(p).getByText("Two roads for this day").waitFor({ timeout: 60000 }); t = await box(p).innerText(); console.log(t);
  assert.match(t, /One is \d+ km shorter\.\n/); assert(!/gravel|dirt|surface/i.test(t)); await shot(p, "2-tar");
  p = await open("/trips/2001"); await p.getByText("has a usual route and a shorter one.", { exact: false }).first().waitFor(); assert.equal(await p.getByText(/shorter one has some gravel|surface there|surface is known/).count(), 0);

  // Where the app has no data.
  await day(P("Santa Barbara, California", 34.4208, -119.6982), P("Monterey, California", 36.6002, -121.8947));
  p = await open(DAY); await box(p).getByText("Two roads for this day").waitFor({ timeout: 60000 }); t = await box(p).innerText(); console.log(t);
  assert(t.includes(`shorter. ${NOT_KNOWN}`)); assert(!/gravel/.test(t)); assert.equal((await plan()).route_alt.surface, null); await shot(p, "3-not-known");
  p = await open("/trips/2001"); await p.getByText("The road surface there isn't known.").first().waitFor();

  // The usual road goes a long way round, and the second map service has a shorter one.
  await day(P("Oudtshoorn, Western Cape", -33.59, 22.2), P("Prince Albert, Western Cape", -33.2247, 22.0297));
  p = await open(DAY); await box(p).getByText("Two ways to ride this day").waitFor({ timeout: 60000 }); t = await box(p).innerText(); console.log(t);
  assert.match(t, /A shorter one of 71 km is possible too\. About 2\d km of the shorter route is gravel or dirt road\.\n/); assert(!/border/.test(t)); await shot(p, "4-long-way-round");
  await old(); p = await open(DAY); await box(p).getByText(/About 2\d km of the shorter route/).waitFor();
  await box(p).getByRole("button", { name: /Take the shorter route/ }).click(); await box(p).getByText("Two ways").waitFor({ state: "detached", timeout: 60000 });
  await p.getByText(/You take the shorter route of 71 km\. About 2\d km of this route is gravel or dirt road\./).waitFor(); await pdf();

  // Trips planned before bends counted slower in the fast countries: the longer time shows at once, and the days and nights stay as they are.
  await day(P("Asheville, North Carolina", 35.5951, -82.5515), P("Roanoke, Virginia", 37.271, -79.9414));
  const line = Array.from({ length: 415 }, (_, i) => [35.5951 + (1.676 * i) / 414, -82.5515 + (2.61 * i) / 414]);
  const ridge = { route_km: 220, ride_min: 160, line, stops: [], warnings: [], max_km: 300, refuel_km: 250, final_gap_km: 220, vehicle: "T-Bike", closer_km: 0, dest_fuel: true, twisty_km: 50, twisty_at: [[20, 70]], twisty_v: 99, surface: null, side: [] };
  await sql`update travel.legs set fuel = ${sql.json(ridge)}, fuel_at = now() where id = 2001`;
  const nights = async () => sql`select id, day, to_place->>'name' as town, fuel->>'route_km' as km from travel.legs where trip_id = 2001 order by seq`, before = await nights();
  p = await open(DAY); await p.getByText(/220 km, about 3½ hours of riding/).waitFor(); assert.equal(await box(p).count(), 0); // 170 km at 90 and 50 km at 30; was 2½
  p = await open("/trips/2001"); await p.getByText("Asheville - Roanoke").first().waitFor(); await p.waitForTimeout(1500);
  assert.deepEqual(await nights(), before);
  // 400 km with 120 of it twisty: over the lower km limit before and after, so one question about a long day, not two.
  await sql`update travel.legs set fuel = ${sql.json({ ...ridge, route_km: 400, twisty_km: 120, twisty_at: [[20, 140]] })} where id = 2001`;
  p = await open(DAY); await box(p).waitFor(); assert.equal(await box(p).count(), 1); console.log((await box(p).innerText()).replace(/\n+/g, " | "));
  assert.deepEqual(errors, []);
  console.log("✓ the screens");
} finally { await browser.close(); await sql.end(); }
process.exit(0);
