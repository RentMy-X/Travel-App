/*
 * A default bike for riders with more than one (Jesse, Dec 30): chosen on the bike's own screen, marked in My Settings, and the one a new trip starts
 * with. Nothing changes for riders with one bike or without a default. Built app (npm run build), throwaway database:  npm run test:default
 * SHOTS=folder: also saves pictures of the screens.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import postgres from "postgres";
import { seed } from "./seed.mjs";

const NAME = "defaultbike", PORT = 3241, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const token = (n) => createHash("sha256").update(`default ${n}`).digest("base64url");
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
for (const id of [2, 3]) {
  await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (${id}, 'Test', false, 'done', now())`;
  await sql`insert into travel.agreements (rider_id, version, wording) values (${id}, 999, 'For the test'), (${id}, -1, 'For the test')`;
  await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(token(id)).digest("hex")}, ${id}, (now() + interval '2 hours')::date)`;
  await seed(sql, id, id * 1000, "T");
}
// Rider 2 has three bikes, rider 3 only one.
await sql`update travel.vehicles set name = 'BMW 1250 GS', max_day_km = 800, refuel_km = 400, max_km = 450 where id = 2001`;
await sql`update travel.vehicles set name = 'CFMoto 250 Dual', max_day_km = 450, icon_color = 'grey' where id = 2003`;
await sql`insert into travel.vehicles (id, name, kind, refuel_km, max_km, max_day_km, icon, icon_color, rider_id) values (2004, 'CFMoto 550 MT', 'motorcycle', 300, 380, 600, 'adventure', 'black', 2)`;
await sql`delete from travel.vehicles where id = 3003`;
const trips = () => sql`select id, trip_id, vehicle_id, fuel from travel.legs order by id`, before = await trips();
const chosen = async (r = 2) => (await sql`select value from travel.settings where rider_id = ${r} and key = 'default_bike'`)[0]?.value;

const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const browser = await createRequire("/")("playwright").chromium.launch(), errors = [];
async function phone(rider) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addCookies([{ name: "travel_rider", value: token(rider), domain: "localhost", path: "/" }]);
  await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
  ctx.setDefaultTimeout(8000);
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(e.message));
  return p;
}
const P = (name, lat, lon) => ({ name, lat, lon });
/** A trip that was started and left at the question about the bike. */
const draft = (x) => ({ v: 3, p: { shape: "oneway", name: "Halfway", start: P("Linden", -26.1, 28), destination: P("Clarens", -28.5, 28.4), suggest: true, there: [], back: [], loop: [], pace: "longer", dated: true, startDate: "", endDate: "", stayNights: 2, ...x.p }, via: [], towns: "app", step: 3, ...x.d });
/** The bike a new trip starts with. */
async function starts(p, x) {
  await p.goto(`${URL0}/settings`);
  await p.evaluate((d) => localStorage.setItem("plan-trip-draft", JSON.stringify(d)), draft(x ?? { p: {} }));
  await p.goto(`${URL0}/trips/new`);
  const name = await p.locator("#bike .row span span").first().innerText();
  await p.evaluate(() => localStorage.clear());
  return name;
}
const shot = async (p, n) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(400); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
const row = (p, name) => p.getByRole("link", { name: new RegExp(name) });
const tick = (p) => p.getByRole("checkbox", { name: /Default bike/ });
const open = async (p, name) => { await p.goto(`${URL0}/settings`); await row(p, name).click(); await p.waitForURL(/vehicle/); await p.locator("[name=refuel_km]").waitFor(); };
const save = async (p) => { await p.getByRole("button", { name: "Save and close" }).click(); await p.waitForURL(/settings$/); await p.getByText("What the app remembers").waitFor(); };
const marked = (p) => p.locator("a.row", { has: p.getByText("Default", { exact: true }) }).locator("img, svg").count().then(async (n) => (n ? (await p.locator("a.row", { has: p.getByText("Default", { exact: true }) }).innerText()).split("\n")[0].replace(/\s*Default.*/, "") : null));

try {
  const p = await phone(2), one = await phone(3);
  // One bike: no question, no label.
  await one.goto(`${URL0}/settings`); assert.equal(await one.getByText("Default", { exact: true }).count(), 0);
  await open(one, "T-Bike"); assert.equal(await tick(one).count(), 0); await save(one); assert.equal(await chosen(3), undefined);

  // Nobody chose: as before, the first in the list, and no label.
  assert.equal(await starts(p), "BMW 1250 GS"); await p.goto(`${URL0}/settings`); assert.equal(await marked(p), null);
  await open(p, "BMW"); await p.getByText(/currently this one, the first in your list\. You can change it in each trip/).waitFor(); await save(p); assert.equal(await chosen(), undefined);

  // Chosen, marked, and used for a new trip; the rider can still take another bike there.
  await open(p, "CFMoto 550"); assert.equal(await tick(p).isChecked(), false); await p.getByText("currently the BMW 1250 GS").waitFor();
  await tick(p).check(); await p.getByText("New trips start with this bike by default, but you can change it in each trip, if necessary.").waitFor(); await shot(p, "bike"); await save(p);
  assert.equal(await chosen(), "2004"); assert.equal(await marked(p), "CFMoto 550 MT"); assert.equal(await p.getByText("Default", { exact: true }).count(), 1); await shot(p, "settings");
  assert.equal(await starts(p), "CFMoto 550 MT");
  await p.goto(`${URL0}/settings`); await p.evaluate((d) => localStorage.setItem("plan-trip-draft", JSON.stringify(d)), draft({ p: {} })); await p.goto(`${URL0}/trips/new`);
  await p.getByRole("button", { name: /Change/ }).first().click(); await p.getByRole("button", { name: /CFMoto 250 Dual/ }).click(); await p.locator("#bike .row", { hasText: "250 Dual" }).waitFor();
  // Left halfway and opened again: the bike the rider took stays; one that was only filled in by the app follows the default.
  await p.reload(); await p.locator("#bike .row", { hasText: "250 Dual" }).waitFor(); await p.evaluate(() => localStorage.clear());
  assert.equal(await starts(p, { p: { bikeId: 2001 }, d: { first: 2001 } }), "CFMoto 550 MT"); assert.equal(await starts(p, { p: { bikeId: 2001 }, d: { first: 2004 } }), "BMW 1250 GS"); assert.equal(await starts(p, { p: { bikeId: 2001 } }), "BMW 1250 GS");

  // Another default takes over; saving a bike without touching the tick changes nothing.
  await open(p, "BMW"); await p.getByText("currently the CFMoto 550 MT").waitFor(); await save(p); assert.equal(await chosen(), "2004");
  await open(p, "CFMoto 250"); await tick(p).check(); await save(p); assert.equal(await chosen(), "2003"); assert.equal(await marked(p), "CFMoto 250 Dual");

  // Hidden: the app says what happens, and it is no longer the default, also when it comes back.
  await open(p, "CFMoto 250"); await p.getByLabel("In use or hidden").selectOption("off"); await p.getByText("This is your default bike. Once it is hidden, new trips start with the BMW 1250 GS.").waitFor(); await save(p);
  assert.equal(await chosen(), undefined); assert.equal(await marked(p), null); assert.equal(await starts(p), "BMW 1250 GS");
  await open(p, "CFMoto 250"); await p.getByLabel("In use or hidden").selectOption("on"); await save(p); assert.equal(await marked(p), null);

  // A new bike can be the default straight away; the tick taken off: the first in the list again.
  await p.goto(`${URL0}/settings/vehicle/new`); await p.locator("[name=name]").fill("Honda CB500X"); await tick(p).check(); await p.getByRole("button", { name: "Next" }).click(); await p.getByRole("button", { name: "Add motorcycle" }).click(); await p.waitForURL(/settings$/); await p.getByText("What the app remembers").waitFor();
  assert.equal(await marked(p), "Honda CB500X"); assert.equal(await starts(p), "Honda CB500X");
  await open(p, "Honda"); await tick(p).uncheck(); await p.getByText("currently the BMW 1250 GS").waitFor(); await save(p); assert.equal(await chosen(), undefined); assert.equal(await starts(p), "BMW 1250 GS");

  // Only one left in use: no label. And someone else's bike can't be used.
  await sql`insert into travel.settings (key, value, rider_id) values ('default_bike', '2004', 2), ('default_bike', '2004', 3)`; await sql`update travel.vehicles set active = false where rider_id = 2 and id <> 2004 and kind = 'motorcycle'`;
  await p.goto(`${URL0}/settings`); assert.equal(await marked(p), null); assert.equal(await starts(one), "T-Bike");

  assert.deepEqual(await trips(), before, "a planned trip changed"); assert.deepEqual(errors, []);
  console.log("The default bike is fine");
} finally { await browser.close(); await sql.end(); }
process.exit(0);
