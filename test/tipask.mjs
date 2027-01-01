/*
 * An admin asks a rider about a tip before approving it (Jesse, Jan 1 2027): question, notice, answer, edit, the record, and the thank-you after it.
 * Against the built app (npm run build) and a throwaway database, on a small phone. SHOTS=folder: saves pictures of a common phone.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import postgres from "postgres";
import { JPEG } from "./seed.mjs";

const NAME = "tipask", PORT = 3235, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
const token = (n) => createHash("sha256").update(`tipask ${n}`).digest("base64url");
const HENRI = 2, ADA = 4;
for (const [id, name, admin] of [[HENRI, "Henri Example", false], [ADA, "Ada Example", true]]) {
  await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (${id}, ${name}, ${admin}, 'done', now())`;
  await sql`insert into travel.agreements (rider_id, version, wording) values (${id}, 999, 'For the test'), (${id}, -1, 'For the test')`;
  await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(token(id)).digest("hex")}, ${id}, (now() + interval '2 hours')::date)`;
}
await sql`delete from travel.tips`;
const addTip = async (note, type = "sleep") => Number((await sql`insert into travel.tips (client_id, lat, lon, place, type, note, source, rider_id) values (gen_random_uuid(), -34.12, 22.1, 'Hartenbos, Western Cape', ${type}, ${note}, 'place', ${HENRI}) returning id`)[0].id);
const T = await addTip("Overnight"), SECOND = await addTip("Good coffee", "food");
await sql`insert into travel.tip_photos (tip_id, data) values (${SECOND}, ${JPEG})`;

const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

const browser = await createRequire("/")("playwright").chromium.launch();
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
async function phone(id) {
  const ctx = await browser.newContext({ viewport: SHOTS ? { width: 390, height: 800 } : { width: 360, height: 640 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addCookies([{ name: "travel_rider", value: token(id), domain: "localhost", path: "/" }]);
  ctx.setDefaultTimeout(10_000);
  const p = await ctx.newPage(), maps = { on: true };
  p.on("pageerror", (e) => { console.log("page error", e.message); process.exitCode = 1; });
  await p.route("**/api/tile/**", (r) => (maps.on ? r.fulfill({ body: PIXEL, contentType: "image/png" }) : undefined));
  const s = {
    p, maps, go: (path) => p.goto(URL0 + path), says: (t) => p.getByText(t).first().waitFor(), tap: (name) => p.getByRole("button", { name, exact: true }).first().click(),
    silent: async (t) => assert.equal(await p.getByText(t).count(), 0, `"${t}" is still shown`),
    fits: async (what) => { const over = await p.evaluate(() => { const bar = [...document.querySelectorAll("nav")].map((n) => n.getBoundingClientRect().top).filter((t) => t > 0), last = [...document.querySelectorAll("main button, main a, main p")].pop().getBoundingClientRect().bottom; return Math.round(last - Math.min(innerHeight, ...bar)); }); assert(over <= 0, `${what}: ${over} px too low`); },
    shot: async (name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(300); await p.screenshot({ path: `${SHOTS}/${name}.png` }); } },
  };
  return s;
}
const ada = await phone(ADA), henri = await phone(HENRI);
const row = async (id) => (await sql`select note, type, status, thanked_at from travel.tips where id = ${id}`)[0];
const Q = "Which place did you stay at, and would you recommend it to other riders?", A = "Example Guest House. Yes, friendly owners and safe parking.";
const article = (text) => ada.p.locator("article", { hasText: text });

// Nothing asked yet: no notice.
await henri.go("/"); await henri.says("Where do you want to go first?"); await henri.silent("A question about your tip");

// The map says that it's loading until its pictures are there.
ada.maps.on = false; await ada.go("/admin/tips"); await ada.says("Loading the map…"); await ada.p.waitForTimeout(600); await ada.says("Loading the map…");
// Asking: an empty question isn't sent, and Cancel sends nothing.
await ada.tap("Ask Henri a question"); await ada.tap("Send"); await ada.says("Write your question first."); await ada.tap("Cancel");
await ada.tap("Ask Henri a question"); await ada.p.getByLabel("What do you want to ask Henri?").fill(Q); await ada.shot("1-ask");
ada.maps.on = true; await ada.go("/admin/tips"); await ada.p.waitForFunction(() => !document.body.innerText.includes("Loading the map"));
await article("Overnight").getByRole("button", { name: "Ask Henri a question" }).click(); await ada.p.getByLabel("What do you want to ask Henri?").fill(Q); await ada.tap("Send");
await ada.says("Waits for Henri's answer"); await ada.says(Q); assert(/Good coffee/.test(await ada.p.locator("article").first().innerText()), "a tip that waits for the rider isn't below the others");
await ada.p.evaluate(() => [...document.querySelectorAll("article")].pop().scrollIntoView()); await ada.shot("2-waits");
await ada.go("/admin"); await ada.says("1 new");

// The rider: the notice, the answer, and the tip itself changed with it.
await henri.go("/"); await henri.says("An admin wants to know more about your tip in Hartenbos before other riders see it."); await henri.shot("3-notice");
await henri.go("/tips"); await henri.says("Question for you");
await henri.go("/"); await henri.p.getByRole("link", { name: "Answer" }).click(); await henri.says(Q); await henri.fits("the answer"); await henri.silent("Ada");
await henri.tap("Send"); await henri.says("Write your answer first.");
await henri.p.getByLabel("Your answer").fill(A); await henri.p.getByLabel(/^Your tip/).fill("Example Guest House"); await henri.shot("4-answer");
// The tip's own form keeps the words typed here, and the answer stays.
await henri.tap("Change the place, kind or photo"); await henri.says("What is it about?"); await henri.tap("Next"); await henri.p.locator("#tip-note").fill("Example Guest House, safe parking"); await henri.tap("Save tip"); await henri.says(/^Tip saved/);
await henri.p.waitForFunction(() => document.querySelectorAll("main textarea")[1]?.value === "Example Guest House, safe parking"); assert.equal(await henri.p.getByLabel("Your answer").inputValue(), A);
await henri.tap("Send"); await henri.says("Your answer was sent"); await henri.shot("5-sent"); await henri.go("/"); await henri.says("My Trips"); await henri.silent("A question about your tip");
assert.deepEqual([(await row(T)).note, (await row(T)).status], ["Example Guest House, safe parking", "new"]);

// The admin had the screen open from before the answer: approving shows the answer first.
await ada.go("/admin/tips"); await ada.says(A); assert(/Example Guest House/.test(await ada.p.locator("article").first().innerText()), "an answered tip isn't back on top"); await ada.silent("Waits for Henri's answer"); await ada.shot("6-answered");
await sql`update travel.tips set updated_at = now() where id = ${T}`;
await article(A).getByRole("button", { name: "Approve" }).click(); await ada.p.waitForTimeout(800); assert.equal((await row(T)).status, "new", "approved without seeing the change");

// Edit tip: words, kind and photo; it stays Henri's and waits for the check.
await ada.go("/admin/tips"); await article("Good coffee").getByRole("button", { name: "Edit tip" }).click(); await ada.says("What is it about?"); await ada.silent("Delete"); await ada.p.getByRole("button", { name: "Viewpoint" }).click(); await ada.tap("Next");
await ada.p.locator("#tip-note").fill("Coffee with a view"); await ada.tap("Remove the photo"); await ada.shot("7-edit"); await ada.tap("Save tip"); await ada.p.getByRole("dialog").waitFor({ state: "detached" }); await ada.says("Coffee with a view");
assert.deepEqual({ ...(await row(SECOND)) }, { note: "Coffee with a view", type: "view", status: "new", thanked_at: null }); assert.equal((await sql`select 1 from travel.tip_photos`).length, 0);
assert.equal(Number((await sql`select rider_id from travel.tips where id = ${SECOND}`)[0].rider_id), HENRI);

// Approved after a question, and after an edit: the rider is thanked for both, once.
for (const text of [A, "Coffee with a view"]) { await article(text).getByRole("button", { name: "Approve" }).click(); await ada.p.waitForFunction((t) => ![...document.querySelectorAll("article")].some((a) => a.innerText.includes(t)), text); }
await henri.go("/"); await henri.says("Thank you, Henri!"); await henri.says("2 of your tips were approved, and other riders can now see them."); await henri.shot("8-thanks");
await henri.tap("Close"); await henri.p.waitForFunction(() => !document.body.innerText.includes("Thank you, Henri")); await henri.go("/"); await henri.says("My Trips"); await henri.silent("Thank you, Henri!");

// The record stays: approved, and deleted by the rider; somebody asked when the tip is declined has no notice left.
const THIRD = await addTip("Deleted later"); await ada.go("/admin/tips"); await ada.tap("Ask Henri a question"); await ada.p.getByLabel("What do you want to ask Henri?").fill("Is it open?"); await ada.tap("Send"); await ada.says("Waits for Henri's answer");
await ada.go("/admin"); await ada.says("1 waits for the rider's answer");
await ada.go("/admin/tips"); await ada.tap("Do not share"); await ada.says("Nothing to check."); await henri.go("/"); await henri.says("My Trips"); await henri.silent("A question about your tip"); await henri.go(`/tips/${THIRD}/question`); await henri.says("Your tip stays with you");
await sql`delete from travel.tips where id = ${THIRD}`; await henri.go(`/tips/${THIRD}/question`); await henri.says("My Trips");
await ada.go("/admin/tips"); await ada.p.getByRole("link", { name: /Questions and answers/ }).click(); await ada.says("Is it open?"); await ada.says(/Deleted by the rider/); await ada.says(Q); await ada.says(A); await ada.says(/Added by Henri Example\. Approved/); await ada.says(/^Ada Example, /); await ada.shot("9-record");

// A live database without the table: nobody can ask, everything else works.
await sql`drop table travel.tip_messages`; await addTip("Last one");
await ada.go("/admin/tips"); await ada.says("Last one"); await ada.silent("Ask Henri a question"); await ada.go("/admin"); await ada.says("1 new"); await henri.go("/"); await henri.says("My Trips"); await henri.go("/tips"); await henri.says("Last one");

await browser.close(); await sql.end();
console.log("Questions about tips: all good.");
process.exit();
