/*
 * Active riders on the Admin page (Jesse, Dec 30), against the built app (npm run build) and a throwaway database, with the clock set
 * to 31 January 2027. SHOTS=folder: also saves pictures.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import postgres from "postgres";

registerHooks({ resolve: (s, c, next) => next(/^\.\/\w+$/.test(s) && c.parentURL?.includes("/src/lib/") ? `${s}.ts` : s, c) });
const { activeStats: stats, ticksFor } = await import("../src/lib/active.ts");
const named = (list) => ({ days: list[0].slots, months: list[4].slots, today: list[1].slots[29], week: list[2], month: list[3], year: list[4] });
const activeStats = (c, now) => named(stats(c, now, true)), later = (c, now) => named(stats(c, now));

// ---------- The counting ----------
let s = activeStats({ active: { "2026-12-26": 1, "2026-12-29": 2, "2026-12-30": 5 }, joined: { "2026-12-26": 2, "2026-12-29": 2, "2026-12-30": 9 } }, "2026-12-30");
const last = s.days[29];
assert.deepEqual([last.active, last.riders, last.pct, last.title, s.today.active], [2, 4, 50, "yesterday", 5]); // today's riders don't count for yesterday
assert.deepEqual(s.days.filter((d) => d.active != null).map((d) => [d.key, d.active, d.riders]), [["2026-12-26", 1, 2], ["2026-12-27", 0, 2], ["2026-12-28", 0, 2], ["2026-12-29", 2, 4]]); // nothing before logins existed
assert.deepEqual([s.months.length, s.months[11].key, s.months[11].active, s.months[11].riders, s.months[11].pct, s.months[10].active], [12, "2026-12", 1, 3, 30, null]);
s = activeStats({ active: { "2027-01-31": 3 }, joined: { "2026-12-26": 3 } }, "2027-02-01"); // the 1st: the last full day is in the month before
assert.deepEqual([s.months[11].key, s.months[0].key, s.days[29].pct], ["2027-01", "2026-02", 100]);
s = activeStats({ active: { "2026-12-29": 1 }, joined: { "2026-12-26": 1 }, saved: { "2026-12-29": { active: 3, riders: 4 } } }, "2026-12-30");
assert.deepEqual([s.days[29].active, s.days[29].riders, s.days[29].pct], [3, 4, 75]); // saved totals win
assert.equal(activeStats({ active: {}, joined: {} }, "2027-02-01").days[29].pct, null);
// Without riders on their first day, as the page opens (Jesse, Dec 31).
s = later({ active: { "2026-12-26": 2, "2026-12-28": 1, "2026-12-29": 3, "2026-12-30": 5 }, joined: { "2026-12-26": 2, "2026-12-29": 2, "2026-12-30": 4 } }, "2026-12-30");
assert.deepEqual(s.days.slice(26).map((d) => [d.active, d.riders, d.pct, d.fresh]), [[0, 0, null, 2], [0, 2, 0, 0], [1, 2, 50, 0], [1, 2, 50, 2]]);
assert.deepEqual([s.week.average.active, s.week.average.riders, s.week.slots.length, s.month.average.active, s.year.average.pct, s.today.title], [1, 2, 7, 1, 33, "today so far"]); // only the days with logins count
assert.deepEqual([s.today.active, s.months[11].active, s.months[11].riders, s.months[11].pct], [1, 1, 2, 33]);
// Two joined on the 28th and one of them has left since: the saved totals still know.
s = later({ active: {}, joined: { "2026-12-26": 5, "2026-12-28": 1 }, saved: { "2026-12-26": { active: 5, riders: 5 }, "2026-12-27": { active: 3, riders: 5 }, "2026-12-28": { active: 4, riders: 7 }, "2026-12-29": { active: 2, riders: 6 } } }, "2026-12-30");
assert.deepEqual(s.days.slice(26).map((d) => [d.active, d.riders, d.fresh]), [[0, 0, 5], [3, 5, 0], [2, 5, 2], [2, 6, 0]]);
assert.deepEqual([0, 1, 3, 4, 23, 31, 200].map(ticksFor), [[0, 1], [0, 1], [0, 1, 2, 3], [0, 2, 4], [0, 10, 20, 30], [0, 20, 40], [0, 100, 200]]);

// ---------- The screen ----------
const NAME = "active", PORT = 3226, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
const token = (n) => createHash("sha256").update(`active ${n}`).digest("base64url");
const JOINED = [4, 9, 13, 17, 20, 22, 24, 26, 28, 29, 31, 32, 34, 35, 36, 37, 38, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52], ACTIVE = [3, 8, 9, 10, 9, 9, 8, 10, 14, 15, 11, 10, 11, 12, 16, 19, 18, 13, 12, 13, 14, 15, 20, 22, 15, 14, 15, 17, 21, 23];
const day = (i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
// Riders 1000 and up join on 1 January and later, at 00:30 South African time, which is still the day before in UTC.
for (let i = 0; i < 52; i++) await sql`insert into travel.riders (id, name, welcome, joined_at) values (${1000 + i}, 'Thabo', 'done', ${`${day(JOINED.findIndex((n) => n > i))}T00:30:00+02:00`})`;
for (const [d, n] of ACTIVE.entries()) for (let i = 0; i < n; i++) await sql`insert into travel.usage (rider_id, day) values (${1000 + i}, ${day(d)})`;
for (let i = 0; i < 9; i++) await sql`insert into travel.usage (rider_id, day) values (${1000 + i}, '2027-01-31')`;
// Not counted: an admin, a blocked rider and someone who hasn't joined.
await sql`insert into travel.riders (id, name, is_admin, blocked, welcome, joined_at) values (2, 'Ada', true, false, 'done', '2026-12-26'), (3, 'Bob', false, true, 'done', '2026-12-26'), (4, 'Invited', false, false, 'beta', null)`;
for (const id of [2, 3]) await sql`insert into travel.usage (rider_id, day) values (${id}, '2027-01-30')`;
for (const id of [2, 1000]) {
  await sql`insert into travel.agreements (rider_id, version, wording) values (${id}, 999, 'For the test'), (${id}, -1, 'For the test')`;
  await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(token(id)).digest("hex")}, ${id}, '2027-01-31')`;
}
// The totals are kept for good (db/0036). The made-up days are in the future, so they are saved by hand here, twice: the second time changes nothing.
await sql`delete from travel.active_days`; await sql`select travel.save_active_days('2027-01-31')`; await sql`select travel.save_active_days('2027-01-31')`;
const [kept] = await sql`select count(*)::int as n, max(active) as active, max(riders) as riders, max(day)::text as last from travel.active_days`;
assert.deepEqual({ ...kept }, { n: 36, active: 23, riders: 52, last: "2027-01-30" });
await sql`delete from travel.riders where id between 1010 and 1019`; // ten riders leave: the past stays as it was
// The trigger: the first time somebody opens the app on a day, the days before it are saved, but never today or later.
await sql.begin(async (tx) => {
  await tx`delete from travel.active_days`; await tx`delete from travel.usage`;
  await tx`insert into travel.usage (rider_id, day) values (1001, '2027-06-01')`;
  const [t] = await tx`select coalesce(max(day) < (now() at time zone 'Africa/Johannesburg')::date, true) as past, count(*)::int = greatest(0, (now() at time zone 'Africa/Johannesburg')::date - date '2026-12-26') as all from travel.active_days`;
  assert.deepEqual({ ...t }, { past: true, all: true });
  throw new Error("undo");
}).catch((e) => { if (e.message !== "undo") throw e; });
// The app itself can read the totals, but not change them.
await sql.begin(async (tx) => { await tx`set local role travel_app`; await tx`select set_config('travel.door', 'open', true)`; assert.equal((await tx`select 1 from travel.active_days`).length, 36); await tx`delete from travel.active_days`; }).then(() => assert.fail("the app can delete totals"), (e) => assert.match(e.message, /permission denied/));
const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, CLOCK: "2027-01-31T08:00:00+02:00", NODE_OPTIONS: `--import ${process.cwd()}/test/clock.mjs`, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: "ignore", detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const browser = await createRequire("/")("playwright").chromium.launch();
async function open(id, path, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true });
  await ctx.addCookies([{ name: "travel_rider", value: token(id), domain: "localhost", path: "/" }]);
  await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
  const p = await ctx.newPage(); p.errors = []; p.on("pageerror", (e) => p.errors.push(e.message));
  await p.goto(URL0 + path, { waitUntil: "networkidle" }); return p;
}
const shot = async (p, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(400); await p.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const has = async (p, ...texts) => { const t = await p.locator("body").innerText(); for (const x of texts) assert(t.includes(x), `"${x}" isn't on the screen:\n${t}`); };

const a = await open(2, "/admin", 390, 844);
await has(a, "Active riders", "9 of 42 today, 21%"); await shot(a, "1-admin");
for (const [width, height] of [[384, 741], [360, 740]]) {
  const p = await open(2, "/admin/active", width, height);
  const fits = async (what) => { const over = await p.evaluate(() => { const nav = document.querySelector("nav a[href=\"/trips/new\"]").getBoundingClientRect().top; return Math.max(...[...document.querySelectorAll("main p, main svg")].map((e) => e.getBoundingClientRect().bottom)) - nav; });
    assert(over <= 0, `${what}: on ${width} x ${height} the screen is ${Math.round(over)} px too long`); assert(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${what}: wider than the phone`); };
  await has(p, "Active today so far", "of 42 riders", "21%", "31 Jan"); await fits("Today"); await shot(p, `5-today-${width}`);
  await p.getByLabel("Period").selectOption({ label: "Yesterday" });
  await has(p, "Active yesterday", "of 51 riders, 1 first-time left out", "43%", "2 Jan", "30 Jan"); await fits("Yesterday"); await shot(p, `2-yesterday-${width}`);
  const add = p.getByRole("button", { name: "Add first-time users" }), pick = (label) => p.getByLabel("Period").selectOption({ label });
  assert.equal(await add.getAttribute("aria-pressed"), "false", "the button starts on");
  await add.tap(); await has(p, "of 52 riders", "44%"); await shot(p, `3-added-${width}`);
  const box = await p.locator("svg[role=img]").first().boundingBox(), ninth = () => p.touchscreen.tap(box.x + (box.width * (308 / 30) * 8.5) / 350, box.y + 60); // 9 January
  await ninth(); await has(p, "Active on Sat, 9 Jan", "of 28 riders", "50%"); await shot(p, `4-picked-${width}`);
  await ninth(); await has(p, "Active yesterday");
  await pick("Last 7 days"); await has(p, "Active per day, on average", "\n18\n", "of 49 riders", "37%", "24 Jan", "30 Jan"); await fits("7 days"); await shot(p, `6-week-${width}`);
  await add.tap(); await has(p, "\n17\n", "of 48 riders", "36%");
  await pick("Last 30 days"); await has(p, "Active per day, on average", "of 33 riders"); await fits("30 days"); await shot(p, `7-month-${width}`);
  await pick("Last 12 months"); await has(p, "Active per day, on average"); await fits("12 months"); await shot(p, `8-year-${width}`);
  assert.deepEqual(p.errors, []);
}
const r = await open(1000, "/admin/active", 390, 844);
assert(!(await r.locator("body").innerText()).includes("Active today"), "a rider who isn't an admin sees it");
// The new version before the change of the database: the screen works, but counts only the riders who are still there.
run("psql", "-d", NAME, "-f", "db/undo/0036_active_days.sql");
const old = await open(2, "/admin/active", 390, 844);
await old.getByLabel("Period").selectOption({ label: "Yesterday" }); await has(old, "Active yesterday", "of 41 riders, 1 first-time left out", "29%");
await browser.close(); await sql.end();
console.log("Active riders: all good.");
process.exit(0);
