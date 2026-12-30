/*
 * "Pick it on the map" opens where the ride is, and asks for a name only after the tap (Jesse, Dec 28). Clicks through every screen that has it,
 * against the built app (npm run build) and a throwaway database, with a phone-sized browser:  npm run test:pickmap
 * The map pictures and town names are made up here. SHOTS=folder: real map pictures instead, and pictures of the screens.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import postgres from "postgres";
import { seed } from "./seed.mjs";

const NAME = "pickmap", PORT = 3221, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const TOKEN = createHash("sha256").update("pickmap").digest("base64url");
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (2, 'Test', true, 'done', now())`;
await sql`insert into travel.agreements (rider_id, version, wording) values (2, 999, 'For the test'), (2, -1, 'For the test')`;
await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(TOKEN).digest("hex")}, 2, (now() + interval '2 hours')::date)`;
await seed(sql, 2, 2000, "T");
// The first trip goes to California: Santa Barbara, Monterey, San Francisco and back.
const SB = { name: "Santa Barbara, California", lat: 34.4208, lon: -119.698 }, MO = { name: "Monterey, California", lat: 36.6002, lon: -121.8947 }, SF = { name: "San Francisco, California", lat: 37.7749, lon: -122.4194 };
const COAST = [[34.42, -119.7], [34.95, -120.43], [35.28, -120.66], [35.56, -121.08], [36.0, -121.5], [36.27, -121.81], [36.6, -121.89]];
for (const [i, [a, b, line]] of [[SB, MO, COAST], [MO, SF, [[36.6, -121.89], [37.2, -122.4], [37.77, -122.42]]], [SF, SB, [[37.77, -122.42], [36, -120.2], [34.42, -119.7]]]].entries())
  await sql`update travel.legs set from_place = ${sql.json(a)}, to_place = ${sql.json(b)}, fuel = jsonb_set(jsonb_set(fuel, '{line}', ${sql.json(line)}), '{stops}', '[]') where id = ${2001 + i}`;
await sql`update travel.stays set place = ${sql.json(MO)} where id = 2001`; await sql`update travel.stays set place = ${sql.json(SF)} where id = 2002`;
await sql`update travel.trips set name = 'California' where id = 2001`;

const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const { chromium } = createRequire("/")("playwright");
const browser = await chromium.launch();
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
let here = null, town = "Big Sur", slow = 0;
/** A screen in its own window. `tiles`: the map pictures it asked for since they were last cleared. */
async function open(path) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addCookies([{ name: "travel_rider", value: TOKEN, domain: "localhost", path: "/" }]);
  await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
  ctx.setDefaultTimeout(8000);
  const p = await ctx.newPage(), tiles = [], errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/api/tile/**", async (r) => {
    const [z, x, y] = r.request().url().split("/api/tile/")[1].split("/").map((v) => parseInt(v, 10));
    tiles.push({ z, x, y });
    if (!SHOTS) return r.fulfill({ contentType: "image/png", body: PIXEL });
    try { return await r.fulfill({ contentType: "image/png", body: execFileSync("curl", ["-sf", "-m", "20", "-A", "travel-planner-test/1.0", `https://tile.openstreetmap.org/${z}/${x}/${y}.png`]) }); } catch { return r.abort(); }
  });
  await p.route("**/api/tips/near?*", async (r) => { const answer = town; await new Promise((ok) => setTimeout(ok, slow)); await r.fulfill({ json: { place: answer } }).catch(() => {}); });
  await p.route("**/api/here", (r) => r.fulfill({ json: { at: here } }));
  await p.route("**/api/legs/*/towns*", (r) => r.fulfill({ json: { towns: [], limit: 400 } }));
  await p.goto(URL0 + path);
  return { p, tiles, errors, shot: async (n) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(2500); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
}
/** The middle of the pictures shown, and how far zoomed in. */
function middle(tiles) {
  assert(tiles.length, "no map pictures asked for");
  const z = tiles[0].z, n = 2 ** z, mid = (k) => (Math.min(...tiles.map((t) => t[k])) + Math.max(...tiles.map((t) => t[k])) + 1) / 2;
  return { z, lon: (mid("x") / n) * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * mid("y")) / n))) * 180) / Math.PI };
}
/** The map shows this place, give or take one map picture. */
function shows(tiles, at, what) {
  const m = middle(tiles), deg = (360 / 2 ** m.z) * 1.6;
  assert(Math.abs(m.lon - at.lon) < deg && Math.abs(m.lat - at.lat) < deg && m.z >= 5, `${what}: the map opens on ${m.lat.toFixed(1)}, ${m.lon.toFixed(1)} (zoom ${m.z}), not near ${at.lat}, ${at.lon}`);
}
const map = ".leaflet-container", pick = async (s, i = 0) => { s.tiles.length = 0; await s.p.getByRole("button", { name: "Can't find it? Pick it on the map" }).nth(i).click(); await s.p.waitForSelector(map); await s.p.waitForTimeout(500); };
const tap = (s, x, y) => s.p.locator(map).click({ position: { x, y } });
const nameBox = (s) => s.p.getByLabel("Name for this place");
const done = async (s, what) => { assert.deepEqual(s.errors, [], what); await s.p.context().close(); };
const CAL = { lat: 35.5, lon: -120.8 };

try {
  // Visit or ride through a town: the day's road is drawn, no name box, and the tap fills the name in.
  let s = await open("/trips/2001/day/2001/change?do=via");
  await pick(s); shows(s.tiles, CAL, "Visit a town");
  assert.equal(await s.p.locator(".leaflet-overlay-pane path.leaflet-interactive").count(), 0); assert.equal(await s.p.locator(".leaflet-overlay-pane path").count(), 1, "the road isn't drawn");
  assert.equal(await nameBox(s).count(), 0, "a name box before the tap"); assert.equal(await s.p.getByRole("button", { name: "Use this place" }).count(), 0);
  await s.shot("1-day");
  slow = 700; await tap(s, 150, 150); await s.p.getByText("Looking up the name…").waitFor(); assert.equal(await s.p.getByRole("button", { name: "Use this place" }).isDisabled(), true);
  await s.p.waitForFunction(() => [...document.querySelectorAll("input")].some((i) => i.value === "Big Sur")); slow = 0;
  await s.shot("2-tapped");
  // Another tap, another town; a tap right on the road or on one of its dots counts as well.
  town = "near Cambria"; await tap(s, 170, 160); await s.p.waitForTimeout(300); assert.equal(await nameBox(s).inputValue(), "Near Cambria");
  // A name the rider wrote stays when the dot moves; an emptied box is filled in again.
  await nameBox(s).fill("Whale lookout"); town = "Carmel"; await tap(s, 120, 120); await s.p.waitForTimeout(300); assert.equal(await nameBox(s).inputValue(), "Whale lookout");
  await nameBox(s).fill(""); await tap(s, 125, 125); await s.p.waitForTimeout(300); assert.equal(await nameBox(s).inputValue(), "Carmel");
  await s.p.getByRole("button", { name: "Use this place" }).click(); await s.p.getByText("Carmel", { exact: true }).first().waitFor(); assert.equal(await s.p.locator(map).count(), 0);
  await done(s, "Visit a town"); town = "Big Sur";

  // A slow answer for the first dot never names the second; no answer leaves the box empty.
  s = await open("/trips/2001/day/2001/change?do=end"); await pick(s); shows(s.tiles, CAL, "End the day elsewhere");
  slow = 900; await tap(s, 150, 150); await s.p.waitForTimeout(100); slow = 0; town = "Carmel"; await tap(s, 120, 120); await s.p.waitForTimeout(1300); assert.equal(await nameBox(s).inputValue(), "Carmel");
  town = ""; await tap(s, 130, 130); await s.p.waitForTimeout(300); assert.equal(await nameBox(s).inputValue(), ""); town = "Big Sur";
  await done(s, "End the day elsewhere");

  s = await open("/trips/2001/day/2001/sleep"); await pick(s); shows(s.tiles, CAL, "Add a night"); await tap(s, 150, 150); await s.p.waitForTimeout(300);
  await s.p.getByRole("button", { name: "Use this place" }).click(); await s.p.getByText("Big Sur").first().waitFor(); await done(s, "Add a night");
  s = await open("/trips/2001/rest/2003"); await s.p.getByText("Ride on this day instead").first().click(); await pick(s); shows(s.tiles, { lat: 36, lon: -120.9 }, "Rest day"); await done(s, "Rest day");
  // Add a stop: all of the trip first, then the ride that is chosen.
  s = await open("/trips/2001/add?do=stop"); await pick(s); shows(s.tiles, { lat: 36, lon: -121 }, "Add a stop"); const wide = middle(s.tiles).z;
  assert.equal(await s.p.locator(".leaflet-overlay-pane path").count(), 0);
  await s.p.getByRole("button", { name: /Monterey to San Francisco/ }).click(); await pick(s); shows(s.tiles, { lat: 37.2, lon: -122.2 }, "Add a stop on a ride"); assert(middle(s.tiles).z > wide, "the chosen ride isn't closer by");
  assert.equal(await s.p.locator(".leaflet-overlay-pane path").count(), 1); await done(s, "Add a stop");
  s = await open("/trips/2001/add?do=extend"); await pick(s); shows(s.tiles, SB, "Ride on after the last day"); await done(s, "Ride on");

  // Plan a trip: near the rider while nothing is chosen, else by the places chosen.
  here = [43.77, 11.25]; s = await open("/trips/new"); await s.p.locator("#trip-name input").fill("Tuscany"); await s.p.getByRole("button", { name: /^Return/ }).click(); await s.p.getByRole("button", { name: "Next", exact: true }).click(); await s.p.locator("#pick-start").getByRole("button", { name: "Change" }).click(); await pick(s); shows(s.tiles, { lat: 43.77, lon: 11.25 }, "Plan a trip, near the rider"); town = "Siena";
  await tap(s, 150, 150); await s.p.waitForTimeout(300); await s.p.getByRole("button", { name: "Use this place" }).click(); await s.p.locator("#pick-start").getByText("Siena").waitFor(); here = [-29, 25];
  await pick(s); shows(s.tiles, { lat: 43.77, lon: 11.25 }, "Plan a trip, the other end"); await s.shot("3-plan"); await done(s, "Plan a trip");
  // Nobody knows where the rider is: the whole world, not South Africa.
  here = null; s = await open("/admin/names/new"); await pick(s); assert(middle(s.tiles).z <= 2, "the world isn't shown"); await done(s, "Town names");
  // Looked for a farm first: its name is used where there is no town.
  town = "22 km from Kenhardt"; s = await open("/admin/names/new"); await s.p.getByPlaceholder("Town, suburb, farm or camp site").fill("Kameel Rust"); await pick(s); await tap(s, 150, 150); await s.p.waitForTimeout(300);
  assert.equal(await nameBox(s).inputValue(), "Kameel Rust"); await done(s, "A farm");
  // On a small phone nothing sticks out.
  s = await open("/trips/2001/day/2001/change?do=end"); await s.p.setViewportSize({ width: 320, height: 640 }); await pick(s); await tap(s, 100, 120); await s.p.waitForTimeout(300);
  assert.equal(await s.p.evaluate(() => document.documentElement.scrollWidth), 320); await done(s, "A small phone");
  console.log("Pick it on the map is fine");
} finally { await browser.close(); await sql.end(); }
process.exit(0);
