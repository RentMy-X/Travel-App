/*
 * The map of the whole trip (Jesse, Dec 30): the button on the trip's first page, every overnight stop on the map, names that don't cover each
 * other, no scrolling, and a busy sign while it loads. Built app, throwaway database, phone-sized browser:  node test/tripmap.mjs
 * SHOTS=folder: real roads and map pictures, and pictures of the screens.
 */
import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { promisify } from "node:util";
import postgres from "postgres";
import { seed } from "./seed.mjs";

const SHOTS_ = !!process.env.SHOTS, NAME = SHOTS_ ? "tripmapshots" : "tripmap", PORT = SHOTS_ ? 3232 : 3231, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS, get = promisify(execFile);
const TOKEN = createHash("sha256").update("tripmap").digest("base64url");
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (2, 'Test', false, 'done', now())`;
await sql`insert into travel.agreements (rider_id, version, wording) values (2, 999, 'For the test')`;
await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(TOKEN).digest("hex")}, 2, (now() + interval '2 hours')::date)`;
await seed(sql, 2, 2000, "T");

await sql`delete from travel.tips where rider_id = 2`; await sql`update travel.trips set family_id = null, version = 1 where id = 2003`;

const add = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const TOWNS = { Linden: [-26.14, 28.0], Vryburg: [-26.9566, 24.7284], Upington: [-28.4541, 21.2421], Nieuwoudtville: [-31.3767, 19.1123], Britstown: [-30.5867, 23.5068], Cradock: [-32.1642, 25.6192], Hogsback: [-32.5953, 26.9311], "Aliwal North": [-30.6936, 26.7089], Clarens: [-28.5152, 28.4214] };
/** Trip `id`: towns with the nights spent there; the last one ends the trip. */
async function trip(id, name, from, stops, noRoad = -1) {
  await sql`delete from travel.legs where trip_id = ${id}`; await sql`delete from travel.stays where trip_id = ${id}`;
  let day = from, a = stops[0];
  const roads = SHOTS ? await Promise.all(stops.slice(1).map(async (b, i) => {
    const p = [stops[i], b].map((s) => `${s.at[1]},${s.at[0]}`).join(";");
    const r = JSON.parse((await get("curl", ["-sf", "-m", "25", `https://router.project-osrm.org/route/v1/driving/${p}?overview=full&geometries=geojson`], { maxBuffer: 1e8 })).stdout).routes[0];
    return { km: Math.round(r.distance / 1000), line: r.geometry.coordinates.map(([x, y]) => [y, x]) };
  })) : stops.slice(1).map((b, i) => ({ km: 300, line: [stops[i].at, b.at] }));
  for (const [i, b] of stops.slice(1).entries()) {
    const P = (s) => sql.json({ name: s.name, lat: s.at[0], lon: s.at[1] }), last = i === stops.length - 2;
    const fuel = i === noRoad ? null : sql.json({ route_km: roads[i].km, ride_min: roads[i].km * 0.75, line: roads[i].line, stops: [], max_km: 300, refuel_km: 250, final_gap_km: 100, dest_fuel: true, start_used: 0, warnings: [], closer_km: 0, side: [], vehicle: "T-Bike", surface: { v: 1, sig: "", gravel: [], unknown: [], told: [] } });
    await sql`insert into travel.legs (trip_id, seq, day, mode, vehicle_id, from_place, to_place, via, fuel, fuel_at, rider_id) values (${id}, ${i}, ${day}, 'motorcycle', 2001, ${P(a)}, ${P(b)}, '[]', ${fuel}, ${fuel && sql`now()`}, 2)`;
    const out = add(day, b.nights ?? 1);
    if (!last) await sql`insert into travel.stays (trip_id, seq, place, check_in, check_out, rider_id) values (${id}, ${i}, ${P(b)}, ${day}, ${out}, 2)`;
    if (!last) day = out;
    a = b;
  }
  await sql`update travel.trips set name = ${name}, direction = 'circular', start_date = ${from}, end_date = ${day} where id = ${id}`;
}
const T = (name, nights) => ({ name, at: TOWNS[name], nights });
await trip(2001, "Nieuwoudtville – Hogsback – Clarens", "2026-12-27", [T("Linden"), T("Vryburg"), T("Upington"), T("Nieuwoudtville", 2), T("Britstown"), T("Cradock"), T("Hogsback"), T("Aliwal North"), T("Clarens", 2), T("Linden")]);
// A long one, 40 nights in a grid close together, and back through a town it slept in; one day has no road yet.
const many = Array.from({ length: 40 }, (_, i) => ({ name: `Town number ${i + 1}`, at: [-24 - Math.floor(i / 5) * 1.1, 20 + (Math.floor(i / 5) % 2 ? 4 - (i % 5) : i % 5) * 1.6] }));
if (!SHOTS) await trip(2003, "Long trip <b>x</b>", "2100-01-01", [T("Linden"), ...many, many[20], T("Clarens")], 3);

const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const { chromium } = createRequire("/")("playwright");
const browser = await chromium.launch();
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
async function open(path, height = 844, width = 390) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addCookies([{ name: "travel_rider", value: TOKEN, domain: "localhost", path: "/" }]);
  await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
  ctx.setDefaultTimeout(10000);
  const p = await ctx.newPage(), errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/api/tile/**", async (r) => {
    const [z, x, y] = r.request().url().split("/api/tile/")[1].split("/").map((v) => parseInt(v, 10));
    if (!SHOTS) { await new Promise((ok) => setTimeout(ok, 700)); return r.fulfill({ contentType: "image/png", body: PIXEL }).catch(() => {}); }
    try { return await r.fulfill({ contentType: "image/png", body: (await get("curl", ["-sf", "-m", "20", "-A", "travel-planner-test/1.0", `https://tile.openstreetmap.org/${z}/${x}/${y}.png`], { encoding: "buffer" })).stdout }); } catch { return r.abort().catch(() => {}); }
  });
  await p.goto(URL0 + path);
  return { p, errors, shot: async (n) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(2500); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
}
const labels = (p) => p.evaluate(() => [...document.querySelectorAll(".leaflet-marker-pane > div:not(.leaflet-marker-icon)")].filter((e) => e.style.visibility === "visible").map((e) => { const r = e.getBoundingClientRect(); return { text: e.innerText, x: r.x, y: r.y, w: r.width, h: r.height }; }));
const busy = (p) => p.getByText("Loading the map…");
async function check(p, height, width = 390) {
  await p.locator(".leaflet-marker-icon").first().waitFor();
  await busy(p).waitFor({ state: "hidden", timeout: 25000 });
  const l = await labels(p);
  for (const [i, a] of l.entries()) {
    assert(a.x >= 0 && a.x + a.w <= width && a.y >= 0 && a.y + a.h <= height - 68, `"${a.text}" is off the map`);
    for (const b of l.slice(i + 1)) assert(!(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y), `"${a.text}" covers "${b.text}" ${JSON.stringify([a, b])}`);
  }
  assert(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight), "The map screen scrolls");
  return l.map((x) => x.text.replace(/\s+/g, " "));
}
try {
  const a = await open("/trips/2001");
  await a.shot("button");
  await a.p.getByRole("link", { name: "See the whole trip on a map" }).click();
  await a.p.waitForURL("**/trips/2001/map");
  if (!SHOTS) await busy(a.p).waitFor();
  const seen = await check(a.p, 844);
  assert.equal(await a.p.locator(".leaflet-marker-icon").count(), 9, "8 overnight stops and the start");
  console.log(seen);
  for (const t of ["Vryburg", "Upington", "Nieuwoudtville", "Britstown", "Cradock", "Hogsback", "Aliwal North", "Clarens", "Linden"]) assert(seen.some((s) => s.includes(t)), `${t} has no name on the map`);
  assert(seen.some((s) => /^Nieuwoudtville 29 Dec, 2 nights$/.test(s)));
  await a.shot("map");
  await a.p.locator('.leaflet-marker-icon[title="Britstown"]').click();
  assert.match(await a.p.locator(".leaflet-popup-content").innerText(), /Britstown\s+31 Dec/);
  await a.p.getByRole("link", { name: "Back" }).click();
  await a.p.waitForURL("**/trips/2001");
  assert.deepEqual(a.errors, []);
  if (!SHOTS) {
    for (const [h, w] of [[844, 390], [568, 320], [390, 844]]) {
      const b = await open("/trips/2003/map", h, w), some = await check(b.p, h, w);
      assert.equal(await b.p.locator(".leaflet-marker-icon").count(), 42, "40 towns (one slept in twice), start and finish");
      for (let i = 0; i < 3; i++) { await b.p.locator(".leaflet-control-zoom-in").click(); await b.p.waitForTimeout(600); }
      await check(b.p, h, w);
      assert.deepEqual(b.errors, []);
      console.log(`Long trip on ${w} x ${h}: ${some.length} names at first`);
    }
    const c = await open("/trips/2003/map"); await busy(c.p).waitFor({ state: "hidden" });
    await c.p.locator('.leaflet-marker-icon[title="Town number 21"]').click();
    assert.match(await c.p.locator(".leaflet-popup-content").innerText(), /Day 21\s+Day 41/);
  }
  console.log("Whole-trip map: all good.");
} finally { await browser.close(); await sql.end(); server.kill(); }
process.exit(0);
