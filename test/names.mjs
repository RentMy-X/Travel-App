/*
 * The app's own town names (src/lib/names.ts OWN_NAMES, src/lib/savedNames.ts): in names from the map, in searches and in saved trips.
 * Runs against the built app (npm run build) and a throwaway database (test/db.sh):  node --experimental-strip-types test/names.mjs
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { familiar, otherName, parseOwn } from "../src/lib/names.ts";
import { seed, snapshot } from "./seed.mjs";

const MAP = "Robert Sobukwe Town", OWN = "Graaff-Reinet";
for (const t of [`${MAP}, Eastern Cape, South Africa`, `near ${MAP}`, `22 km from ${MAP}`, `Drostdy, Hotel, ${MAP}, Eastern Cape`]) assert.equal(familiar(t), t.replace(MAP, OWN));
assert.equal(familiar("Dr Beyers Naudé"), OWN);
assert.equal(familiar("Aberdeen, Dr Beyers Naudé"), "Aberdeen, Dr Beyers Naudé");
assert.equal(familiar("Gqeberha, Eastern Cape"), "Port Elizabeth (Gqeberha), Eastern Cape");
for (const q of ["Graaff-Reinet", "graaff reinet", "GRAAFF"]) assert.equal(otherName(q), MAP);
for (const q of [MAP, "robert sobukwe"]) assert.equal(otherName(q), OWN);
for (const q of ["Grahamstown", "Robertson", "Graa", "George"]) assert.equal(otherName(q), null);
assert.deepEqual(parseOwn(JSON.stringify({ a: [{ name: MAP, n: 1 }] })), { a: [{ name: OWN, n: 1 }] });

const PORT = 3213, PG = "127.0.0.1:5544";
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", "names");
const sql = postgres(`postgres://postgres@${PG}/names`, { onnotice() {} });
const token = (n) => createHash("sha256").update(`names ${n}`).digest("base64url"), hash = (t) => createHash("sha256").update(t).digest("hex");
for (const id of [2, 3]) {
  await sql`insert into travel.riders (id, name, email, password, welcome, joined_at) values (${id}, ${`R${id}`}, ${`r${id}@example.com`}, 'x', 'done', now())`;
  await sql`insert into travel.sessions (token, rider_id, seen_on) values (${hash(token(id))}, ${id}, (now() + interval '2 hours')::date)`;
  await seed(sql, id, id * 1000, `R${id}`);
  // Trips saved with the map's name: everywhere the seed says "Middle".
  const old = `R${id}-Middle`;
  for (const [t, cols] of [["legs", ["from_place", "to_place", "via", "fuel"]], ["stays", ["place"]], ["trip_undo", ["before"]]])
    for (const c of cols) await sql`update ${sql(`travel.${t}`)} set ${sql(c)} = replace(replace(${sql(c)}::text, ${old}, ${MAP}), ${`R${id}-Fuel`}, ${`near ${MAP}`})::jsonb where rider_id = ${id}`;
  await sql`update travel.weather_days set place = ${MAP} where rider_id = ${id}`;
  await sql`update travel.skipped_stations set label = ${`Shell · near ${MAP}`} where rider_id = ${id}`;
  await sql`update travel.tips set place = ${`near ${MAP}`} where rider_id = ${id}`;
  await sql`update travel.legs set route_choice = 'short', route_for = concat_ws('|', from_place->>'name', via::text, to_place->>'name') where rider_id = ${id}`;
}
// "Undo" on the first trip is still possible, on the others not: the same text as in undoTowns.ts.
const query = /select jsonb_build_array\([\s\S]*? as s\n/.exec(readFileSync("src/lib/undoTowns.ts", "utf8"))[0];
const sig = async (id) => hash((await sql.unsafe(`${query} from travel.trips t where t.id = ${id}`))[0].s);
await sql`update travel.trip_undo set sig = ${await sig(2001)} where trip_id = 2001`;
const before = await snapshot(sql, 2), other = JSON.stringify(await snapshot(sql, 3));

const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/names`, APP_PASSCODE: "x", GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`http://localhost:${PORT}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }
const get = async (url) => { const r = await fetch(`http://localhost:${PORT}${url}`, { headers: { cookie: `travel_rider=${token(2)}` } }); assert.equal(r.status, 200, url); return r.text(); };
// Two screens at once, as when the app opens.
const [home, trip] = await Promise.all([get("/"), get("/trips/2001")]);
for (const [url, text] of [["/", home], ["/trips/2001", trip], ...(await Promise.all(["/trips/2001/day/2001", "/trips/new", "/tips", "/settings/skipped", "/api/alerts", "/api/tips"].map(async (u) => [u, await get(u)])))]) {
  assert(!text.includes(MAP), `${url} still shows ${MAP}`);
  if (!["/", "/tips"].includes(url)) assert(text.includes(OWN), `${url} doesn't show ${OWN}`);
}
const after = await snapshot(sql, 2);
for (const t of Object.keys(before)) {
  if (t === "trip_items") continue; // opening a trip brings its packing list up to date
  const want = before[t].map((r) => (t === "tips" ? r : r.replaceAll(MAP, OWN)));
  const plain = (rows) => rows.map((r) => (t === "trip_undo" ? r.replace(/"sig": ?"[^"]*"/, "") : r)).sort();
  assert.deepEqual(plain(after[t]), plain(want), `${t}: more changed than the name`);
}
assert.equal((await sql`select sig from travel.trip_undo where trip_id = 2001`)[0].sig, await sig(2001), "Undo is lost");
assert.equal((await sql`select sig from travel.trip_undo where trip_id = 2002`)[0].sig, "R2-sig");
assert.equal((await sql`select count(*)::int as n from travel.legs where rider_id = 2 and route_for is distinct from concat_ws('|', from_place->>'name', via::text, to_place->>'name')`)[0].n, 0, "a road choice is lost");
assert.equal(JSON.stringify(await snapshot(sql, 3)), other, "another rider's trips changed");
console.log("names: all good");
await sql.end(); process.exit(0);
