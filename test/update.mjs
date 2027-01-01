/*
 * The app is updated while a rider has it open (Kobus, Jan 1: "Search didn't go through" just after an update). The rider searches, saves and opens
 * the map on a page of the old version, answered by the new one, and must notice nothing:  npm run build && npm run test:update
 * The old version is the build in .next. The new one is built here, from a copy with a small change and without the build cache (about a minute).
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmdirSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import postgres from "postgres";
import { seed } from "./seed.mjs";

const NAME = "update", PORT = 3231, MAPS = 3232, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, OLD = process.cwd();
const TOKEN = createHash("sha256").update("update").digest("base64url");
const env = { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "test" };
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (2, 'Test', true, 'done', now())`;
await sql`insert into travel.agreements (rider_id, version, wording) values (2, 999, 'For the test'), (2, -1, 'For the test')`;
await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(TOKEN).digest("hex")}, 2, (now() + interval '2 hours')::date)`;
await seed(sql, 2, 2000, "T");

// KEEP=folder: builds the new version there once and uses it again the next time.
const NEW = process.env.KEEP ?? mkdtempSync(join(tmpdir(), "travel-new-"));
if (!existsSync(join(NEW, ".next/BUILD_ID"))) {
  for (const f of ["src", "public", "data", "package.json", "next.config.ts", "tsconfig.json", "postcss.config.mjs"]) cpSync(join(OLD, f), join(NEW, f), { recursive: true });
  mkdirSync(join(NEW, "node_modules"));
  appendFileSync(join(NEW, "src/components/MapPick.tsx"), "\nif (typeof window !== \"undefined\") document.documentElement.dataset.version = \"new\";\n");
  // The addresses of the actions hold the folder too, which is always the same on Vercel: build in the place of the old version, seen by this build only.
  execFileSync("unshare", ["-rm", "sh", "-ec", 'mount --bind "$1/node_modules" "$0/node_modules"; mount --rbind "$0" "$1"; cd "$1"; exec node_modules/.bin/next build --no-lint', NEW, OLD], { env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" }, stdio: process.env.SHOW ? "inherit" : "ignore" });
  rmdirSync(join(NEW, "node_modules")); symlinkSync(join(OLD, "node_modules"), join(NEW, "node_modules"));
}

const place = { result_type: "city", name: "Willowmore", city: "Willowmore", state: "Eastern Cape", country: "South Africa", formatted: "Willowmore, Eastern Cape, South Africa", lat: -33.29, lon: 23.49 };
const maps = createServer((q, r) => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ features: [], results: [place] })); }).listen(MAPS);
let server;
const stop = () => { try { process.kill(-server.pid, "SIGKILL"); } catch { /* gone */ } };
process.on("exit", () => { stop(); if (!process.env.KEEP) rmSync(NEW, { recursive: true, force: true }); });
async function version(dir) {
  if (server) { const gone = new Promise((r) => server.once("exit", r)); stop(); await gone; await new Promise((r) => setTimeout(r, 300)); }
  server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { cwd: dir, env: { ...env, NODE_OPTIONS: `--import ${OLD}/test/maps.mjs`, MAPS: `http://127.0.0.1:${MAPS}` }, stdio: ["ignore", process.env.SHOW ? "inherit" : "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
  for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }
}

const { chromium } = createRequire("/")("playwright");
const browser = await chromium.launch();
const failed = [];
try {
  await version(OLD);
  const open = async (path) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: "block" });
    await ctx.addCookies([{ name: "travel_rider", value: TOKEN, domain: "localhost", path: "/" }]);
    await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
    ctx.setDefaultTimeout(10000);
    const p = await ctx.newPage();
    p.loads = 0; p.on("load", () => { p.loads++; });
    await p.route("**/api/legs/*/towns*", (r) => r.fulfill({ json: { towns: [], limit: 400 } }));
    await p.route("**/api/here", (r) => r.fulfill({ json: { at: null } }));
    await p.goto(URL0 + path); await p.waitForLoadState("networkidle");
    return p;
  };
  const box = "Town, suburb, farm or camp site";
  const via = await open("/trips/2001/day/2001/change?do=via"), map = await open("/trips/new"), none = await open("/trips/2002/add?do=stop");
  await map.locator("#trip-name input").fill("Karoo"); await map.getByRole("button", { name: /^One way/ }).click(); await map.getByRole("button", { name: "Next", exact: true }).click(); await map.locator("#pick-to").waitFor();
  await version(NEW);

  const check = async (what, p, body) => { try { await body(); console.log(`ok    ${what}`); } catch (e) { failed.push(what); console.log(`FAILS ${what}: ${e.message.split("\n")[0]}\n      on the screen: ${(await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 300)}`); } };
  await check("search and save on a page of the old version", via, async () => {
    await via.getByPlaceholder(box).fill("Willowmore"); await via.getByRole("button", { name: "Find", exact: true }).click();
    await via.getByRole("button", { name: /Willowmore.*Choose/ }).click(); assert.equal(via.loads, 1, "the page was loaded again");
    await via.getByRole("button", { name: "Save", exact: true }).click(); await via.waitForURL((u) => !u.search.includes("do=via"));
    assert.equal((await sql`select via from travel.legs where id = 2001`)[0].via.at(-1)?.name.split(",")[0], "Willowmore");
  });
  await check("the map of the old version is gone: the page loads again by itself, with the answers", map, async () => {
    await map.locator("#pick-to").getByText("Pick it on the map").click();
    await map.waitForEvent("load"); await map.getByText("Where are you riding?").waitFor();
    await map.locator("#pick-to").getByText("Pick it on the map").click(); await map.locator(".leaflet-container").waitFor();
    assert.equal(map.loads, 2);
  });
  await check("one search that gets no answer is tried again", none, async () => {
    let n = 0;
    await none.route("**/trips/2002/add*", (r) => (r.request().method() === "POST" && !n++ ? r.abort() : r.continue()));
    await none.getByPlaceholder(box).fill("Willowmore"); await none.getByRole("button", { name: "Find", exact: true }).click();
    await none.getByRole("button", { name: /Willowmore.*Choose/ }).waitFor(); assert(n > 1); assert.equal(none.loads, 1);
  });
} finally { await browser.close(); await sql.end(); maps.close(); }
assert.deepEqual(failed, []);
console.log("An update while the app is open is fine");
process.exit(0);
