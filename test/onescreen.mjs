/*
 * What the app asks fits on one screen (Jesse, Dec 29): every form a rider fills in, step by step on a small phone, against the built app (npm run build)
 * and a throwaway database. The answers must be saved too. SHOTS=folder: also saves pictures, on a common phone too.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import postgres from "postgres";
import { seed } from "./seed.mjs";

const NAME = "onescreen", PORT = 3223, MAPS = 3224, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const token = (n) => createHash("sha256").update(`one ${n}`).digest("base64url");
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
// Two riders per phone size, with the same trips, so that two halves can run side by side; and one who is new.
const RIDDEN = "2027-02-15"; // the day before the clock of this test
const SIZES = [[2, "small", 360, 640], ...(SHOTS ? [[3, "common", 390, 780]] : [])], more = (id) => id + 2, fresh = (id) => id + 4;
for (const id of SIZES.flatMap(([id]) => [id, more(id)])) {
  await sql`insert into travel.riders (id, name, welcome, joined_at) values (${id}, 'Thabo', 'done', '2027-01-05')`;
  await sql`insert into travel.agreements (rider_id, version, wording) values (${id}, 999, 'For the test'), (${id}, -1, 'For the test')`;
  await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(token(id)).digest("hex")}, ${id}, '2027-02-16')`;
  await seed(sql, id, id * 1000, "T");
  await sql`insert into travel.beta_days (rider_id, day, rode, gpx) values (${id}, ${RIDDEN}, true, true)`;
  await sql`delete from travel.options where rider_id = ${id}`;
  await sql`insert into travel.options (type, value, sort, rider_id) select type, value, sort, ${id} from travel.options where rider_id = 1`;
  await sql`delete from travel.beta_feedback where rider_id = ${id}`; await sql`delete from travel.tips where rider_id = ${id} and id <> ${id * 1000 + 4}`;
  const u = id * 1000 + 3, [{ by }] = await sql`select '2100-01-01'::date - start_date as by from travel.trips where id = ${u}`; // no dates yet
  await sql`update travel.trips set start_date = start_date + ${by}::int, end_date = end_date + ${by}::int where id = ${u}`; await sql`update travel.legs set day = day + ${by}::int where trip_id = ${u}`; await sql`update travel.stays set check_in = check_in + ${by}::int, check_out = check_out + ${by}::int where trip_id = ${u}`;
}
for (const [t, c] of [["legs", "from_place"], ["legs", "to_place"], ["legs", "fuel"], ["stays", "place"]])
  await sql.unsafe(`update travel.${t} set ${c} = replace(replace(replace(replace(${c}::text, 'T-Start', 'Linden'), 'T-Middle', 'Clarens'), 'T-Far', 'Ladybrand'), 'T-Fuel', 'Bethlehem')::jsonb`);
for (const [id] of SIZES) {
  const m = more(id), o = m * 1000, n = fresh(id);
  // As a rider has it: the usual categories and clothing, a ferry of unknown length, and a bike with a real name.
  await sql`insert into travel.packing_items (name, category, rider_id) select name, category, ${m} from travel.default_items`;
  await sql`update travel.packing_items set category = 'Camping' where id = ${o + 1}`;
  await sql`update travel.vehicles set name = 'Honda CB500X' where id = ${o + 1}`; await sql`update travel.vehicles set name = 'Honda CRF300L' where id = ${o + 3}`;
  await sql`update travel.legs set fuel = fuel || ${sql.json({ ferry: { text: "", sea_km: 12, sail_min: 60, ride_km: 165, only: true, chosen: "ferry", decided: true } })} where id = ${o + 2}`;
  await sql`update travel.trips set is_group = true, name = 'Lesotho loop' where id = ${o + 1}`;
  await sql`insert into travel.settings (key, value, rider_id) values ('gravel_level', 'experienced', ${m})`;
  await sql`insert into travel.riders (id, name, email, welcome, joined_at) values (${n}, 'Naledi', ${`naledi${n}@example.com`}, 'beta', now())`;
  await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(token(n)).digest("hex")}, ${n}, '2027-02-16')`;
  await sql`insert into travel.riders (id, name) values (${n + 4}, 'Naledi')`;
  await sql`insert into travel.links (token, rider_id, kind, made_by, expires_at) values (${createHash("sha256").update(token(n + 4)).digest("hex")}, ${n + 4}, 'invite', 1, now() + interval '90 days')`;
}
await sql`update travel.stays set accommodation = 'Hotel'`; await sql`update travel.trips set activities = '{Hiking}'`;

const maps = createServer((q, r) => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ features: [], results: [{ result_type: "city", name: "Ficksburg", city: "Ficksburg", state: "Free State", country: "South Africa", formatted: "Ficksburg, Free State, South Africa", lat: -28.87, lon: 27.88 }] })); }).listen(MAPS);
const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, CLOCK: "2027-02-16T10:00:00+02:00", NODE_OPTIONS: `--import ${process.cwd()}/test/maps.mjs --import ${process.cwd()}/test/clock.mjs`, MAPS: `http://127.0.0.1:${MAPS}`, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "test" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const STATIONS = ["Engen", "Total", "Shell", "Sasol", "BP"].map((n, i) => ({ lat: -27.2, lon: 28.21 + i / 100, name: `${n}, Frankfort`, m: 900 + i * 400 }));
const TOWNS = ["Senekal", "Marquard", "Ficksburg", "Clocolan"].map((name, i) => ({ name, lat: -28.3 - i / 10, lon: 27.6, km: 120 + i * 30 }));
const ROADS = [["usual", 320, 32, "4 hours"], ["tar", 350, 0, "4½ hours"], ["gravel", 335, 120, "6 hours"]].map(([road, km, gravel, hours]) => ({ road, km, gravel, unknown: 0, hours, over: "", park: 0, same: false }));
const wrong = [];
const browser = await createRequire("/")("playwright").chromium.launch();
async function screen([rider, size, width, height], path, body, near = STATIONS) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: SHOTS ? 2 : 1, geolocation: { latitude: -27.2, longitude: 28.2 }, permissions: ["geolocation"] });
  if (rider) await ctx.addCookies([{ name: "travel_rider", value: token(rider), domain: "localhost", path: "/" }]);
  await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
  ctx.setDefaultTimeout(8000);
  const p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/api/tips/near*", (r) => r.fulfill({ json: { place: "near Frankfort", stations: near } }));
  await p.route("**/api/legs/*/towns*", (r) => r.fulfill({ json: { towns: TOWNS, limit: 375 } })); await p.route("**/api/legs/*/roads", (r) => r.fulfill({ json: { found: true, roads: ROADS } }));
  await p.goto(URL0 + path);
  let n = 0;
  const s = {
    p, says: (t) => p.getByText(t, { exact: true }).first().waitFor(), tap: (name, exact = true) => p.getByRole("button", { name, exact }).first().click(),
    /** Everything on the screen is in view at once, below its heading and above the bar. `only`: just this part of a longer page. */
    fits: async (what, only) => {
      await p.waitForTimeout(350); n++;
      if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, "-")}.${size}.png` }); }
      const r = await p.evaluate((only) => {
        const top = (els) => Math.min(innerHeight, ...els.map((e) => e.getBoundingClientRect()).filter((b) => b.height && b.width).map((b) => b.top));
        const root = [...document.querySelectorAll("[role=dialog]")].find((d) => d.querySelector("main")) ?? document.body, page = root === document.body;
        const main = root.querySelector(only ?? "main") ?? root.querySelector("form"), head = root.querySelector("header")?.getBoundingClientRect();
        const y = [...main.querySelectorAll("*")].filter((e) => !e.closest("header, .fixed, details:not([open]) > :not(summary)") && !e.parentElement.closest(".leaflet-container")).map((e) => e.getBoundingClientRect()).filter((b) => b.height && b.width);
        // The round button in the middle of the bar sticks out above it: no button may lie under that.
        const nav = page ? top([...document.querySelectorAll("nav *")]) : innerHeight;
        return { under: Math.max(0, ...[...main.querySelectorAll("button")].filter((e) => !e.closest("details:not([open]) > :not(summary)")).map((e) => e.getBoundingClientRect().bottom)) - nav, low: Math.max(...y.map((b) => b.bottom)) - (page ? top([...document.querySelectorAll("nav, main ~ .fixed.inset-x-0")]) : innerHeight), high: (head?.bottom ?? 0) - Math.min(...y.map((b) => b.top)), top: head && Math.round(head.top), bare: !page || !document.querySelector("nav") };
      }, only);
      for (const [n, t] of [[r.low, "below the edge"], [r.under, "of a button under the round one"], [r.high - 1, "behind the heading"]]) if (n > 0) wrong.push(`${what}, ${size}: ${Math.ceil(n)} ${t}`);
      if (r.top != null) assert.equal(r.top, r.bare && !path.startsWith("/beta-test/") ? 0 : 44, `${what}: the heading is in the wrong place`);
    },
  };
  try { await body(s, rider * 1000); assert.deepEqual(errors, []); } catch (e) { e.message = `${path} (${size}): ${e.message}`; await p.screenshot({ path: `/tmp/onescreen-fail-${wrong.length}.png` }); wrong.push(e.message); }
  await ctx.close(); return n;
}

const feedback = async (s, o) => {
  await s.fits("questionnaire 1"); await s.tap("Next"); await s.says("Question 1 has no answer yet.");
  await s.tap("Easy"); await s.tap("Next"); await s.says("Question 2 of 7"); await s.tap("Back"); assert.equal(await s.p.getByRole("button", { name: "Easy", exact: true }).getAttribute("aria-pressed"), "true"); await s.tap("Next");
  await s.tap("Well"); await s.fits("questionnaire 2"); await s.tap("Next"); await s.tap("Fuel stops"); await s.tap("Packing list"); await s.fits("questionnaire 3"); await s.tap("Next");
  await s.p.locator("textarea").fill("Nothing"); await s.fits("questionnaire 4"); await s.tap("Next"); assert.equal(await s.p.locator("textarea").inputValue(), ""); await s.fits("questionnaire 5"); await s.tap("Next");
  await s.tap("Maybe"); await s.fits("questionnaire 6"); await s.tap("Next"); await s.tap("Up to R80"); await s.fits("questionnaire 7"); await s.tap("Send"); await s.p.getByText(/^Thank you, your feedback was sent/).waitFor();
  const [f] = await sql`select answers from travel.beta_feedback where rider_id = ${o / 1000}`; assert.equal(f.answers.map((a) => [a.a].flat().join("+")).join("|"), "Easy|Well|Fuel stops+Packing list|Nothing||Maybe|Up to R80");
};
/** The three questions about a riding day, with all options there are, and the warning. */
const ride = async (s, o) => {
  await s.p.getByText("How long did the ride take, compared with the app?").waitFor(); await s.fits("ride 1"); await s.tap("I have no feedback"); await s.says("Without feedback, this day won't count"); await s.fits("ride warning"); await s.tap("Give feedback"); await s.tap("Longer"); await s.tap("Next");
  await s.tap("Making or exporting the GPX file"); await s.fits("ride 2"); await s.tap("Next"); await s.p.locator("textarea").fill("Too short"); await s.tap("Send"); await s.says("Please write at least 40 characters."); await s.fits("ride 3"); await s.p.locator("textarea").fill("The pumps were closed, so I had to ride back to refuel."); await s.tap("Send"); await s.p.getByText(/^Thank you, this day counts/).waitFor();
  const r = await one(sql`select answers from travel.beta_days where rider_id = ${o / 1000} and answers is not null and gpx`); assert.equal(r.answers.map((a) => [a.a].flat().join("+")).join("|"), "Longer|Making or exporting the GPX file|The pumps were closed, so I had to ride back to refuel.");
};
const sleep = async (s, o) => {
  const acts = async () => (await sql`select activities a from travel.trips where id = ${o + 1}`)[0].a, sleeps = async () => (await sql`select accommodation a from travel.stays where trip_id = ${o + 1} order by seq`).map((x) => x.a);
  const open = () => s.p.getByRole("link", { name: /Sleeping and activities/ }).click(), box = s.p.getByPlaceholder("Add another activity");
  // Next saves the activities, added or only typed, and the steps stay open (Jesse, Dec 31).
  await open(); await s.says("Step 1 of 3"); await box.fill("Stargazing"); await s.tap("Add"); await box.fill("swimming"); await s.fits("sleep 1"); await s.tap("Next"); await s.says("Step 2 of 3");
  assert.deepEqual(await acts(), ["Hiking", "Stargazing", "Swimming"]); assert.equal(await s.p.getByRole("button", { name: "Next", exact: true }).count(), 1);
  await s.p.getByText("Sleeping in Clarens", { exact: false }).waitFor(); await s.fits("sleep 2"); await s.tap("Back"); await s.says("Step 1 of 3"); assert.equal(await s.p.getByRole("button", { name: "Stargazing", exact: true }).getAttribute("aria-pressed"), "true");
  await s.tap("Next"); await s.p.getByPlaceholder("Or type another place to sleep").fill("With Piet"); await s.tap("Next"); await s.says("Step 3 of 3"); assert.deepEqual(await sleeps(), ["With Piet", "Hotel"]);
  await s.tap("Camping"); await s.fits("sleep 3"); await s.tap("Save"); await s.p.waitForURL(/details$/); assert.deepEqual(await sleeps(), ["With Piet", "Camping"]);
  // One thing only, without going through the others; and no connection: nothing is lost.
  await open(); await box.fill("Fishing"); await s.p.route("**/details/sleep", (r) => (r.request().method() === "POST" ? r.abort() : r.continue())); await s.tap("Next"); await s.says("Not saved. Check your connection and try again."); await s.says("Step 1 of 3");
  await s.p.unroute("**/details/sleep"); await s.tap("Save and close"); await s.p.waitForURL(/details$/); assert.deepEqual(await acts(), ["Hiking", "Stargazing", "Swimming", "Fishing"]); assert.deepEqual(await sleeps(), ["With Piet", "Camping"]);
};
const stop = (undated) => async (s, o) => {
  const trip = o + (undated ? 3 : 1), days = undated ? "stop without dates" : "stop", of = undated ? 2 : 3;
  await s.says(`Step 1 of ${of}`); await s.fits(`${days} 1 empty`); assert(await s.p.getByRole("button", { name: "Next", exact: true }).isDisabled());
  await s.tap("Day 1: Linden to Clarens"); await s.p.getByPlaceholder("Town, suburb, farm or camp site").fill("Ficksburg"); await s.tap("Find"); await s.p.getByRole("button", { name: /Free State.*Choose/ }).click(); await s.fits(`${days} 1`); await s.tap("Next");
  await s.tap("＋"); await s.tap("Camping"); await s.fits(`${days} 2`);
  await s.tap("Back"); await s.p.getByText(/^Ficksburg/).first().waitFor(); await s.tap("Next"); assert.equal(await s.p.locator("b", { hasText: /^2$/ }).count(), 1, "the nights are gone after going back");
  if (undated) await s.tap("Make the trip 6 days"); else { await s.tap("Next"); await s.fits(`${days} 3`); await s.tap("End later", false); }
  await s.p.waitForURL((u) => u.pathname === `/trips/${trip}`);
  const stays = await sql`select split_part(place->>'name', ',', 1) n, check_out - check_in d, accommodation a from travel.stays where trip_id = ${trip} order by seq`;
  assert.deepEqual([stays[0].n, stays[0].d, stays[0].a, stays.length], ["Ficksburg", 2, "Camping", 3]);
};
const tip = async (s, o) => {
  await s.tap("Add a tip"); await s.tap("Add the details now"); await s.p.getByText("Near Frankfort").waitFor(); await s.fits("tip 1"); await s.tap("Next"); await s.says("Choose what the tip is about.");
  await s.tap("Fuel"); await s.tap("Next"); await s.fits("tip 2"); await s.tap("Next"); await s.says("Choose what you found there."); await s.tap("No fuel when I was there", false); await s.tap("Next");
  await s.says("Which Refueling Point?"); await s.fits("tip 3"); await s.tap("Next"); await s.says("Choose which Refueling Point you mean."); await s.p.getByRole("radio", { name: /Total/ }).click(); await s.tap("Next");
  await s.p.locator("#tip-note").fill("Pumps off"); await s.fits("tip 4"); await s.tap("Save tip"); await s.p.getByText(/^Tip saved/).waitFor();
  const [x] = await sql`select type, fuel_status f, note, lon from travel.tips where rider_id = ${o / 1000} and note = 'Pumps off'`; assert.deepEqual([x.type, x.f, Number(x.lon).toFixed(2)], ["fuel", "nofuel", "28.22"]);
  // An older tip: open again, or deleted, straight from its first screen.
  await s.p.goto(`${URL0}/tips`); await s.p.locator("main").getByText("Shared note").click(); await s.fits("tip open again"); await s.tap("Delete this tip"); await s.says("Delete this tip?"); await s.p.getByRole("dialog").last().getByRole("button", { name: /Delete|Yes/ }).click(); await s.p.getByText("Tip deleted.").waitFor();
};
/** Another rider's tip: agree, then dispute it after all. */
const opened = async (s, o) => {
  const id = more(o / 1000) * 1000 + 4, mine = async () => { const [a] = await sql`select agrees, reason, note from travel.tip_answers where tip_id = ${id} and rider_id = ${o / 1000}`; return a && { ...a }; };
  await s.says("No rider has answered yet"); await s.fits("tip opened"); await s.tap("Agree"); await s.says("1 of 1 rider agrees (100%)"); await s.fits("tip agreed"); assert.deepEqual(await mine(), { agrees: true, reason: null, note: "" });
  await s.p.getByRole("link", { name: "Dispute" }).click(); await s.says("What is wrong?"); await s.tap("Send"); await s.says("Choose what is wrong."); await s.p.getByRole("radio", { name: "Not there any more" }).click(); await s.p.locator("textarea").fill("The shop is empty."); await s.fits("tip dispute");
  await s.tap("Send"); await s.says("0 of 1 rider agrees (0%)"); await s.fits("tip disputed"); assert.deepEqual(await mine(), { agrees: false, reason: "gone", note: "The shop is empty." });
  await s.p.getByRole("link", { name: "Dispute" }).click(); assert.equal(await s.p.locator("textarea").inputValue(), "The shop is empty.");
};
const plainTip = async (s) => {
  await s.p.getByRole("button", { name: "Add a tip" }).click(); await s.tap("Add the details now"); await s.tap("Fuel"); await s.tap("Next"); await s.tap("Good stop", false); await s.tap("Next");
  await s.p.getByText(/The map doesn't know one here/).waitFor(); await s.fits("tip without a refueling point"); await s.tap("Back"); await s.says("What did you find?"); await s.tap("Back");
  await s.tap("Food"); await s.tap("Next"); await s.says("What should riders know?"); await s.tap("Back"); await s.tap("Change"); await s.says("Where is it?"); await s.tap("Back"); await s.says("What is it about?");
};
// ---------- The other forms ----------
const next = (s) => s.tap("Next"), one = async (q) => (await q)[0];
const item = async (s, o) => {
  const me = o / 1000, own = (n) => one(sql`select * from travel.packing_items where rider_id = ${me} and name = ${n}`), row = (n) => one(sql`select * from travel.trip_items where trip_id = ${o + 1} and name = ${n} and not removed`);
  assert(await s.p.getByRole("button", { name: "Add it" }).isDisabled()); await s.p.getByLabel("What is it?").fill("Head torch"); await s.tap("Electronics"); await s.fits("item add");
  // The whole rule while adding: How many, and there and back without losing it.
  const long = "Black outfit (shirt, pants, belt, socks and shoes) for the last evening";
  await s.p.getByLabel("What is it?").fill(long); await s.tap("Clothing"); await s.fits("item add long name"); await s.p.getByRole("button", { name: /^How many, weather/ }).click(); await s.fits("item add rule clothing"); await s.p.getByRole("button", { name: "Back" }).click();
  assert.equal(await s.p.getByLabel("What is it?").inputValue(), long); await s.p.getByLabel("What is it?").fill("Head torch"); await s.tap("Electronics"); await s.p.getByRole("button", { name: /^How many, weather/ }).click(); await s.fits("item add rule"); await s.p.getByRole("button", { name: /^Bike or vehicle/ }).click(); await s.fits("item add side"); await s.tap("Done"); await s.tap("Add it"); await s.p.waitForURL(/pack\?item=i\d+$/);
  await s.p.getByText(/^Added here, under Electronics/).waitFor(); assert.deepEqual([(await own("Head torch")).category, (await row("Head torch")).category], ["Electronics", "Electronics"]);
  // Its own screen: this trip, and the rule for every trip.
  await s.p.getByRole("link", { name: /^Head torch/ }).click(); await s.says("Your rule, for every trip"); await s.fits("item"); await s.tap("One more"); await s.p.waitForTimeout(600); assert.equal(Number((await row("Head torch")).qty), 2); assert.equal((await own("Head torch")).qty, 1);
  await s.p.getByRole("button", { name: /^How many/ }).click(); await s.p.getByRole("button", { name: "One more" }).click(); await s.fits("item how many"); await s.tap("Done"); await s.says("On this trip"); assert.equal((await own("Head torch")).qty, 2);
  await s.p.getByRole("button", { name: /^Weather/ }).click(); await s.p.getByLabel(/It is cold|When it is cold/).check(); await s.fits("item weather"); await s.tap("Hiking"); await s.tap("Swimming"); await s.fits("item weather and activities"); await s.p.getByText(/^Packed when it goes below 12°, when you plan hiking or swimming$/).waitFor();
  // Activities: type one, which Done adds too, and remove it again.
  await s.tap("Add or remove"); await s.p.getByLabel("New activity").fill("Fishing"); await s.tap("Done"); await s.p.getByRole("button", { name: "Fishing", exact: true, pressed: true }).waitFor(); await s.tap("Add or remove"); await s.p.getByRole("button", { name: "Remove Fishing" }).waitFor(); await s.fits("item activities");
  await s.p.getByRole("button", { name: "Remove Fishing" }).click(); await s.says("None of your items are only for this activity, so nothing else changes."); await s.p.getByRole("dialog").getByRole("button", { name: "Yes" }).click(); await s.p.getByRole("button", { name: "Remove Fishing" }).waitFor({ state: "detached" }); await s.tap("Done");
  await s.tap("Done"); await s.p.getByRole("button", { name: /^Activities Hiking, Swimming/ }).waitFor(); const i = await own("Head torch"); assert.deepEqual([i.cond, i.cond_value, i.activities], ["cold", "12", ["Hiking", "Swimming"]]);
  await s.p.getByRole("button", { name: /^Trips/ }).click(); await s.p.getByLabel(/^With a support vehicle/).check(); await s.fits("item trips"); await s.tap("Done"); await s.p.getByText(/^Not on this trip\./).waitFor(); await s.fits("item not on this trip"); await s.tap("Put it on this trip anyway"); await s.says("How many you take");
  await s.p.locator("summary").click(); await s.p.getByLabel(/^Important Item/).check(); await s.p.getByRole("button", { name: /^Name and heading/ }).click(); await s.p.getByLabel("What is it?").fill("Small torch"); await s.fits("item name"); await s.tap("Done"); await s.p.locator("h1", { hasText: "Small torch" }).waitFor();
  assert.deepEqual([(await own("Small torch")).important, (await row("Small torch")).important], [true, true]); await s.p.getByRole("link", { name: "Done" }).click(); await s.p.getByRole("link", { name: /^2 × Small torch|^Small torch/ }).waitFor();
};
const ownItem = async (s, o) => {
  await s.says("Your rule, for every trip"); await s.fits("own item"); const at = () => one(sql`select name, qty::int, border, active, activities a from travel.packing_items where id = ${o + 1}`), done = () => s.p.getByRole("button", { name: /^How many/ }).waitFor();
  await s.p.getByRole("button", { name: /^How many/ }).click(); await s.tap("One more"); await s.tap("Done"); await done(); await s.p.getByRole("button", { name: /^Trips/ }).click(); await s.p.getByLabel(/^Border crossings/).check(); await s.tap("Done"); await s.p.getByRole("button", { name: /^Trips Border/ }).waitFor();
  assert.deepEqual({ ...(await at()) }, { name: "T-Tent", qty: 2, border: true, active: true, a: [] });
  await sql`update travel.packing_items set activities = '{Uncategorized}' where id = ${o + 1}`; await s.p.goto(`${URL0}/settings/packing`); await s.p.getByText(/^You removed the activity these were for/).waitFor(); await s.p.goto(`${URL0}/settings/packing/item/${o + 1}`); await s.p.getByText("Uncategorized, choose again").waitFor(); await s.p.getByRole("button", { name: /^Activities/ }).click(); await s.p.getByText(/^Uncategorized\. Packed/).waitFor(); await s.fits("own item uncategorized"); await s.tap("No activity"); await s.tap("Done"); await done(); assert.deepEqual((await at()).a, []);
  await s.tap("Take it off the list"); await s.p.getByRole("dialog").getByRole("button", { name: /Yes|Take/ }).first().click(); await s.p.waitForURL(/settings\/packing$/); assert.equal((await at()).active, false);
};
const forgot = async (s, o) => {
  await next(s); await s.says("What did you forget?"); await s.fits("forgot"); await s.p.getByRole("button", { name: /^Add an/ }).click(); await s.p.getByLabel("What is it?").fill("Ear plugs"); await s.tap("Electronics"); await s.fits("forgot add"); await s.tap("Add it");
  await s.p.getByText("Ear plugs.").waitFor(); assert.equal((await sql`select 1 from travel.trip_items where trip_id = ${o + 2} and name = 'Ear plugs'`).length, 1);
};
const clothes = async (s, o) => {
  await s.says("Your rule, for every trip"); await s.fits("clothing"); await s.p.getByRole("button", { name: /^How many/ }).click(); await s.tap("Half a day"); await s.says("You will pack 6 for 3 days, 14 for 7 days."); await s.fits("clothing how many"); await s.tap("Done");
  await s.p.getByRole("button", { name: /^Weather/ }).click(); await s.p.getByLabel(/When it is cold/).check(); await s.tap("Hot"); await s.tap("Hiking"); await s.p.getByText(/^Packed for days above 25°, when you plan hiking$/).waitFor(); await s.fits("clothing weather"); await s.tap("Done");
  await s.p.getByRole("button", { name: /^Least and most/ }).click(); await s.p.getByLabel("At most").fill("5"); await s.fits("clothing least and most"); await s.tap("Done"); await s.p.getByRole("button", { name: /^Least and most.*at most 5/i }).waitFor();
  const x = await one(sql`select days_per_item::float d, max_qty::int m, cond, cond_value v, activities a from travel.clothing_rules where id = ${o + 1}`); assert.deepEqual({ ...x }, { d: 0.5, m: 5, cond: "hot", v: "25", a: ["Hiking"] });
};
const bike = async (s, o) => {
  await s.says("Step 1 of 2"); await s.p.locator("[name=refuel_km]").fill("240"); await s.fits("bike in settings 1"); await next(s); await s.p.getByTitle("Green").click(); await s.fits("bike in settings 2"); await s.tap("Save"); await s.p.waitForURL(/settings$/);
  const v = await one(sql`select refuel_km::int r, max_km::int m, icon, icon_color c, active from travel.vehicles where id = ${o + 1}`); assert.deepEqual({ ...v }, { r: 240, m: 300, icon: "adventure", c: "green", active: true });
};
const settings = async (s, o) => {
  const val = async (k) => (await one(sql`select value from travel.settings where rider_id = ${o / 1000} and key = ${k}`))?.value;
  await s.p.getByRole("link", { name: /Riding hours a day/ }).click(); await s.p.getByLabel("Max hours on the bike per day").fill("7.5"); await s.fits("riding hours"); await s.tap("Save"); await s.p.waitForURL(/settings$/); assert.equal(await val("max_ride_hours"), "7.5");
  await s.p.goto(`${URL0}/settings/more`); await s.fits("more settings"); await s.p.getByRole("link", { name: /General daily limit/ }).click(); await s.p.getByLabel(/^Max km per day/).fill("410"); await s.fits("daily limit"); await s.tap("Save"); await s.p.waitForURL(/more$/); assert.equal(await val("max_day_km"), "410");
  await s.p.getByRole("link", { name: /Air and car trips/ }).click(); await s.p.getByRole("checkbox").check(); await s.fits("air and car"); await s.tap("Save"); await s.p.waitForURL(/more$/); assert.equal(await val("all_modes"), "on");
  await s.p.goto(`${URL0}/settings/vehicle/new`); await s.fits("vehicle with cars"); await s.p.goto(`${URL0}/settings/more/trips`); await s.p.getByRole("checkbox").uncheck(); await s.tap("Save"); await s.p.waitForURL(/more$/); assert.equal(await val("all_modes"), "off");
  await s.p.goto(`${URL0}/settings/level`); await s.fits("riding level"); await s.p.goto(`${URL0}/settings/units`); await s.fits("units");
};
const day = async (s, o) => {
  await s.says("How much of the day does the ferry take?"); await s.fits("ferry question", ".problem"); await s.tap("Half the day"); await s.p.getByText("How much of the day does the ferry take?").waitFor({ state: "detached" });
  assert.equal((await one(sql`select fuel->'ferry' f, ferry_time t from travel.legs where id = ${o + 2}`)).t, "half");
};
const roads = async (s) => { await s.p.getByText("About 6 hours of riding").waitFor(); await s.fits("tar or gravel for a day"); };
const details = async (s, o) => {
  const t = () => one(sql`select name, camping, is_group g, group_level l, pace, start_date::text d from travel.trips where id = ${o + 1}`), was = (await t()).d;
  const open = async (row, what) => { await s.p.locator("main").getByRole("link", { name: row }).click(); await s.p.waitForURL(/edit=/); await s.fits(`details ${what}`); }, saved = async () => { await s.tap("Save"); await s.p.waitForURL(/details$/); };
  await open(/^Name/, "name"); await s.p.getByLabel("Trip name").fill("Lesotho again"); await saved(); await s.p.locator("h1", { hasText: "Lesotho again" }).waitFor();
  await open(/^Camping/, "camping"); await s.tap("Yes", false); await saved(); await open(/^Who is riding/, "group"); await s.tap("Back").catch(() => {}); await s.p.goto(`${URL0}/trips/${o + 1}/details`);
  await open(/^Lowest riding level/, "level"); await s.tap("Beginner", false); await saved(); await open(/^Dates/, "dates"); const from = s.p.locator("input[type=date]").first(), d = new Date(new Date(await from.inputValue()).getTime() + 864e5).toISOString().slice(0, 10); await from.fill(d); await s.fits("details dates changed"); await s.tap("Move the trip"); await s.p.waitForURL(/details$/);
  await open(/^Bike/, "bike"); await s.p.getByLabel("Motorcycle").selectOption({ label: "Honda CRF300L" }); await s.tap("Cancel"); await s.p.goto(`${URL0}/trips/${o + 1}/details`);
  await open(/^Pace/, "pace"); await s.tap("My own maximum", false); await s.fits("details pace own"); await s.tap("Leisurely", false); await saved();
  const x = await t(); assert.deepEqual([x.name, x.camping, x.g, x.l, x.pace], ["Lesotho again", true, true, "beginner", "leisurely"]); assert(x.d > was, "the dates didn't move");
  // Links from elsewhere open the form, and one that this trip doesn't have opens the list.
  await s.p.goto(`${URL0}/trips/${o + 1}/details?edit=roads`); await s.p.locator("h1", { hasText: "Tar or gravel" }).waitFor(); await s.fits("details roads"); await s.p.goto(`${URL0}/trips/${o + 1}/details?edit=nothing`); await s.p.getByRole("link", { name: /^Camping/ }).waitFor();
};
const night = async (s, o) => {
  await s.p.getByRole("button", { name: /^Ficksburg/ }).click(); await s.says("Step 1 of 2"); await s.tap("Camping"); await s.fits("night 1"); await next(s); await s.says("Where does the extra day come from?"); await s.fits("night 2");
  await s.tap("Back"); await s.says("Step 1 of 2"); await s.tap("Back"); await s.says("Towns on your route"); await s.p.getByRole("button", { name: /^Ficksburg/ }).click(); await next(s); await s.p.getByLabel(/The trip ends a day later/).check(); await s.tap("Add this night"); await s.p.waitForURL((u) => u.pathname === `/trips/${o + 1}`);
  assert.deepEqual((await sql`select split_part(place->>'name', ',', 1) n, accommodation a from travel.stays where trip_id = ${o + 1} order by seq`).at(-1), { n: "Ficksburg", a: "Camping" });
};
const longer = async (s, o) => {
  await s.p.getByRole("button", { name: /^Clarens/ }).click(); await s.fits("stay longer 1"); await next(s); await s.fits("stay longer 2"); await s.tap("End later", false); await s.p.waitForURL((u) => u.pathname === `/trips/${o + 1}`);
  assert.equal((await one(sql`select check_out - check_in n from travel.stays where trip_id = ${o + 1} order by seq limit 1`)).n, 2);
};
const start = async (s, o) => {
  const who = o / 1000; await s.fits("beta notice 1"); await next(s); await s.fits("beta notice 2"); assert.equal((await sql`select 1 from travel.agreements where rider_id = ${who}`).length, 0);
  await s.tap("I understand and accept"); await s.p.getByText(/^Until now, your email address/).waitFor(); await s.fits("email address"); await s.p.getByLabel("Is this address right?").fill("new@example.com"); await s.p.getByLabel("Your password").fill("not my password"); await s.fits("email address changed"); await s.tap("Confirm my email address", false); await s.says("Your current password is not right."); await s.p.getByLabel("Is this address right?").fill(`naledi${who}@example.com`); await s.tap("Confirm my email address"); await s.p.getByLabel("What do you ride?").fill("Honda CB500X"); await s.fits("first bike 1"); await next(s); await s.p.getByText("How far on a full tank?").waitFor(); await s.fits("first bike 2");
  await s.tap("Not sure? Work it out"); await s.p.getByLabel("Tank size, litres").fill("17"); await s.p.getByLabel("Km per litre").fill("24"); await s.p.getByText("400 km").waitFor(); await s.fits("first bike 2 not sure"); await s.tap("Close"); await s.p.getByText("320 km").waitFor(); await next(s); await s.fits("first bike 3"); await s.tap("Save my bike"); await s.p.getByText("Your bike is ready").waitFor(); await s.fits("bike ready");
  const v = await one(sql`select name, max_km::int m, refuel_km::int r from travel.vehicles where rider_id = ${who}`); assert.deepEqual({ ...v }, { name: "Honda CB500X", m: 400, r: 320 });
};
const join = async (s) => { await s.fits("join 1"); await s.tap("Next"); await s.p.getByLabel("Password, at least 10 characters").waitFor(); await s.fits("join 2"); await s.tap("Back"); await s.says("What others can see"); };
const rest = async ([id, ...z]) => { const m = more(id), o = m * 1000, t = `/trips/${o + 1}`; let c = 0;
  const side = async (parts) => { let k = 0; for (const [who, path, body] of parts) k += await screen([who, ...z], path, body); return k; };
  for (const k of await Promise.all([
    side([[m, `/settings/packing/item/${o + 1}`, ownItem], [m, `/trips/${o + 2}/review`, forgot], [m, `/settings/clothing/${o + 1}`, clothes], [m, `/settings/vehicle/${o + 1}`, bike], [m, "/settings", settings]]),
    side([[m, `${t}/pack/add`, item], [m, `${t}/day/${o + 2}`, day], [m, `${t}/day/${o + 1}/roads`, roads], [m, `${t}/details`, details], [m, `${t}/add?do=nights`, longer], [m, `${t}/day/${o + 3}/sleep`, night]]),
    side([[fresh(id), "/welcome", start], [0, `/join/${token(fresh(id) + 4)}`, join]]),
  ])) c += k;
  return c; };
try {
  const n = (await Promise.all(SIZES.flatMap((z) => [rest(z), (async () => { const o = z[0] * 1000; let c = 0;
    for (const part of [[`/beta-test/ride/${RIDDEN}`, ride], ["/beta-test/last", feedback], [`/trips/${o + 1}/details`, sleep], [`/trips/${o + 1}/add?do=stop`, stop(false)], [`/trips/${o + 3}/add?do=stop`, stop(true)], [`/trips/${o + 1}`, tip], ["/", plainTip, []], [`/tips/${more(z[0]) * 1000 + 4}`, opened]]) c += await screen(z, ...part);
    return c; })()]))).reduce((a, b) => a + b);
  assert.deepEqual(wrong, []);
  console.log(`${n} screens fit without scrolling`);
} finally { await browser.close(); await sql.end(); maps.close(); }
process.exit(0);
