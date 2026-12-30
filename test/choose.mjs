/*
 * A place that was found must clearly still be chosen (Jesse, Dec 29: a rider took the only result for the place itself and got stuck). Clicks through
 * every screen with the search, against the built app (npm run build) and a throwaway database, with a phone-sized browser:  npm run test:choose
 * The search answers are made up here. SHOTS=folder: also saves pictures of the screens.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import postgres from "postgres";
import { seed } from "./seed.mjs";

const NAME = "choose", PORT = 3217, MAPS = 3218, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const TOKEN = createHash("sha256").update("choose").digest("base64url");
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (2, 'Test', true, 'done', now())`;
await sql`insert into travel.agreements (rider_id, version, wording) values (2, 999, 'For the test'), (2, -1, 'For the test')`;
await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(TOKEN).digest("hex")}, 2, (now() + interval '2 hours')::date)`;
await seed(sql, 2, 2000, "T");

const at = (city, state, country, lat, lon) => ({ result_type: "city", name: city, city, state, country, formatted: `${city}, ${state}, ${country}`, lat, lon });
const FOUND = {
  Oudtshoorn: [at("Oudtshoorn", "Western Cape", "South Africa", -33.59, 22.2)], Willowmore: [at("Willowmore", "Eastern Cape", "South Africa", -33.29, 23.49)],
  Middelburg: [at("Middelburg", "Eastern Cape", "South Africa", -31.49, 25.0), at("Middelburg", "Mpumalanga", "South Africa", -25.77, 29.46), at("Middelburg", "Zeeland", "Netherlands", 51.5, 3.61)],
};
const maps = createServer((q, r) => { const u = new URL(q.url, "http://x"); r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ features: [], results: FOUND[u.searchParams.get("text")] ?? [] })); }).listen(MAPS);
const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, NODE_OPTIONS: `--import ${process.cwd()}/test/maps.mjs`, MAPS: `http://127.0.0.1:${MAPS}`, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "test" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const { chromium } = createRequire("/")("playwright");
const browser = await chromium.launch();
async function screen(path, body) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addCookies([{ name: "travel_rider", value: TOKEN, domain: "localhost", path: "/" }]);
  await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
  ctx.setDefaultTimeout(10000);
  const p = await ctx.newPage(), errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/api/legs/*/towns*", (r) => r.fulfill({ json: { towns: [], limit: 400 } }));
  await p.route("**/api/here", (r) => r.fulfill({ json: { at: null } }));
  await p.goto(URL0 + path);
  try {
    await body({
      p, says: (t) => p.getByText(t, { exact: true }).waitFor(), button: (name) => p.getByRole("button", { name, exact: true }),
      off: (name, disabled) => p.getByRole("button", { name, exact: true, disabled }).waitFor(),
      find: async (q, root = p) => { await root.getByPlaceholder("Town, suburb, farm or camp site").fill(q); await root.getByRole("button", { name: "Find", exact: true }).click(); },
      shot: async (n) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(600); await p.screenshot({ path: `${SHOTS}/${n}.png` }); },
    });
    assert.deepEqual(errors, []);
  } catch (e) { e.message = `${path}: ${e.message}`; throw e; }
  await ctx.close();
}
const ONE = "Tap to choose this place", MANY = "Tap the right place";

/** Every search shows the result as something to choose, and only a tap fills it in. */
const simple = (path, before) => screen(path, async (s) => {
  await before?.(s); await s.find("Willowmore"); await s.says(ONE);
  assert.equal(await s.p.getByText("Not here? Pick it on the map").count(), 1);
  await s.p.getByRole("button", { name: /Willowmore.*Choose/ }).click(); await s.p.getByText(ONE).waitFor({ state: "detached" });
  await s.p.getByText(/Willowmore/).first().waitFor();
});

try {
  await Promise.all([
    screen("/trips/new", async (s) => {
      const from = s.p.locator("#pick-start"), to = s.p.locator("#pick-to");
      await s.says("To go on, give your trip a name"); await s.p.locator("#trip-name input").fill("Jansenville and Surrounds"); await s.says("To go on, choose what kind of trip it is"); await s.p.getByRole("button", { name: /^Return/ }).click(); await s.button("Next").click();
      await from.getByRole("button", { name: "Change" }).click(); await s.says("To go on, choose where you start");
      await from.getByPlaceholder("Town, suburb, farm or camp site").fill("Oudtshoorn"); await s.says("To go on, tap Find under From");
      await s.find("Oudtshoorn", from); await s.says(ONE); await s.says("To go on, choose Oudtshoorn under From"); await s.p.waitForTimeout(700); await s.shot("1-one-result");
      // The whole result is in view above the bottom bar, and stays so when Next is tapped too early; no keyboard over it.
      const clear = async () => { const a = await from.getByText("Choose", { exact: true }).boundingBox(), b = await s.button("Next").boundingBox(); assert(a.y > 60 && a.y + a.height < b.y - 40, "the result is hidden"); };
      await clear(); await s.button("Next").click({ force: true }); await s.p.waitForTimeout(700); await clear();
      assert.equal(await s.p.evaluate(() => document.activeElement?.tagName), "BUTTON"); await s.says("Where are you riding?");
      // Another name typed: the old result is gone, so it can't be chosen by mistake.
      await from.getByPlaceholder("Town, suburb, farm or camp site").fill("Oudtshoor"); assert.equal(await s.p.getByText(ONE).count(), 0);
      await s.find("Oudtshoorn", from); await from.getByRole("button", { name: /Choose/ }).click(); await s.says("To go on, choose where you are going"); await s.shot("2-chosen");
      await s.find("Middelburg", to); await s.says(MANY); assert.equal(await to.getByText("Choose", { exact: true }).count(), 3); await s.says("To go on, choose the right Middelburg under To"); await s.p.waitForTimeout(700); await s.shot("3-several");
      await to.getByRole("button", { name: /Mpumalanga/ }).click(); await to.getByText("Middelburg, Mpumalanga, South Africa").waitFor(); await s.says("You can still go back and change this."); await s.button("Next").click();
      // A town on the way, looked for and not chosen, is not left out either.
      await s.says("To go on, choose who finds the towns"); await s.p.getByRole("button", { name: /^Suggest towns, and/ }).click(); await s.says("To go on, choose stop 1, or remove it"); await s.find("Willowmore", s.p.locator("#via-0")); await s.says("To go on, choose Willowmore under Stop 1");
      await s.p.locator("#via-0").getByRole("button", { name: "Remove" }).first().click(); await s.says("To go on, add a stop or tap Choose again"); await s.p.getByRole("button", { name: "Choose again" }).click(); await s.p.getByRole("button", { name: /^Suggest towns for me/ }).click(); await s.button("Next").click(); await s.says("How do you like to ride?"); await s.button("Next").click(); await s.says("Do you have dates?"); await s.says("To go on, choose the day you leave");
    }),
    screen("/trips/2001/day/2001/change?do=via", async (s) => {
      await s.find("Willowmore"); await s.says("To save, first choose Willowmore"); await s.off("Save", true); await s.shot("4-visit");
      await s.p.getByText("Not here? Pick it on the map").click(); await s.says("To save, first choose the place on the map"); await s.button("Cancel").click();
      await s.p.getByRole("button", { name: /Willowmore.*Choose/ }).click(); await s.off("Save", false);
      // A second town nobody knows: Save waits until its box is empty again.
      await s.button("Add another place").click(); await s.find("Nowhere"); await s.p.getByText(/Nothing found|Search failed/).waitFor(); await s.says("To save, first choose a place under Town 2");
      await s.p.getByPlaceholder("Town, suburb, farm or camp site").fill(""); await s.off("Save", false); await s.button("Save").click(); await s.p.waitForURL((u) => !u.search.includes("do=via"));
      assert.equal((await sql`select via from travel.legs where id = 2001`)[0].via.at(-1)?.name.split(",")[0], "Willowmore");
    }),
    screen("/trips/2002/add?do=stop", async (s) => { await s.find("Willowmore"); await s.says(ONE); await s.shot("5-add-stop"); }),
    screen("/trips/2001/add?do=extend", async (s) => {
      // Staying longer alone could be saved; a place looked for on top of that must not get lost.
      await s.p.getByRole("button", { name: /^Stay longer in/ }).click(); await s.find("Willowmore"); await s.says("First choose Willowmore."); await s.off("Add days", true);
      await s.p.getByRole("button", { name: /Willowmore.*Choose/ }).click(); await s.p.getByText(/^How many nights in Willowmore/).waitFor();
    }),
    simple("/trips/2001/day/2001/change?do=end"), simple("/trips/2001/day/2001/sleep"), simple("/admin/names/new"),
    simple("/trips/2001/rest/2003", (s) => s.p.getByText("Ride on this day instead").first().click()),
  ]);
  console.log("Choosing a found place is fine");
} finally { await browser.close(); await sql.end(); maps.close(); }
process.exit(0);
