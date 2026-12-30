/*
 * Plan a trip, one thing at a time (Jesse, Dec 29): name and kind, where, stops, how to ride, dates, who comes along. Clicks through all three kinds of
 * trip on a small phone with the beta bar on top, checks that every step fits without scrolling, and that the trip is made as answered. Against the built
 * app (npm run build) and a throwaway database:  npm run test:steps
 * The search answers and distances are made up here. SHOTS=folder: also saves pictures of the screens.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import postgres from "postgres";
import { seed } from "./seed.mjs";

const NAME = "steps", PORT = 3225, MAPS = 3226, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const TOKEN = createHash("sha256").update("steps").digest("base64url");
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (2, 'Test', false, 'done', now())`;
await sql`insert into travel.agreements (rider_id, version, wording) values (2, 999, 'For the test'), (2, -1, 'For the test')`;
await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(TOKEN).digest("hex")}, 2, (now() + interval '2 hours')::date)`;
await seed(sql, 2, 2000, "T");
await sql`update travel.vehicles set name = '250 Dual' where id = 2001`;

const at = (city, lat, lon) => [{ result_type: "city", name: city, city, state: "California", country: "United States", formatted: `${city}, California, United States`, lat, lon }];
const FOUND = { "Santa Barbara": at("Santa Barbara", 34.42, -119.7), Monterey: at("Monterey", 36.6, -121.89), "San Luis Obispo": at("San Luis Obispo", 35.28, -120.66), Cambria: at("Cambria", 35.56, -121.08), Carmel: at("Carmel", 36.55, -121.92) };
const maps = createServer((q, r) => { const u = new URL(q.url, "http://x"); r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ features: [], results: FOUND[u.searchParams.get("text")] ?? [] })); }).listen(MAPS);
const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, NODE_OPTIONS: `--import ${process.cwd()}/test/maps.mjs`, MAPS: `http://127.0.0.1:${MAPS}`, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "test" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const { chromium } = createRequire("/")("playwright");
const browser = await chromium.launch(), tooLong = [];
/** Plan a trip in a phone of its own. `draft`: answers kept from last time. */
async function phone(name, draft) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: +(process.env.HEIGHT ?? 660) }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addCookies([{ name: "travel_rider", value: TOKEN, domain: "localhost", path: "/" }]);
  await ctx.addInitScript((d) => { sessionStorage.setItem("opened", "1"); if (d && !sessionStorage.getItem("draft")) { sessionStorage.setItem("draft", "1"); localStorage.setItem("plan-trip-draft", d); } }, draft && JSON.stringify(draft));
  ctx.setDefaultTimeout(10000);
  const p = await ctx.newPage(), errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/api/route-km", (r) => r.fulfill({ json: { km: 390, hours: 5 } }));
  await p.route("**/api/trips/*/stops", (r) => r.abort());
  await p.goto(`${URL0}/trips/new`);
  const s = {
    p, says: (t) => p.getByText(t, { exact: true }).first().waitFor(), tap: (n) => p.getByRole("button", { name: typeof n === "string" ? new RegExp(`^${n}`) : n }).first().click(),
    find: async (id, q) => { const box = p.locator(id); const change = box.getByRole("button", { name: "Change" }); if (await change.count()) await change.click(); await box.getByPlaceholder("Town, suburb, farm or camp site").fill(q); await box.getByRole("button", { name: "Find", exact: true }).click(); await box.getByRole("button", { name: /Choose/ }).click(); await box.getByText(new RegExp(`^${q}`)).first().waitFor(); },
    /** Nothing to answer may be behind the bar at the bottom. */
    fits: async (step) => {
      await p.waitForTimeout(500);
      const over = await p.evaluate(() => { const bar = document.querySelector("div.fixed.bottom-0").getBoundingClientRect().top; const main = document.querySelector("main"), last = main.lastElementChild.getBoundingClientRect().bottom; return Math.round(last + scrollY - bar); });
      if (process.env.SHOW) console.log(name, step, over);
      if (over > 0) tooLong.push(`${name}, ${step}: ${over} px too long`);
      if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: `${SHOTS}/${name}-${step}.png` }); }
    },
    next: () => p.getByRole("button", { name: "Next", exact: true }).click({ force: true }),
    made: async () => {
      await p.getByRole("button", { name: "Plan my route" }).click(); await p.waitForURL(/\/trips\/\d+$/); const id = +p.url().split("/").pop();
      assert.deepEqual(errors, []); await ctx.close();
      const [trip] = await sql`select name, direction, suggest_stops, camping, is_group from travel.trips where id = ${id}`, short = (x) => x.name.split(",")[0];
      const legs = (await sql`select from_place, to_place, via from travel.legs where trip_id = ${id} order by seq`).map((l) => [short(l.from_place), ...l.via.map((v) => `(${short(v)}${v.visit ? ` ${v.visit}` : ""}${v.back ? " back" : ""})`), short(l.to_place)].join(" "));
      return { ...trip, legs };
    },
  };
  return s;
}
const dates = async (s, back) => { await s.p.locator("#leave input").fill("2027-05-01"); if (back) await s.p.locator("#back-home input").fill(back); };
const camps = (s) => s.p.getByLabel(/Camping on the way/);
const last = async (s, camp) => { await s.says("Step 6 of 6"); await camps(s).waitFor(); if (camp) await camps(s).check(); await s.fits("6-who"); };

try {
  // One way, no stops: nothing is chosen beforehand, and Next waits for each answer.
  let s = await phone("oneway");
  await s.says("Step 1 of 6"); assert.equal(await s.p.locator("#trip-kind [aria-pressed=true]").count(), 0); await s.says("To go on, give your trip a name");
  await s.p.locator("#trip-name input").fill("Santa Barbara to Monterey"); await s.says("To go on, choose what kind of trip it is"); await s.next(); await s.says("Step 1 of 6"); await s.fits("1-name"); assert.equal(await s.p.evaluate(() => scrollY), 0, "the first step moved away");
  await s.tap("One way"); await s.fits("1-chosen"); await s.next(); await s.says("Step 2 of 6");
  await s.find("#pick-start", "Santa Barbara"); await s.find("#pick-to", "Monterey"); await s.fits("2-where"); await s.next(); await s.says("Step 3 of 6");
  await s.says("To go on, choose who finds the towns"); await s.says("Where will you stop on the way to Monterey?"); await s.fits("3-stops"); await s.next(); await s.says("Step 3 of 6");
  // Back and on again: every answer is still there. A changed mind about stops leaves none behind.
  await s.p.getByRole("button", { name: "Back" }).click(); await s.says("Step 2 of 6"); await s.next();
  await s.tap("Suggest towns, and"); await s.says("To go on, choose stop 1, or remove it"); await s.find("#via-0", "Cambria"); await s.tap("Choose again"); await s.tap("Suggest towns for me"); await s.fits("3-chosen");
  await s.next(); await s.says("Step 4 of 6"); await s.p.getByText(/About 1 riding day/).first().waitFor(); await s.fits("4-ride"); await s.next(); await s.says("Step 5 of 6"); await s.fits("5-dates-empty"); await dates(s); await s.fits("5-dates"); await s.next();
  // One day, so no night away and no question about camping.
  await s.says("Step 6 of 6"); await s.fits("6-who"); assert.equal(await camps(s).count(), 0); assert.deepEqual(await s.made(), { name: "Santa Barbara to Monterey", direction: "oneway", suggest_stops: true, camping: null, is_group: false, legs: ["Santa Barbara Monterey"] });

  // Return: a night on the way there, a visit there and back, and a stop on the way back only.
  s = await phone("return"); await s.p.locator("#trip-name input").fill("Coast"); await s.tap("Return"); await s.next();
  await s.find("#pick-start", "Santa Barbara"); await s.find("#pick-to", "Monterey"); await s.next();
  await s.tap("Suggest towns, and"); await s.find("#via-0", "San Luis Obispo"); await s.tap("Visit, about 2 hours"); await s.p.locator("#via-0").getByRole("checkbox").check(); await s.p.evaluate(() => scrollTo(0, 0));
  if (SHOTS) await s.fits("3-one-stop").then(() => tooLong.pop());
  await s.tap("Add another stop"); await s.find("#via-1", "Cambria"); await s.p.locator("#via-1").getByRole("button", { name: "Sleep there" }).click();
  await s.tap("Add a stop on the way back only"); await s.says("To go on, choose stop 1 on the way back, or remove it"); await s.find("#back-0", "Carmel");
  await s.next(); await s.tap("Leisurely"); await s.next(); await dates(s, "2027-05-09"); await s.fits("5-dates"); await s.next(); await last(s);
  assert.deepEqual(await s.made(), { name: "Coast", direction: "return", suggest_stops: true, camping: false, is_group: false, legs: ["Santa Barbara (San Luis Obispo 2h) Cambria", "Cambria Monterey", "Monterey (Carmel back) (San Luis Obispo 2h back) Santa Barbara"] });

  // Only the rider's own stops: the app adds nothing. One night there and back, and one on the way back only.
  s = await phone("own"); await s.p.locator("#trip-name input").fill("Mine"); await s.tap("Return"); await s.next();
  await s.find("#pick-start", "Santa Barbara"); await s.find("#pick-to", "Monterey"); await s.next();
  await s.tap("I have my own stops"); await s.says("The app adds no other towns."); await s.find("#via-0", "Cambria"); await s.p.locator("#via-0").getByRole("checkbox").check();
  await s.tap("Add a stop on the way back only"); await s.find("#back-0", "Carmel"); await s.next(); await s.next(); await s.tap("Not yet"); await s.fits("5-not-yet"); await s.next(); await last(s);
  assert.deepEqual(await s.made(), { name: "Mine", direction: "return", suggest_stops: false, camping: false, is_group: false, legs: ["Santa Barbara Cambria", "Cambria Monterey", "Monterey Carmel", "Carmel Cambria", "Cambria Santa Barbara"] });

  // Loop: only the start in step 2, and the places straight away in step 3. No dates, own maximum, a group that camps.
  s = await phone("loop"); await s.p.locator("#trip-name input").fill("Round"); await s.tap("Loop"); await s.next(); assert.equal(await s.p.locator("#pick-to").count(), 0);
  await s.find("#pick-start", "Santa Barbara"); assert(await s.p.getByLabel(/Suggest towns for me/).isChecked()); await s.fits("2-where"); await s.next(); await s.says("Which places do you want to visit?"); await s.says("To go on, choose stop 1, or remove it"); assert.equal(await s.p.getByText("I have my own stops").count(), 0);
  await s.find("#loop-0", "Cambria"); await s.fits("3-one-stop"); await s.tap("Add another stop"); await s.find("#loop-1", "Monterey"); await s.next();
  await s.tap("My own maximum"); await s.p.locator("#own-km input").fill("200"); await s.p.waitForTimeout(500); await s.fits("4-own"); await s.next(); await s.tap("Not yet"); await s.fits("5-not-yet"); await s.next(); await s.tap("A group"); await last(s, true);
  assert.deepEqual(await s.made(), { name: "Round", direction: "circular", suggest_stops: true, camping: true, is_group: true, legs: ["Santa Barbara Cambria", "Cambria Monterey", "Monterey Santa Barbara"] });

  // The same ride with leisurely days takes two, and staying on at the end is a night away too: then camping is asked.
  for (const [pace, until] of [["Leisurely", ""], ["Longer days", "2027-05-03"]]) {
    s = await phone("nights"); await s.p.locator("#trip-name input").fill("Nights"); await s.tap("One way"); await s.next(); await s.find("#pick-start", "Santa Barbara"); await s.find("#pick-to", "Monterey"); await s.next(); await s.tap("Suggest towns for me"); await s.next();
    await s.p.getByText(/About 1 riding day/).first().waitFor(); await s.tap(pace); await s.next(); await dates(s, until); await s.next(); await last(s, true); assert.equal((await s.made()).camping, true);
  }
  // Out and back on one day: no camping either.
  s = await phone("dayout"); await s.p.locator("#trip-name input").fill("Day out"); await s.tap("Return"); await s.next(); await s.find("#pick-start", "Santa Barbara"); await s.find("#pick-to", "Monterey"); await s.next(); await s.tap("Suggest towns for me"); await s.next(); await s.next();
  await dates(s, "2027-05-01"); await s.next(); await s.says("Step 6 of 6"); { const t = await s.made(); assert.equal(t.direction, "sameday"); assert.equal(t.camping, null); }

  // Without a night away camping isn't asked. When the trip gets one later, the trip asks, and after the answer no more.
  await sql`update travel.trips set pace = 'longer', camping = null where id = 2001`; await sql`update travel.stays set accommodation = null where trip_id = 2001`;
  const page = async () => (await fetch(`${URL0}/trips/2001`, { headers: { cookie: `travel_rider=${TOKEN}` } })).text();
  assert((await page()).includes("Will you camp?"), "a night added later: camping isn't asked");
  { const ctx = await browser.newContext({ viewport: { width: 360, height: 660 }, deviceScaleFactor: SHOTS ? 2 : 1 }); await ctx.addCookies([{ name: "travel_rider", value: TOKEN, domain: "localhost", path: "/" }]);
    const q = await ctx.newPage(); await q.goto(`${URL0}/trips/2001`); await q.getByText("Will you camp?").first().waitFor(); if (SHOTS) await q.screenshot({ path: `${SHOTS}/later-camping.png` });
    await q.getByRole("link", { name: "Yes or no" }).click(); await q.getByRole("button", { name: /^Yes/ }).click(); const save = q.getByRole("button", { name: "Save" }); if (await save.count()) await save.click();
    for (let i = 0; i < 40 && !(await sql`select camping from travel.trips where id = 2001`)[0].camping; i++) await q.waitForTimeout(100);
    await ctx.close(); }
  assert.equal((await sql`select camping from travel.trips where id = 2001`)[0].camping, true); assert(!(await page()).includes("Will you camp?"), "camping is asked again");

  // Answers kept from before this change: the places stay, the kind of trip and the stops are asked.
  const P = (q) => ({ name: `${q}, California, United States`, lat: FOUND[q][0].lat, lon: FOUND[q][0].lon });
  s = await phone("old", { p: { shape: "return", name: "Old", start: P("Santa Barbara"), destination: P("Monterey"), suggest: false, there: [{ place: P("Cambria"), nights: 1 }], back: [{ place: P("Carmel"), nights: 0 }], loop: [], bikeId: 2001, pace: "longer", dated: true, startDate: "2027-05-01", endDate: "2027-05-09", stayNights: 2 }, via: [], sameBack: false, step: 1 });
  await s.says("Your answers from last time are still here."); await s.says("To go on, choose what kind of trip it is"); await s.tap("Return"); await s.next(); await s.next(); await s.says("To go on, choose who finds the towns"); await s.tap("Suggest towns, and"); await s.next(); await s.next(); await s.next(); await s.says("Step 6 of 6");
  assert.deepEqual((await s.made()).legs, ["Santa Barbara Cambria", "Cambria Monterey", "Monterey (Carmel back) Santa Barbara"]);
  assert.deepEqual(tooLong, [], "Steps that need scrolling");
  console.log("The steps of a new trip are fine");
} finally { await browser.close(); await sql.end(); maps.close(); }
process.exit(0);
