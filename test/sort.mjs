/*
 * Sorting My Trips, against the built app (npm run build) and a throwaway database, in a phone-sized browser. SHOTS=folder: also saves pictures.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import postgres from "postgres";

const NAME = "sort", PORT = 3216, PG = "127.0.0.1:5544", SHOTS = process.env.SHOTS, bad = [];
let checks = 0;
const ok = (yes, what) => { checks++; if (!yes) { bad.push(what); console.log("  FAIL", what); } };
// Everything a rider changes on a trip counts for "Recently edited": an action that checks with owns() instead of edits() has to be named here.
const QUIET = "copyTrip resetTrip removeTripFamily deleteTripVersion deleteTrip removeTrip refreshWeather nextDayTank planLegFuel fuelContext repairStopNames balanceTowns townFit".split(" ");
for (const [, name, body] of readFileSync("src/app/actions.ts", "utf8").matchAll(/^export async function (\w+)([\s\S]*?)^}/gm))
  ok(/owns\("(trips|legs|stays|trip_items|trip_checks)"/.test(body) === QUIET.includes(name), `${name}: is it an edit by the rider? Use edits() for that, or add it to QUIET`);
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
const token = (n) => createHash("sha256").update(`token ${n}`).digest("base64url"), scramble = (t) => createHash("sha256").update(t).digest("hex");
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
for (const id of [2, 3]) {
  await sql`insert into travel.riders (id, name, welcome, joined_at) values (${id}, 'Thabo Example', 'done', now())`;
  await sql`insert into travel.agreements (rider_id, version, wording) values (${id}, 999, 'For the test'), (${id}, -1, 'For the test')`;
  await sql`insert into travel.sessions (token, rider_id, seen_on) values (${scramble(token(id))}, ${id}, current_date)`;
}
await sql`insert into travel.vehicles (id, name, kind, refuel_km, max_km, max_day_km, icon, icon_color, rider_id) values (2001, 'Honda CB500X', 'motorcycle', 250, 300, 450, 'adventure', 'orange', 2)`;
const P = (name, lat, lon) => ({ name, lat, lon });
const LINDEN = P("Linden", -26.14, 28);
/** `start`: days from today, or null for no dates. `km`: of the two rides, null: no route yet. `made`: days ago. */
async function trip(id, name, start, length, far, km, made, family = null, version = 1) {
  const s = start === null ? "2100-01-01" : day(start), at = (n) => new Date(Date.parse(s) + n * 864e5).toISOString().slice(0, 10), e = at(length - 1);
  await sql`insert into travel.trips (id, name, kind, direction, mode, start_date, end_date, status, family_id, version, new_list, created_at, rider_id)
    values (${id}, ${name}, 'Leisure', 'return', 'motorcycle', ${s}, ${e}, 'planning', ${family}, ${version}, true, now() - ${made} * interval '1 day', 2)`;
  for (const [i, [a, b, d]] of [[LINDEN, far, s], [far, LINDEN, e]].entries())
    await sql`insert into travel.legs (trip_id, seq, day, mode, vehicle_id, from_place, to_place, via, fuel, fuel_at, rider_id) values (${id}, ${i}, ${d}, 'motorcycle', 2001, ${sql.json(a)}, ${sql.json(b)}, '[]',
      ${km[i] === null ? null : sql.json({ route_km: km[i], line: [[a.lat, a.lon], [b.lat, b.lon]], stops: [], max_km: 300, refuel_km: 250, final_gap_km: km[i], dest_fuel: true, start_used: 0, warnings: [], vehicle: "Honda CB500X", surface: { v: 1, sig: "", gravel: [], unknown: [], told: [] } })}, now(), 2)`;
  await sql`insert into travel.stays (trip_id, seq, place, check_in, check_out, rider_id) values (${id}, 0, ${sql.json(far)}, ${s}, ${e}, 2)`;
}
await trip(1, "Garden Route", 40, 4, P("Knysna", -34.03, 23.05), [240, 240.4], 9);
await trip(2, "NWTA 100", 92, 10, P("Onrus", -34.41, 19.18), [1560, 1560], 30);
await trip(3, "Lesotho passes", null, 6, P("Semonkong", -29.84, 28.05), [695, 695], 2);
await trip(4, "a big loop of Namibia", null, 14, P("Windhoek", -22.56, 17.08), [2155, 2155], 5);
await trip(5, "West Coast", 60, 5, P("Paternoster", -32.8, 17.89), [900, null], 20); // one day has no route yet
await trip(6, "Garden Route", 40, 4, P("Knysna", -34.03, 23.05), [240, 240.4], 1, 1, 2); // started over yesterday: planned 9 days ago all the same
await trip(7, "Clarens", -40, 3, P("Clarens", -28.51, 28.42), [310, 310], 60);
await trip(8, "Augrabies", -90, 6, P("Augrabies", -28.59, 20.34), [900, 900], 95);
await trip(9, "Sani Pass", -20, 3, P("Himeville", -29.75, 29.51), [510, 510], 100);

const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`http://localhost:${PORT}/api/health`)).ok) break; } catch { /* not yet */ } if (i > 80) throw new Error("The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const browser = await createRequire("/")("playwright").chromium.launch();
const open = async (who) => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await c.addCookies([{ name: "travel_rider", value: token(who), domain: "localhost", path: "/" }]);
  await c.addInitScript(() => sessionStorage.setItem("opened", "1"));
  const p = await c.newPage(); p.on("pageerror", (e) => ok(false, `error on the page: ${e.message}`));
  await p.goto(`http://localhost:${PORT}/`); await p.waitForTimeout(500); return p;
};
const shot = async (p, name) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
let p = await open(2);
/** The names on the cards: to come, then the past ones. */
const names = async () => (await p.locator("main li b").evaluateAll((all) => [...all].map((b) => (b.closest("details") ? "-" : "") + b.textContent))).join(", ");
const is = async (want, what) => { const got = await names(); ok(got === want, `${what}: ${got}`); };
const choose = async (label) => { await p.getByRole("button", { name: /^Sort:/ }).click(); await p.getByRole("radio", { name: label }).click(); await p.getByRole("dialog").waitFor({ state: "detached" }); await p.waitForTimeout(400); };
const heading = () => p.getByRole("heading", { name: "No dates yet" }).count();

const BY_DATE = "Garden Route, West Coast, NWTA 100, Lesotho passes, a big loop of Namibia, -Sani Pass, -Clarens, -Augrabies";
const EDITED = "Garden Route, Lesotho passes, a big loop of Namibia, West Coast, NWTA 100, -Clarens, -Augrabies, -Sani Pass";
await is(EDITED, "at first, by the last edit");
await shot(p, "0-edited");
await p.getByRole("button", { name: /^Sort:/ }).click(); await p.waitForTimeout(200); await shot(p, "0-sheet");
ok(await p.getByRole("radio", { checked: true }).textContent() === "Recently editedLast worked on first", "the last edit isn't where it starts"); await p.keyboard.press("Escape");
// Opening a trip changes nothing; giving it another name does, also when the rider comes back with the button at the bottom.
const back = async () => { await p.getByRole("link", { name: "My Trips" }).first().click(); await p.getByRole("heading", { name: "My Trips" }).waitFor(); await p.waitForTimeout(500); };
await p.locator("main li a", { hasText: "West Coast" }).first().click(); await p.waitForURL("**/trips/5"); await p.waitForTimeout(800); await back(); await is(EDITED, "after only opening a trip");
await sql`update travel.legs set fuel = null where trip_id = 5 and seq = 1`; // the app may have planned that day by itself: no edit either
await p.goto(`http://localhost:${PORT}/trips/2/details?edit=name`); await p.waitForTimeout(500);
await p.getByLabel("Trip name").fill("NWTA 101"); await p.getByRole("button", { name: "Save", exact: true }).click(); await p.getByLabel("Trip name").waitFor({ state: "detached" }); await back();
await is("NWTA 101, Garden Route, Lesotho passes, a big loop of Namibia, West Coast, -Clarens, -Augrabies, -Sani Pass", "after an edit");
await sql`update travel.trips set name = 'NWTA 100' where id = 2`;
ok((await sql`select key from travel.settings where key like 'edited:%' and rider_id = 2`).map((x) => x.key).join() === "edited:2", "another trip counts as edited");
await choose(/^Leaving date/); await is(BY_DATE, "by leaving date");
ok(await heading() === 1, "no heading above the trips without dates");
await shot(p, "1-date");
await p.getByRole("button", { name: /^Sort:/ }).click(); await p.waitForTimeout(200); await shot(p, "2-sheet");
ok(await p.getByRole("dialog").evaluate((d) => Math.round(d.getBoundingClientRect().bottom) === innerHeight), "the list of orders doesn't reach the bottom of the screen");
ok(await p.getByRole("radio", { checked: true }).textContent() === "Leaving dateNext trip first", "the current order isn't marked");
await p.keyboard.press("Escape"); ok(await p.getByRole("dialog").count() === 0, "Escape doesn't close it");
await choose(/^Name/); await is("a big loop of Namibia, Garden Route, Lesotho passes, NWTA 100, West Coast, -Augrabies, -Clarens, -Sani Pass", "by name");
ok(await heading() === 0, "the heading stays when sorted by name");
await choose(/^Newest/); await is("Lesotho passes, a big loop of Namibia, Garden Route, West Coast, NWTA 100, -Clarens, -Augrabies, -Sani Pass", "newest first");
await choose(/^Distance/); await is("a big loop of Namibia, NWTA 100, Lesotho passes, Garden Route, West Coast, -Augrabies, -Sani Pass, -Clarens", "by distance");
ok(await p.getByText("4,310 km").count() === 1 && await p.getByText("480 km", { exact: true }).count() === 1 && !(await p.getByText("900 km", { exact: true }).count()), "the distances on the cards are wrong");
await shot(p, "3-distance");
// Remembered, also on another phone; in miles for who chose miles; and not for another rider.
await p.context().close(); p = await open(2); ok(await p.getByText("Sort: Distance").count() === 1, "the choice isn't remembered");
await sql`insert into travel.settings (key, value, rider_id) values ('units', 'mi C', 2)`; await p.reload(); ok(await p.getByText("2,678 miles").count() === 1, "no miles");
await sql`delete from travel.settings where key = 'units'`;
await sql`update travel.settings set value = 'constructor' where key = 'trip_sort'`; await p.reload(); ok(await p.getByText("Sort: Recently edited").count() === 1, "an unknown order breaks the page");
// While it is being saved there is a spinner, and without signal it says so.
await p.route("**/*", async (r) => { if (r.request().method() === "POST") await new Promise((d) => setTimeout(d, 1200)); await r.continue(); });
await p.getByRole("button", { name: /^Sort:/ }).click(); await p.getByRole("radio", { name: /^Name/ }).click(); await p.waitForTimeout(300);
ok(await p.locator('[role="dialog"] .animate-spin').count() === 1, "no spinner while saving"); await shot(p, "4-saving");
await p.getByRole("dialog").waitFor({ state: "detached" }); await p.unroute("**/*");
await p.route("**/*", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
await p.getByRole("button", { name: /^Sort:/ }).click(); await p.getByRole("radio", { name: /^Distance/ }).click();
ok(await p.getByRole("alert").filter({ hasText: "Not saved" }).waitFor({ timeout: 5000 }).then(() => true, () => false), "no message when it can't be saved"); await p.unroute("**/*");
await p.context().close();
// A trip going on stays at the top. One trip to come and none before: nothing to sort.
await sql`update travel.settings set value = 'name' where key = 'trip_sort'`;
await trip(10, "Zululand", -1, 4, P("Eshowe", -28.89, 31.47), [450, 450], 3); p = await open(2);
ok((await names()).startsWith("Zululand, a big loop"), "the trip going on isn't at the top"); await shot(p, "5-going-on"); await p.context().close();
p = await open(3); ok(await p.getByText("Where do you want to go first?").count() === 1 && !(await p.getByText("Sort:").count()), "a rider without trips can sort"); await p.context().close();
await sql`delete from travel.trips where id not in (1, 6)`; p = await open(2); ok(!(await p.getByText("Sort:").count()), "one trip can be sorted");

await browser.close(); await sql.end();
console.log(bad.length ? `${bad.length} of ${checks} checks failed` : `sorting: all ${checks} checks fine`);
process.exit(bad.length ? 1 : 0);
