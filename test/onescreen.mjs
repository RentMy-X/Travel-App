/*
 * What the app asks fits on one screen (Jesse, Dec 29): the tester questionnaire, a tip, Sleeping and activities, and a new stop, step by step on a
 * small phone, against the built app (npm run build) and a throwaway database. SHOTS=folder: also saves pictures, on a common phone too.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import postgres from "postgres";
import { seed } from "./seed.mjs";

const NAME = "onescreen", PORT = 3221, MAPS = 3222, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const token = (n) => createHash("sha256").update(`one ${n}`).digest("base64url");
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
// A rider per phone size, with the same trip.
const SIZES = [[2, "small", 360, 640], ...(SHOTS ? [[3, "common", 390, 780]] : [])];
for (const [id] of SIZES) {
  await sql`insert into travel.riders (id, name, welcome, joined_at) values (${id}, 'Thabo', 'done', now())`;
  await sql`insert into travel.agreements (rider_id, version, wording) values (${id}, 999, 'For the test')`;
  await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(token(id)).digest("hex")}, ${id}, '2027-02-16')`;
  await seed(sql, id, id * 1000, "T");
  await sql`delete from travel.options where rider_id = ${id}`;
  await sql`insert into travel.options (type, value, sort, rider_id) select type, value, sort, ${id} from travel.options where rider_id = 1`;
  await sql`delete from travel.beta_feedback where rider_id = ${id}`; await sql`delete from travel.tips where rider_id = ${id} and id <> ${id * 1000 + 4}`;
  const u = id * 1000 + 3, [{ by }] = await sql`select '2100-01-01'::date - start_date as by from travel.trips where id = ${u}`; // no dates yet
  await sql`update travel.trips set start_date = start_date + ${by}::int, end_date = end_date + ${by}::int where id = ${u}`; await sql`update travel.legs set day = day + ${by}::int where trip_id = ${u}`; await sql`update travel.stays set check_in = check_in + ${by}::int, check_out = check_out + ${by}::int where trip_id = ${u}`;
}
for (const [t, c] of [["legs", "from_place"], ["legs", "to_place"], ["legs", "fuel"], ["stays", "place"]])
  await sql.unsafe(`update travel.${t} set ${c} = replace(replace(replace(replace(${c}::text, 'T-Start', 'Linden'), 'T-Middle', 'Clarens'), 'T-Far', 'Ladybrand'), 'T-Fuel', 'Bethlehem')::jsonb`);
await sql`update travel.stays set accommodation = 'Hotel'`; await sql`update travel.trips set activities = '{Hiking}'`;

const maps = createServer((q, r) => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ features: [], results: [{ result_type: "city", name: "Ficksburg", city: "Ficksburg", state: "Free State", country: "South Africa", formatted: "Ficksburg, Free State, South Africa", lat: -28.87, lon: 27.88 }] })); }).listen(MAPS);
const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, CLOCK: "2027-02-16T10:00:00+02:00", NODE_OPTIONS: `--import ${process.cwd()}/test/maps.mjs --import ${process.cwd()}/test/clock.mjs`, MAPS: `http://127.0.0.1:${MAPS}`, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "test" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const STATIONS = ["Engen", "Total", "Shell", "Sasol", "BP"].map((n, i) => ({ lat: -27.2, lon: 28.21 + i / 100, name: `${n}, Frankfort`, m: 900 + i * 400 }));
const browser = await createRequire("/")("playwright").chromium.launch();
async function screen([rider, size, width, height], path, body, near = STATIONS) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: SHOTS ? 2 : 1, geolocation: { latitude: -27.2, longitude: 28.2 }, permissions: ["geolocation"] });
  await ctx.addCookies([{ name: "travel_rider", value: token(rider), domain: "localhost", path: "/" }]);
  await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
  ctx.setDefaultTimeout(8000);
  const p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/api/tips/near*", (r) => r.fulfill({ json: { place: "near Frankfort", stations: near } }));
  await p.goto(URL0 + path);
  let n = 0;
  const s = {
    p, says: (t) => p.getByText(t, { exact: true }).first().waitFor(), tap: (name, exact = true) => p.getByRole("button", { name, exact }).first().click(),
    /** Everything on the screen is in view at once, below its heading and above the bar. */
    fits: async (what) => {
      await p.waitForTimeout(350); n++;
      if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, "-")}.${size}.png` }); }
      const r = await p.evaluate(() => {
        const root = [...document.querySelectorAll("[role=dialog]")].find((d) => d.querySelector("main")) ?? document.body, main = root.querySelector("main"), head = root.querySelector("header").getBoundingClientRect();
        const bar = root === document.body ? document.querySelector("nav").getBoundingClientRect().top : innerHeight;
        const y = [...main.querySelectorAll("*")].map((e) => e.getBoundingClientRect()).filter((b) => b.height && b.width);
        // The round button in the middle of the bar sticks out above it: no button may lie under that.
        const nav = root === document.body ? Math.min(...[...document.querySelectorAll("nav *")].map((e) => e.getBoundingClientRect()).filter((b) => b.height).map((b) => b.top)) : innerHeight;
        return { under: Math.max(...[...main.querySelectorAll("button")].map((e) => e.getBoundingClientRect().bottom)) - nav, low: Math.max(...y.map((b) => b.bottom)) - bar, high: head.bottom - Math.min(...y.map((b) => b.top)), top: Math.round(head.top), dialog: root !== document.body };
      });
      assert(r.low <= 0, `${what}, ${size}: ${Math.round(r.low)} below the edge`); assert(r.under <= 0, `${what}, ${size}: a button lies ${Math.round(r.under)} under the round one`); assert(r.high <= 1, `${what}, ${size}: ${Math.round(r.high)} behind the heading`);
      assert.equal(r.top, r.dialog ? 0 : 44, `${what}: the heading is in the wrong place`);
    },
  };
  try { await body(s, rider * 1000); assert.deepEqual(errors, []); } catch (e) { e.message = `${path} (${size}): ${e.message}`; await p.screenshot({ path: `/tmp/onescreen-fail.png` }); throw e; }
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
const sleep = async (s, o) => {
  await s.p.getByRole("link", { name: /Sleeping and activities/ }).click(); await s.says("Step 1 of 3"); await s.p.getByText("Clarens", { exact: false }).first().waitFor(); await s.fits("sleep 1");
  await s.tap("Next"); await s.tap("Camping"); await s.fits("sleep 2"); await s.tap("Back"); await s.says("Step 1 of 3"); await s.tap("Next"); await s.tap("Next");
  await s.p.getByPlaceholder("Add another activity").fill("Stargazing"); await s.fits("sleep 3"); await s.tap("Save"); await s.p.waitForURL(/details$/);
  assert.deepEqual((await sql`select accommodation a from travel.stays where trip_id = ${o + 1} order by seq`).map((x) => x.a), ["Hotel", "Camping"]);
  assert.deepEqual((await sql`select activities a from travel.trips where id = ${o + 1}`)[0].a, ["Hiking", "Stargazing"]);
  // One town only, without going through the others.
  await s.p.getByRole("link", { name: /Sleeping and activities/ }).click(); await s.p.getByPlaceholder("Or type another").fill("With Piet"); await s.tap("Save and close"); await s.p.waitForURL(/details$/);
  assert.deepEqual((await sql`select accommodation a from travel.stays where trip_id = ${o + 1} order by seq`).map((x) => x.a), ["With Piet", "Camping"]);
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
const plainTip = async (s) => {
  await s.p.getByRole("button", { name: "Add a tip" }).click(); await s.tap("Add the details now"); await s.tap("Fuel"); await s.tap("Next"); await s.tap("Good stop", false); await s.tap("Next");
  await s.p.getByText(/The map doesn't know one here/).waitFor(); await s.fits("tip without a refueling point"); await s.tap("Back"); await s.says("What did you find?"); await s.tap("Back");
  await s.tap("Food"); await s.tap("Next"); await s.says("What should riders know?"); await s.tap("Back"); await s.tap("Change"); await s.says("Where is it?"); await s.tap("Back"); await s.says("What is it about?");
};
try {
  const n = (await Promise.all(SIZES.map(async (z) => { const o = z[0] * 1000; let c = 0;
    for (const part of [["/beta-test/last", feedback], [`/trips/${o + 1}/details`, sleep], [`/trips/${o + 1}/add?do=stop`, stop(false)], [`/trips/${o + 3}/add?do=stop`, stop(true)], [`/trips/${o + 1}`, tip], ["/", plainTip, []]]) c += await screen(z, ...part);
    return c; }))).reduce((a, b) => a + b);
  console.log(`${n} screens fit without scrolling`);
} finally { await browser.close(); await sql.end(); maps.close(); }
process.exit(0);
