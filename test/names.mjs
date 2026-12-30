/*
 * Our own names for towns (src/lib/names.ts, townNames.ts, savedNames.ts and the admin's list): in names from the map, in searches and in
 * saved trips. Runs against the built app (npm run build) and a throwaway database (test/db.sh):  npm run test:names
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import postgres from "postgres";
import { actionIds } from "./actionIds.mjs";
import { seed, snapshot } from "./seed.mjs";

// The names, without the app. Node wants file extensions, so a copy with the list put in.
const src = readFileSync("src/lib/names.ts", "utf8").replace(/^import .*startNames";/m, readFileSync("src/lib/startNames.ts", "utf8").replace(/^import .*$/m, "").replace("export ", ""));
const copy = `/tmp/names-${process.pid}.mts`; writeFileSync(copy, src);
const { familiar, renameText, searchesFor, setTownList, townList } = await import(copy);
const START = townList().names;
const GR = { lat: -32.25, lon: 24.53 }, PE = { lat: -33.96, lon: 25.6 }, IRELAND = { lat: 54.6, lon: -5.93 }, BELFAST = { lat: -25.69, lon: 30.04 };
const NEW = "Robert Sobukwe Town (Graaff-Reinet)";
for (const n of ["Robert Sobukwe Town", "Graaff-Reinet", "Graaff-Reinet (Dr Beyers Naudé)", "Dr Beyers Naudé", NEW]) assert.equal(familiar(n, GR), NEW, n);
assert.equal(familiar("Port Elizabeth (Gqeberha), Eastern Cape", PE), "Gqeberha (Port Elizabeth), Eastern Cape");
assert.equal(familiar("Port Elizabeth (Gqeberha)"), "Gqeberha (Port Elizabeth)");
assert.equal(familiar("near Robert Sobukwe Town (12 km)", GR), `near ${NEW} (12 km)`);
assert.equal(familiar("Shell · 22 km from Graaff-Reinet", GR), `Shell · 22 km from ${NEW}`);
assert.equal(familiar("Drostdy, Hotel, Graaff-Reinet, Eastern Cape", GR), `Drostdy, Hotel, ${NEW}, Eastern Cape`);
assert.equal(familiar("Aberdeen, Dr Beyers Naudé", { lat: -32.48, lon: 24.06 }), "Xamdeboo (Aberdeen), Dr Beyers Naudé");
assert.equal(familiar("Aberdeen", { lat: 57.15, lon: -2.1 }), "Aberdeen"); assert.equal(familiar("East London, Eastern Cape", { lat: -33.015, lon: 27.912 }), "KuGompo City (East London), Eastern Cape");
assert.equal(familiar("Bishop Limba", { lat: -32.303, lon: 24.547 }), "Bishop Limba (Adendorp)"); assert.equal(familiar("Morgan Bay", { lat: -32.71, lon: 28.34 }), "Gxarha (Morgan's Bay)");
assert.equal(familiar("Belfast", IRELAND), "Belfast"); assert.equal(familiar("Belfast"), "Belfast");
assert.equal(familiar("Belfast, Emakhazeni, Mpumalanga", BELFAST), "eMakhazeni (Belfast), Mpumalanga");
assert.equal(renameText("No fuel after Port Elizabeth (Gqeberha), then Port Elizabeth-Noord", [PE]), "No fuel after Gqeberha (Port Elizabeth), then Port Elizabeth-Noord");
assert.deepEqual(searchesFor("graaff reinet"), ["graaff reinet", "Robert Sobukwe Town"]);
assert.deepEqual(searchesFor("robert sobukwe"), ["robert sobukwe", "Graaff-Reinet"]);
assert.deepEqual(searchesFor(NEW), ["Robert Sobukwe Town", "Graaff-Reinet"]);
assert.deepEqual(searchesFor("Port Elizabeth"), ["Port Elizabeth", "Gqeberha"]);
assert.deepEqual(searchesFor("Clarens"), ["Clarens"]);
for (const t of START) for (const n of [t.map, t.name, t.old, `${t.old} (${t.name})`]) assert.equal(familiar(familiar(n, t), t), `${t.name} (${t.old})`);
setTownList(1, [{ ...START[1], off: true }]); assert.equal(familiar("Gqeberha (Port Elizabeth)", PE), "Gqeberha");

// A village beside a town with fuel is not offered for the night (Bishop Limba, 6 km from Graaff-Reinet).
const body = readFileSync("src/lib/cities.ts", "utf8").match(/export function withoutNeighbours[\s\S]*?\n}\n/)[0];
const copy2 = `/tmp/beside-${process.pid}.mts`;
writeFileSync(copy2, `type City = { name: string; lat: number; lon: number }; const BESIDE_KM = 10;
const haversineKm = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos(a[0] * Math.PI / 180)) * 111.2;\n${body}`);
const { withoutNeighbours } = await import(copy2);
const graaff = { name: "Graaff-Reinet", ...GR, big: true }, limba = { name: "Bishop Limba", lat: -32.303, lon: 24.547, big: false }, xam = { name: "Xamdeboo", lat: -32.48, lon: 24.06, big: true };
const offered = (towns, fuel) => withoutNeighbours(towns, fuel, 3).map((t) => t.name);
const pump = [-32.255, 24.535], south = [-32.274, 24.537], own = [-32.303, 24.548];
assert.deepEqual(offered([limba, graaff, xam], [pump]), ["Graaff-Reinet", "Xamdeboo"]);
assert.deepEqual(offered([{ ...limba, big: true }, graaff], [pump, south]), ["Graaff-Reinet"]); // the map calls it a town, and a station lies between the two
assert.deepEqual(offered([{ ...limba, big: true }, graaff], [pump, own]), ["Bishop Limba", "Graaff-Reinet"]); // two real towns
assert.deepEqual(offered([limba, graaff], []), ["Bishop Limba", "Graaff-Reinet"]); // no fuel in the town: both stay
assert.deepEqual(offered([limba, xam], [own]), ["Bishop Limba", "Xamdeboo"]);

const PORT = 3213, PG = "127.0.0.1:5544";
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", "names");
const sql = postgres(`postgres://postgres@${PG}/names`, { onnotice() {} });
const inDb = (await sql`select map_name as map, name, old_name as old, lat, lon, also from travel.town_names order by id`).map(({ also, ...r }) => ({ ...r, ...(also.length ? { also } : {}) }));
assert.deepEqual(inDb, START.map((t) => ({ ...t })), "the list in the code isn't the one in the database");
// More towns came later (0031): what an admin had added or taken off by then stays, and running it again adds nothing.
const more = readFileSync("db/0031_more_town_names.sql", "utf8");
await sql.unsafe(more.replace(/^(begin|commit);$/gm, ""));
assert.equal((await sql`select count(*)::int as n from travel.town_names`)[0].n, START.length, "0031 adds towns twice");
await sql`create table travel.keep as select * from travel.town_names`;
await sql`delete from travel.town_names where name = 'Bishop Limba'`;
await sql`insert into travel.town_names (map_name, name, old_name, lat, lon) values ('Bishop Limba', 'Bishop Lima', 'Arendorp', -32.3031, 24.5472)`;
await sql`update travel.town_names set active = false where name = 'Nxuba'`;
await sql.unsafe(more.replace(/^(begin|commit);$/gm, ""));
assert.deepEqual((await sql`select name from travel.town_names where abs(lat + 32.3) < 0.02 and abs(lon - 24.55) < 0.02`).map((r) => r.name), ["Bishop Lima"], "0031 clashes with the admin's own entry");
assert.equal((await sql`select count(*)::int as n from travel.town_names`)[0].n, START.length);
await sql`truncate travel.town_names`; await sql`insert into travel.town_names select * from travel.keep`; await sql`drop table travel.keep`;
const token = (n) => createHash("sha256").update(`names ${n}`).digest("base64url"), hash = (t) => createHash("sha256").update(t).digest("hex");
const SAVED = "Graaff-Reinet (Dr Beyers Naudé)"; // as trips were saved before Dec 28
for (const id of [2, 3, 4]) {
  await sql`insert into travel.riders (id, name, email, password, is_admin, welcome, joined_at) values (${id}, ${`R${id}`}, ${`r${id}@example.com`}, 'x', ${id === 4}, 'done', now())`;
  await sql`insert into travel.agreements (rider_id, version, wording) values (${id}, 999, 'For the test'), (${id}, -1, 'For the test')`;
  await sql`insert into travel.sessions (token, rider_id, seen_on) values (${hash(token(id))}, ${id}, (now() + interval '2 hours')::date)`;
  await seed(sql, id, id * 1000, `R${id}`);
  // Everywhere the seed says "Middle" is Graaff-Reinet here, also in what the app wrote about a day.
  const old = `R${id}-Middle`;
  for (const [t, cols] of [["legs", ["from_place", "to_place", "via", "fuel"]], ["stays", ["place"]], ["trip_undo", ["before"]]])
    for (const c of cols) await sql`update ${sql(`travel.${t}`)} set ${sql(c)} = replace(replace(${sql(c)}::text, ${old}, ${SAVED}), '"lat": -28.23, "lon": 28.42', ${`"lat": ${GR.lat}, "lon": ${GR.lon}`})::jsonb where rider_id = ${id}`;
  await sql`update travel.legs set fuel = jsonb_set(fuel, '{warnings}', ${sql.json([`No fuel after ${SAVED}.`])}) where rider_id = ${id} and seq = 0`;
  await sql`update travel.weather_days set place = ${SAVED} where rider_id = ${id}`;
  await sql`update travel.skipped_stations set lat = ${GR.lat}, lon = ${GR.lon}, label = ${`Shell · near ${SAVED}`} where rider_id = ${id}`;
  await sql`update travel.tips set lat = ${GR.lat}, lon = ${GR.lon}, place = ${`near ${SAVED}`} where rider_id = ${id}`;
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
  assert(!text.includes(SAVED), `${url} still shows ${SAVED}`);
  if (!["/", "/tips"].includes(url)) assert(text.includes(NEW), `${url} doesn't show ${NEW}`);
}
const after = await snapshot(sql, 2);
for (const t of Object.keys(before)) {
  if (t === "trip_items" || t === "settings") continue; // opening a trip brings its packing list up to date; the version of the names is a setting
  const want = before[t].map((r) => (t === "tips" ? r : r.replaceAll(SAVED, NEW)));
  const plain = (rows) => rows.map((r) => (t === "trip_undo" ? r.replace(/"sig": ?"[^"]*"/, "") : r)).sort();
  assert.deepEqual(plain(after[t]), plain(want), `${t}: more changed than the name`);
}
assert.equal((await sql`select sig from travel.trip_undo where trip_id = 2001`)[0].sig, await sig(2001), "Undo is lost");
assert.equal((await sql`select sig from travel.trip_undo where trip_id = 2002`)[0].sig, "R2-sig");
assert.equal((await sql`select count(*)::int as n from travel.legs where rider_id = 2 and route_for is distinct from concat_ws('|', from_place->>'name', via::text, to_place->>'name')`)[0].n, 0, "a road choice is lost");
assert.equal(JSON.stringify(await snapshot(sql, 3)), other, "another rider's trips changed");

// The admin changes a name, swaps the names, and takes the town off the list: the rider's saved trips follow each time, and Undo stays.
const ids = actionIds();
const act = async (name, args) => {
  const r = await fetch(`http://localhost:${PORT}/admin/names/1`, { method: "POST", body: JSON.stringify(args), headers: { cookie: `travel_rider=${token(4)}`, "next-action": ids[name], accept: "text/x-component", "content-type": "text/plain;charset=UTF-8", origin: `http://localhost:${PORT}` } });
  return /^1:\{"error":"([^"]*)"/m.exec(await r.text())?.[1] ?? null;
};
const leg = async () => (await sql`select from_place->>'name' as a, to_place->>'name' as b, fuel->'warnings'->>0 as w from travel.legs where id = 2001`)[0];
const shows = async (name) => {
  assert((await get("/trips/2001")).includes(name), `the trip doesn't show ${name}`);
  assert.deepEqual({ ...(await leg()) }, { a: "R2-Start", b: name, w: `No fuel after ${name}.` });
  assert.equal((await sql`select sig from travel.trip_undo where trip_id = 2001`)[0].sig, await sig(2001), `Undo is lost at ${name}`);
};
assert.equal(await act("saveTownName", [1, null, "Sobukwe", "Graaff-Reinet"]), null); await shows("Sobukwe (Graaff-Reinet)");
assert.equal(await act("saveTownName", [1, null, "Graaff-Reinet", "Sobukwe"]), null); await shows("Graaff-Reinet (Sobukwe)");
assert.equal(await act("saveTownName", [1, null, "Graaff-Reinet", ""]), null); await shows("Graaff-Reinet");
assert.equal(await act("removeTownName", [1]), null); await shows("Robert Sobukwe Town");
// Put on the list again: the same row, not a second one.
const add = { map: "Robert Sobukwe Town", ...GR };
assert.equal(await act("saveTownName", [0, add, "Robert Sobukwe Town", "Graaff-Reinet"]), null); await shows(NEW);
assert.match(await act("saveTownName", [0, add, "Something", "Graaff-Reinet"]), /already on the list/);
assert.match(await act("saveTownName", [0, { map: NEW, ...GR }, "Something", NEW]), /already on the list/);
for (const n of ["", "A, B", "=SUM(A1)", "X (Y)"]) assert(await act("saveTownName", [1, null, n, ""]), `"${n}" is accepted`);
assert.equal((await sql`select count(*)::int as n from travel.town_names`)[0].n, START.length);

// A database without the list yet (the app goes live first): the list in the code counts.
await sql`drop table travel.town_names`;
assert.equal((await get("/trips/2001")).includes(NEW), true);
console.log("names: all good");
await sql.end(); process.exit(0);
