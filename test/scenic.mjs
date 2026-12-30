/*
 * Scenic roads on slow trips (src/lib/scenicRoads.ts), against the built app (npm run build), a throwaway database and a made-up map service
 * (test/maps.mjs):  npm run test:scenic   SHOTS=folder: also saves pictures of the screens.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import postgres from "postgres";
import { actionIds } from "./actionIds.mjs";

const NAME = "scenic", PORT = 3216, PG = "127.0.0.1:5544", SHOTS = process.env.SHOTS, bad = [];
let checks = 0;
const ok = (yes, what) => { checks++; if (!yes) { bad.push(what); console.log("  FAIL", what); } };
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
const token = (n) => createHash("sha256").update(`token ${n}`).digest("base64url"), scramble = (t) => createHash("sha256").update(t).digest("hex");
const RIDER = 2, OTHER = 3;
for (const [id, name] of [[RIDER, "Thabo Example"], [OTHER, "Piet Example"]]) {
  await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (${id}, ${name}, false, 'done', now())`;
  await sql`insert into travel.agreements (rider_id, version, wording) values (${id}, 999, 'For the test'), (${id}, -1, 'For the test')`;
  await sql`insert into travel.sessions (token, rider_id, seen_on) values (${scramble(token(id))}, ${id}, current_date)`;
}
await sql`insert into travel.vehicles (id, name, kind, refuel_km, max_km, max_day_km, icon, icon_color, rider_id) values (100, 'Honda CB500X', 'motorcycle', 300, 380, 600, 'adventure', 'blue', ${RIDER})`;

const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, NODE_OPTIONS: `--import ${process.cwd()}/test/maps.mjs`, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_API_KEY: "test" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`http://localhost:${PORT}/api/health`)).ok) break; } catch { /* not yet */ } if (i > 80) throw new Error("The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }
const get = async (who, url, init = {}) => { const r = await fetch(`http://localhost:${PORT}${url}`, { redirect: "manual", ...init, headers: { cookie: `travel_rider=${token(who)}`, ...init.headers } }); return { status: r.status, text: (await r.text()).replaceAll("<!-- -->", "").replaceAll("&#x27;", "'") }; };
const ids = actionIds();
const act = (who, name, args, url = "/") => get(who, url, { method: "POST", body: JSON.stringify(args), headers: { "content-type": "text/plain;charset=UTF-8", "next-action": ids[name], accept: "text/x-component", origin: `http://localhost:${PORT}` } });
/** One of the planners, part after part, as the screen asks for them. */
const plan = async (who, url, body = {}) => { for (let i = 0; i < 20; i++) { const r = await get(who, url, { method: "POST", body: JSON.stringify(body) }), j = JSON.parse(r.text); if (!j.more) return { status: r.status, ...j }; } throw new Error("Never done"); };

const P = (name, lat, lon) => ({ name, lat, lon });
const FLORENCE = P("Florence, Italy", 43.7696, 11.2558), ROME = P("Rome, Italy", 41.9028, 12.4964), CAPE = P("Cape Town, South Africa", -33.9249, 18.4241), GQ = P("Gqeberha (Port Elizabeth), South Africa", -33.9608, 25.6022);
let next = 101;
/** A new trip, before the app has chosen its towns. `nights`: at the destination, and back again. */
async function trip(from, to, { pace = null, own = null, start = "2099-01-01", nights = 0, road = null, via = [] } = {}) {
  const id = next++, day = (n) => new Date(Date.parse(start) + n * 864e5).toISOString().slice(0, 10);
  await sql`insert into travel.trips (id, name, kind, direction, mode, start_date, end_date, status, pace, own_km, road_pref, suggest_stops, new_list, rider_id)
    values (${id}, ${`${from.name.split(",")[0]} to ${to.name.split(/[ ,]/)[0]}`}, 'Leisure', ${nights ? "return" : "oneway"}, 'motorcycle', ${start}, ${day(nights)}, 'planning', ${pace}, ${own}, ${road}, true, true, ${RIDER})`;
  await sql`insert into travel.legs (trip_id, seq, day, mode, vehicle_id, from_place, to_place, via, rider_id) values (${id}, 0, ${start}, 'motorcycle', 100, ${sql.json(from)}, ${sql.json(to)}, ${sql.json(via)}, ${RIDER})`;
  if (nights) {
    await sql`insert into travel.stays (trip_id, seq, place, check_in, check_out, added, rider_id) values (${id}, 0, ${sql.json(to)}, ${start}, ${day(nights)}, false, ${RIDER})`;
    await sql`insert into travel.legs (trip_id, seq, day, mode, vehicle_id, from_place, to_place, via, rider_id) values (${id}, 1, ${day(nights)}, 'motorcycle', 100, ${sql.json(to)}, ${sql.json(from)}, '[]', ${RIDER})`;
  }
  const r = await plan(RIDER, `/api/trips/${id}/stops`);
  ok(r.ok, `towns for trip ${id}: ${JSON.stringify(r)}`);
  return id;
}
const legs = (id) => sql`select id, seq, day::text as day, from_place, to_place, via, fuel from travel.legs where trip_id = ${id} order by seq`;
const state = async (id) => JSON.stringify([await sql`select day, from_place, to_place, via from travel.legs where trip_id = ${id} order by seq`, await sql`select place, check_in, check_out from travel.stays where trip_id = ${id} order by seq`, await sql`select start_date, end_date from travel.trips where id = ${id}`]);
const scenic = (ls) => ls.flatMap((l) => l.via.filter((v) => v.scenic).map((v) => v.name));
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lon - b.lon) * 111.2 * Math.cos((a.lat * Math.PI) / 180));
const long = (ls) => ls.reduce((s, l) => s + [l.from_place, ...l.via, l.to_place].slice(1).reduce((x, p, i) => x + km([l.from_place, ...l.via][i], p), 0), 0) * 1.2;
const show = (ls) => ls.map((l) => `${l.from_place.name} - ${l.to_place.name}${l.via.length ? ` via ${l.via.map((v) => v.name).join(", ")}` : ""}`).join(" | ");
const REAL = !!process.env.MAPS; // the lengths are only known for the made-up roads

let browser;
const shot = async (name, url, prep) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  browser ??= await createRequire("/")("playwright").chromium.launch();
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await p.context().addCookies([{ name: "travel_rider", value: token(RIDER), domain: "localhost", path: "/" }]);
  await p.addInitScript(() => sessionStorage.setItem("opened", "1"));
  await p.goto(`http://localhost:${PORT}${url}`); await p.waitForTimeout(1500);
  if (prep) { await prep(p); await p.waitForTimeout(700); }
  await p.setViewportSize({ width: 390, height: Math.max(844, await p.evaluate(() => document.body.scrollHeight)) }); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(600);
  await p.screenshot({ path: `${SHOTS}/${name}.png` });
  await p.context().close();
};

// ---------- Which trips get scenic roads ----------
const own = await trip(FLORENCE, ROME, { pace: "own", own: 100 }), slow = await trip(FLORENCE, ROME, { pace: "leisurely" });
const usual = await trip(FLORENCE, ROME, { pace: "longer" }), gravel = await trip(CAPE, GQ, { pace: "leisurely", road: "gravel" }), back = await trip(CAPE, GQ, { pace: "leisurely", start: "2028-03-01", nights: 9 });
let l = await legs(own); console.log("own:      ", show(l));
ok(scenic(l).length > 0, "no scenic road with an own maximum"); ok(l[0].from_place.ride?.km >= 0, "the trip doesn't know how much longer it is");
if (!REAL) ok(long(l) <= 1.2 * 1.2 * km(FLORENCE, ROME) + 5, `more than 20% longer: ${long(l)}`);
l = await legs(slow); console.log("leisurely:", show(l));
ok(scenic(l).length > 0, "no scenic road on a leisurely trip"); if (!REAL) ok(long(l) <= 1.25 * 1.2 * km(FLORENCE, ROME) + 5, `more than 25% longer: ${long(l)}`);
for (const [id, what] of [[usual, "longer days"], [gravel, "mostly gravel"]]) { l = await legs(id); ok(!scenic(l).length && !l.some((x) => x.from_place.ride), `scenic roads on a trip with ${what}`); }
l = await legs(back); console.log("return:   ", show(l));
let [t] = await sql`select start_date::text as s, end_date::text as e from travel.trips where id = ${back}`;
ok(t.s === "2028-03-01" && t.e === "2028-03-10", `a trip with dates got other ones: ${t.s} to ${t.e}`);
ok(l.every((x, i) => !i || x.from_place.name === l[i - 1].to_place.name), "the days don't follow each other");
for (const id of [own, slow, back]) for (const x of await legs(id)) ok(!x.via.some((v) => [x.from_place.name, x.to_place.name].includes(v.name)), "a day rides through the town it starts or ends in");

// ---------- The South African list (Jesse, Dec 28) ----------
const east = await trip(P("Ladybrand, South Africa", -29.1927, 27.4576), P("Harrismith, South Africa", -28.2728, 29.1295), { pace: "leisurely" });
l = await legs(east); console.log("Free State:", show(l)); ok(scenic(l).includes("Clarens") && scenic(l).includes("Golden Gate"), "not through Clarens and Golden Gate"); ok(!l.some((x) => x.to_place.name === "Golden Gate"), "a night in Golden Gate, which is no town");
const karoo = await trip(P("Oudtshoorn, South Africa", -33.5903, 22.2042), P("Beaufort West, South Africa", -32.3567, 22.583), { pace: "leisurely" });
l = await legs(karoo); ok(!scenic(l).includes("Klaarstroom"), "a scenic road through Meiringspoort, which is closed");

// ---------- The American list ----------
const PANGUITCH = P("Panguitch, Utah, USA", 37.823, -112.436), TORREY = P("Moab, Utah, USA", 38.573, -109.55), ESTES = P("Fort Collins, Colorado, USA", 40.585, -105.084), GRAND = P("Kremmling, Colorado, USA", 40.059, -106.389);
l = await legs(await trip(PANGUITCH, TORREY, { pace: "leisurely" })); console.log("Utah:     ", show(l)); ok(["Escalante", "Torrey"].some((n) => scenic(l).includes(n) || l.some((x) => x.to_place.name === n)), "not over Scenic Byway 12");
const pass = async (start) => { const x = await legs(await trip(ESTES, GRAND, { pace: "leisurely", start })); console.log(start, show(x)); return x.some((y) => [...y.via.filter((v) => v.scenic), y.to_place].some((p) => p.name === "Grand Lake")) && x.some((y) => [...y.via.filter((v) => v.scenic), y.to_place].some((p) => p.name === "Estes Park")); };
const seasons = [await pass("2028-07-10"), await pass("2028-01-10"), await pass("2100-01-01")]; console.log("Trail Ridge Road in July, in January, without dates:", seasons.join(", "));
if (!REAL) ok(seasons[0], "Trail Ridge Road isn't used in July"); else ok(!seasons[1] && !seasons[2], "Trail Ridge Road is used when it is closed"); // a straight line doesn't go over the pass

// ---------- The screens ----------
const box = "the app chose scenic roads and well-known towns";
let r = await get(RIDER, `/trips/${own}`); ok(r.text.includes(box) && r.text.includes("Take the direct road"), "the trip doesn't say that it takes scenic roads");
r = await get(RIDER, `/trips/${usual}`); ok(!r.text.includes(box), "an ordinary trip says that it takes scenic roads");
ok((await get(OTHER, `/trips/${own}`)).status !== 200 || !(await get(OTHER, `/trips/${own}`)).text.includes("Florence"), "another rider sees the trip");
l = await legs(own);
for (const id of [own, back]) for (const x of await legs(id)) { const f = await act(RIDER, "planLegFuel", [Number(x.id)]); ok(f.status === 200, "a day wasn't planned"); }
const first = l.find((x) => x.via.length), day = `/trips/${own}/day/${first.id}`;
r = await get(RIDER, day); ok(r.text.includes(`You ride through ${first.via[0].name}`) && r.text.includes("Take the direct road this day"), "the day doesn't say so");
await shot("trip-italy", `/trips/${own}`); await shot("day-italy", day); await shot("trip-south-africa", `/trips/${back}`);

// ---------- The direct road for one day ----------
await act(OTHER, "directDay", [Number(first.id)]); ok(scenic(await legs(own)).length === scenic(l).length, "another rider changed the day");
await act(RIDER, "directDay", [Number(first.id)]);
let after = await legs(own);
ok(!scenic(after.filter((x) => x.id === first.id)).length && scenic(after).length === scenic(l).length - scenic([first]).length, "the direct road for one day");
ok(after[0].from_place.ride?.km === null, "the trip still says how much longer it is");
r = await get(RIDER, `/trips/${own}`); ok(r.text.includes("The direct road is shorter."), "the trip's text after that");

// ---------- The direct road for the whole trip, and back ----------
for (const id of [slow, back]) {
  const before = await state(id), other = await plan(OTHER, `/api/trips/${id}/change`, { scenic: false });
  ok(other.status === 404 && (await state(id)) === before, "another rider changed the trip");
  let d = await plan(RIDER, `/api/trips/${id}/change`, { scenic: false });
  ok(d.ok, `the direct road: ${JSON.stringify(d)}`);
  l = await legs(id); console.log("direct:   ", show(l));
  ok(!l.some((x) => x.via.length) && l[0].from_place.ride === "direct", "the trip still takes scenic roads");
  r = await get(RIDER, `/trips/${id}?was=5&by=direct`); ok(r.text.includes("Your trip takes the direct road.") && r.text.includes("Go back to the scenic roads") && !r.text.includes(box), "the message after it");
  if (id === slow) await shot("direct-italy", `/trips/${id}?was=${d.was}&by=direct`);
  await act(RIDER, "undoNewTowns", [id], `/trips/${id}`); ok((await state(id)) === before, "going back to the scenic roads isn't the trip of before");
  // Once more, and then another pace: the rider chose the direct road, so it stays.
  d = await plan(RIDER, `/api/trips/${id}/change`, { scenic: false }); ok(d.ok, "the direct road once more");
  d = await plan(RIDER, `/api/trips/${id}/change`, { pace: "own", own: 90 }); if (d.ask) d = await plan(RIDER, `/api/trips/${id}/change`, { pace: "own", own: 90, grow: "later", plan: d.plan, sig: d.sig });
  ok(d.ok, `another pace: ${JSON.stringify(d).slice(0, 200)}`); ok(!scenic(await legs(id)).length, "scenic roads came back with another pace");
}
// A slower pace on an ordinary trip brings them.
let d = await plan(RIDER, `/api/trips/${usual}/change`, { pace: "own", own: 100 }); if (d.ask) d = await plan(RIDER, `/api/trips/${usual}/change`, { pace: "own", own: 100, grow: "later", plan: d.plan, sig: d.sig });
ok(d.ok && scenic(await legs(usual)).length > 0, `no scenic roads after choosing an own maximum: ${JSON.stringify(d).slice(0, 200)}`);

// ---------- The rider's own places stay ----------
const mine = P("Arezzo, Italy", 43.4633, 11.8796), viaTrip = await trip(FLORENCE, ROME, { pace: "own", own: 100, via: [mine] });
l = await legs(viaTrip); console.log("own place:", show(l));
ok(l.some((x) => x.via.some((v) => v.name === mine.name && !v.scenic) || x.to_place.name === mine.name), "the rider's own place is gone");
await plan(RIDER, `/api/trips/${viaTrip}/change`, { scenic: false }); l = await legs(viaTrip);
ok(l.some((x) => x.via.some((v) => v.name === mine.name)) && !scenic(l).length, "the direct road left out the rider's own place");

await browser?.close(); await sql.end();
console.log(bad.length ? `${bad.length} of ${checks} checks failed` : `All ${checks} checks passed`);
process.exit(bad.length ? 1 : 0);
