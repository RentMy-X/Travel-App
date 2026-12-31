/*
 * Change many at once: export the packing list, change the file and import it, in a phone's browser against the built app (npm run build) and a
 * throwaway database. What is saved must be what the check screen showed, and planned trips must follow. SHOTS=folder: also saves pictures.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import postgres from "postgres";
import { seed } from "./seed.mjs";

const { readSheets } = await import("../src/lib/sheet.ts");
const NAME = "listfile", PORT = 3231, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" }), token = (n) => createHash("sha256").update(`list ${n}`).digest("base64url");
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
for (const [id, admin] of [[2, true], [3, false]]) {
  await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (${id}, 'Test', ${admin}, 'done', now())`;
  await sql`insert into travel.agreements (rider_id, version, wording) values (${id}, 999, 'For the test'), (${id}, -1, 'For the test')`;
  await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(token(id)).digest("hex")}, ${id}, (now() + interval '2 hours')::date)`;
  await seed(sql, id, id * 1000, "T");
  await sql`insert into travel.packing_items (name, category, important, default_location, sort, rider_id) select name, category, important, default_location, sort, ${id} from travel.default_items`;
  await sql`insert into travel.clothing_rules (name, days_per_item, per_day, min_qty, cond, cond_value, rider_id) values ('Shorts', 2, 0.5, 1, 'hot', '20', ${id})`;
}
const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const browser = await createRequire("/")("playwright").chromium.launch(), errors = [];
async function phone(id) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, acceptDownloads: true });
  await ctx.addCookies([{ name: "travel_rider", value: token(id), domain: "localhost", path: "/" }]);
  await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
  ctx.setDefaultTimeout(10000);
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`${URL0}/settings/packing`);
  const open = async () => { if (!(await p.getByRole("button", { name: "Export", exact: true }).isVisible())) await p.getByText("Change many at once").click(); };
  const s = {
    p, open, tap: (n) => p.getByRole("button", { name: n, exact: true }).click(), says: (t) => p.getByText(t).first().waitFor(),
    shot: async (n) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(300); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } },
    export: async () => { await open(); const d = p.waitForEvent("download"); await s.tap("Export"); const f = await d; assert.match(f.suggestedFilename(), /^Packing list \d{4}-\d\d-\d\d\.xlsx$/); return readSheets(readFileSync(await f.path()))[0]; },
    import: async (rows) => p.locator("input[type=file]").setInputFiles({ name: "list.csv", mimeType: "text/csv", buffer: Buffer.from(rows.map((r) => r.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(";")).join("\r\n")) }),
  };
  return s;
}
const a = await phone(2), before = await sql`select * from travel.packing_items where rider_id = 2 order by id`;
await a.open(); await a.p.getByText("You first see what will change").scrollIntoViewIfNeeded(); await a.shot("export");
const rows = await a.export(), T = rows[0], C = (t) => T.findIndex((x) => x.startsWith(t)), at = (g, n, list = "My list") => g.find((r) => r[0] === list && r[C("Name")] === n);
await a.import(rows); await a.says("The file is the same as your list"); await a.tap("Back to your list");

// A mistake: nothing can be saved.
{ const g = rows.map((r) => [...r]); at(g, "T-Stove")[C("How many")] = "two"; await a.open(); await a.import(g); await a.says(`Row ${g.indexOf(at(g, "T-Stove")) + 1}`); await a.says('"two" is not a whole number'); await a.shot("problem"); assert.equal(await a.p.getByRole("button", { name: "Save these changes" }).count(), 0); await a.tap("Cancel, change nothing"); }

const g = rows.map((r) => [...r]);
at(g, "Shorts")[C("One lasts")] = "3"; at(g, "T-Stove")[C("Name")] = "Gas cooker"; at(g, "T-Tent")[C("On the list")] = "No"; at(g, "Torch")[C("Heading")] = "Tools";
at(g, "Power bank", "Default list")[C("Important")] = "Yes"; { const x = at(g, "ID", "Default list"), y = at(g, "Cash", "Default list"); [x[1], y[1]] = [y[1], x[1]]; } // two that swap names
g.push(["My list", "Ear plugs", "Toiletries and health"]);
const less = g.filter((r) => !["Belt(s)", "Hat(s)"].includes(r[1]));
await a.open(); await a.import(less);
await a.says("Check the changes"); await a.says("4 changed"); await a.says("1 new"); await a.says("2 are not in the file"); await a.says("3 changed"); await a.shot("check");
await a.p.getByText("2 are not in the file").first().click(); await a.p.getByRole("region", { name: "My list" }).getByLabel("Belt(s)").check();
// The list changes on another phone before the rider saves: shown again, nothing saved.
await sql`update travel.packing_items set qty = 4 where rider_id = 2 and name = 'Shampoo'`;
await a.tap("Save these changes"); await a.says("Your list changed in the meantime"); await a.says("5 changed");
assert.equal((await sql`select 1 from travel.packing_items where rider_id = 2 and name = 'Gas cooker'`).length, 0);
await sql`update travel.packing_items set qty = 1 where rider_id = 2 and name = 'Shampoo'`;
await a.tap("Cancel, change nothing"); await a.open(); await a.import(less); await a.says("4 changed");
await a.p.getByText("2 are not in the file").first().click(); await a.p.getByRole("region", { name: "My list" }).getByLabel("Belt(s)").check();
await a.tap("Save these changes"); await a.says("Saved: 7 changed, 1 added, 1 taken off"); await a.shot("saved");

const own = Object.fromEntries((await sql`select * from travel.packing_items where rider_id = 2`).map((r) => [r.name, r]));
assert.deepEqual([own["Gas cooker"].id, own["T-Tent"].active, own.Torch.category, own["Ear plugs"].category, own["Belt(s)"].active, own["Hat(s)"].active], ["2002", false, "Tools", "Toiletries and health", false, true]);
const same = (r) => JSON.stringify(r), touched = ["2001", "2002", own.Torch.id, own["Belt(s)"].id];
for (const r of before) if (!touched.includes(r.id)) assert.equal(same(Object.values(own).find((x) => x.id === r.id)), same(r), `${r.name} changed`);
const [shorts] = await sql`select * from travel.clothing_rules where rider_id = 2 and name = 'Shorts'`; assert.deepEqual([shorts.days_per_item, shorts.per_day, shorts.cond, shorts.cond_value], ["3", "0.3333", "hot", "20"]);
const def = Object.fromEntries((await sql`select * from travel.default_items`).map((r) => [r.name, r])); assert.ok(def["Power bank"].important && def["Hat(s)"] && +def.ID.sort === 4 && +def.Cash.sort === 1);
// The planned trip (version 2, 2003) follows; the finished one doesn't.
const trip = async (id) => Object.fromEntries((await sql`select * from travel.trip_items where trip_id = ${id}`).map((r) => [r.name, r]));
const t = await trip(2003), old = await trip(2002); assert.ok(t["Gas cooker"] && !t["Gas cooker"].removed && t["T-Tent"].removed && t["Ear plugs"], JSON.stringify(t)); assert.ok(old["T-Stove"] && !old["T-Tent"].removed && !old["Ear plugs"]);

// Another rider: no word about the Default list, and an admin's file only touches their own.
const b = await phone(3); await b.open(); await b.says("Your whole list, clothing included"); assert.ok(!(await b.p.locator("body").innerText()).includes("Default list"));
const mine = await b.export(); assert.ok(!JSON.stringify(mine).includes("Default list"));
await b.import(rows); await b.says("are not for your list, and left out"); assert.ok(!(await b.p.locator("body").innerText()).includes("Default list")); await b.shot("rider");
assert.deepEqual(errors, []);
await browser.close(); await sql.end();
console.log("Changing many at once works.");
process.exit(0);
