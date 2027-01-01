/*
 * The day's map on a full screen, with the small roads (Jesse, Dec 30): the button on the day, no scrolling, the roads from our own data at the right
 * zooms, what their colours mean, and the way back. Built app, throwaway database, phone-sized browser:  npm run test:daymap
 * SHOTS=folder: a real road and real map pictures, and pictures of the screens.
 */
import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { promisify } from "node:util";
import postgres from "postgres";
import { seed } from "./seed.mjs";

const SHOTS = process.env.SHOTS, NAME = SHOTS ? "daymapshots" : "daymap", PORT = SHOTS ? 3242 : 3241, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, get = promisify(execFile);
const TOKEN = createHash("sha256").update("daymap").digest("base64url");
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (2, 'Test', false, 'done', now())`;
await sql`insert into travel.agreements (rider_id, version, wording) values (2, 999, 'For the test')`;
await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(TOKEN).digest("hex")}, 2, (now() + interval '2 hours')::date)`;
await seed(sql, 2, 2000, "T");
await sql`delete from travel.tips where rider_id = 2`;
// Day 2001: Wakkerstroom past Wandersheim to Paulpietersburg. Day 2002 is long, day 2003 in Italy.
const W = [-27.355, 30.14], P = [-27.42, 30.81], osrm = async () => JSON.parse((await get("curl", ["-sf", "-m", "25", `https://router.project-osrm.org/route/v1/driving/${W[1]},${W[0]};30.585,-27.285;${P[1]},${P[0]}?overview=full&geometries=geojson`], { maxBuffer: 1e8 })).stdout).routes[0].geometry.coordinates.map(([x, y]) => [y, x]);
const DAYS = [[2001, "Wakkerstroom", W, "Paulpietersburg", P, SHOTS ? await osrm() : [W, [-27.285, 30.585], P]], [2002, "Bloemfontein", [-29.1, 26.2], "Musina", [-22.35, 30.04], [[-29.1, 26.2], [-22.35, 30.04]]], [2003, "Siena", [43.32, 11.33], "Rome", [41.9, 12.5], [[43.32, 11.33], [41.9, 12.5]]]];
for (const [id, a, from, b, to, line] of DAYS) await sql`update travel.legs set from_place = ${sql.json({ name: a, lat: from[0], lon: from[1] })}, to_place = ${sql.json({ name: b, lat: to[0], lon: to[1] })}, fuel = jsonb_set(jsonb_set(jsonb_set(fuel, '{line}', ${sql.json(line)}), '{stops}', '[]'), '{route_km}', '105') where id = ${id}`;

const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const { chromium } = createRequire("/")("playwright");
const browser = await chromium.launch();
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
async function open(path, height = 780, width = 390) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addCookies([{ name: "travel_rider", value: TOKEN, domain: "localhost", path: "/" }]);
  await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
  ctx.setDefaultTimeout(10000);
  const p = await ctx.newPage(), errors = [], roads = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => { if (r.url().includes("/api/roads/")) roads.push([r.status(), +r.url().split("/api/roads/")[1].split("/")[0]]); });
  await p.route("**/api/tile/**", async (r) => {
    const [z, x, y] = r.request().url().split("/api/tile/")[1].split("/").map((v) => parseInt(v, 10));
    if (!SHOTS) return r.fulfill({ contentType: "image/png", body: PIXEL }).catch(() => {});
    try { return await r.fulfill({ contentType: "image/png", body: (await get("curl", ["-sf", "-m", "20", "-A", "travel-planner-test/1.0", `https://tile.openstreetmap.org/${z}/${x}/${y}.png`], { encoding: "buffer" })).stdout }); } catch { return r.abort().catch(() => {}); }
  });
  await p.goto(URL0 + path);
  return { p, errors, roads, shot: async (n) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(3000); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
}
const legend = (p) => p.getByText("Small roads:"), hint = (p) => p.getByText("Zoom in to see the small roads."), button = (p) => p.getByRole("link", { name: "Full screen" });
const scrolls = (p) => p.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1);
const click = async (p, n) => { await p.getByRole("button", { name: n }).click(); await p.waitForTimeout(500); };

try {
  let { p, errors, roads, shot } = await open("/trips/2001/day/2001");
  await button(p).waitFor(); await p.waitForTimeout(400);
  assert.equal(roads.length, 0, "the small map asks for small roads");
  const box = await button(p).boundingBox(); assert(box.height >= 44 && box.x + box.width <= 390, "the button is too small or off the screen");
  await shot("1-day");
  // The link between the map and the GPX button goes down to the notes, clear of the day's heading (Jesse, Dec 31).
  const link = p.getByRole("button", { name: "Notes about this day", exact: true }), notes = p.getByRole("heading", { name: "Notes about this day:" });
  const y = async (l) => (await l.boundingBox()).y, mapEnd = await p.locator(".leaflet-container").evaluate((e) => e.getBoundingClientRect().bottom);
  assert(await y(link) >= mapEnd && await y(link) < await y(p.getByRole("link", { name: "Generate GPX file for upload to your navigation app" })), "the link isn't between the map and the GPX button");
  await link.click(); await p.waitForTimeout(1200);
  const top = await y(notes), head = await p.locator("header").first().boundingBox();
  assert(top >= head.y + head.height && top < 500, `the notes heading is at ${top}`);
  await shot("1b-notes"); await p.evaluate(() => scrollTo(0, 0));
  await button(p).click(); await p.waitForURL("**/day/2001/map");
  const map = p.getByRole("region", { name: "Map of the day" }); await map.waitFor(); await legend(p).waitFor(); await p.waitForTimeout(600);
  assert((await map.boundingBox()).height > 500, "the map isn't large"); assert(!(await scrolls(p)), "the screen scrolls");
  assert(roads.length > 0 && roads.every(([s, z]) => s === 200 && z >= 9 && z <= 12), `small roads: ${JSON.stringify(roads.slice(0, 5))}`);
  assert(await p.evaluate(() => [...document.querySelectorAll('img[src*="/api/roads/"]')].some((i) => i.naturalWidth > 0)), "the small roads aren't shown");
  await shot("2-full");
  // The route stays on top of them, and closer in the map has its own.
  for (let i = 0; i < 5; i++) await click(p, "Zoom in");
  assert.equal(await p.locator('img[src*="/api/roads/"]').count(), 0, "small roads drawn double"); assert.equal(await legend(p).count(), 0);
  for (let i = 0; i < 8; i++) await click(p, "Zoom out");
  await hint(p).waitFor(); assert.equal(await p.locator('img[src*="/api/roads/"]').count(), 0);
  await p.getByRole("link", { name: "Back" }).click(); await p.waitForURL("**/day/2001"); await button(p).waitFor();
  assert.deepEqual(errors, []); await p.context().close();

  // The heading and its link name what the day has, notes, tips or both, and stay away on a day with neither (Jesse, Dec 31).
  const words = async (want, name) => {
    ({ p, errors, shot } = await open("/trips/2001/day/2001")); await button(p).waitFor();
    assert.deepEqual([await p.getByRole("button", { name: /about this day$/ }).allInnerTexts(), await p.getByRole("heading", { name: /about this day:$|Tips on this day/ }).allInnerTexts()], want ? [[want], [`${want}:`]] : [[], []]);
    if (want?.includes("ips")) assert.equal(await p.getByText("Best pie in town").count(), 1, "the tip isn't there once");
    if (name) { await shot(`${name}-top`); await p.getByRole("button", { name: want }).click(); await p.waitForTimeout(1200); await shot(`${name}-down`); }
    assert.deepEqual(errors, []); await p.context().close();
  };
  const km = (n) => sql`update travel.legs set fuel = jsonb_set(fuel, '{route_km}', ${sql.json(n)}) where id = 2001`;
  await sql`insert into travel.tips (id, client_id, lat, lon, place, type, note, status, rider_id) values (2099, gen_random_uuid(), ${P[0]}, ${P[1]}, 'Paulpietersburg', 'food', 'Best pie in town', 'new', 2)`;
  await words("Notes and tips about this day", "4-both");
  await km(300); await words("Tips about this day");
  await sql`delete from travel.tips where id = 2099`; await words(null);
  await km(105); await words("Notes about this day");

  // A long day opens too far out for small roads and says so; a small phone doesn't scroll either.
  ({ p, errors } = await open("/trips/2001/day/2002/map", 640, 360)); await hint(p).waitFor(); assert(!(await scrolls(p))); assert.deepEqual(errors, []); await p.context().close();
  // Outside our road data: no small roads, no words about them.
  ({ p, errors, roads } = await open("/trips/2001/day/2003/map")); await p.getByRole("region").waitFor(); await click(p, "Zoom in"); await click(p, "Zoom in"); await p.waitForTimeout(400);
  assert.equal(await legend(p).count() + await hint(p).count() + roads.length, 0); assert.deepEqual(errors, []); await p.context().close();
  // Odd addresses, and somebody without a login.
  const as = { headers: { cookie: `travel_rider=${TOKEN}` } }, status = async (u, o) => (await fetch(URL0 + u, { redirect: "manual", ...o })).status;
  for (const u of ["/api/roads/8/1/1", "/api/roads/13/1/1", "/api/roads/9/512/1", "/api/roads/9/-1/1", "/api/roads/9/x/1"]) assert.equal(await status(u, as), 400, u);
  assert.equal(await status("/api/roads/9/299/295", as), 200); assert.notEqual(await status("/api/roads/9/299/295"), 200); assert.equal(await status("/api/roads/9/299/295", { headers: { cookie: "travel_rider=nobody" } }), 307);
  // For the pictures only: a guest farm that just our own list has (its search is tested in test/search.mjs).
  if (SHOTS) {
    ({ p, shot } = await open("/trips/2001/day/2001/change?do=via"));
    await p.getByPlaceholder("Town, suburb, farm or camp site").first().fill("Wandersheim"); await p.getByRole("button", { name: "Find", exact: true }).first().click();
    await p.getByText("near Lüneburg").waitFor({ timeout: 40000 }); await shot("3-search");
  }
  console.log("The day's map on a full screen is fine");
} finally { await browser.close(); await sql.end(); }
process.exit(0);
