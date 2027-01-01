/*
 * The beta test from the first ride to the 6 free months, against the built app (npm run build) and a throwaway database.
 * The app is started again for each moment, with its clock set to it (test/clock.mjs). SHOTS=folder: also saves pictures of the screens.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import postgres from "postgres";
import { actionIds } from "./actionIds.mjs";
import { seed } from "./seed.mjs";

const NAME = "beta", PORT = 3214, PG = "127.0.0.1:5544", SHOTS = process.env.SHOTS, bad = [];
let checks = 0;
const ok = (yes, what) => { checks++; if (!yes) { bad.push(what); console.log("  FAIL", what); } };
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
const token = (n) => createHash("sha256").update(`token ${n}`).digest("base64url"), scramble = (t) => createHash("sha256").update(t).digest("hex");
const TESTER = 2, OTHER = 3, ADMIN = 4;
for (const [id, name, admin] of [[TESTER, "Thabo Example", false], [OTHER, "Piet Example", false], [ADMIN, "Ada", true]]) {
  await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at) values (${id}, ${name}, ${admin}, 'done', now())`;
  await sql`insert into travel.agreements (rider_id, version, wording) values (${id}, 999, 'For the test'), (${id}, -1, 'For the test')`;
  await sql`insert into travel.sessions (token, rider_id, seen_on) values (${scramble(token(id))}, ${id}, '2026-12-28')`;
}
await sql`insert into travel.signups (response_id, name, phone, answers, invited_id, sent_at) values ('g1', 'Thabo Example', '082 555 0101', '[]', ${TESTER}, now())`;
// A trip of 8, 9 and 11 January, planned on 2 January, and nothing else.
await seed(sql, TESTER, 2000, "THABO");
await sql`delete from travel.beta_days`; await sql`delete from travel.beta_feedback`; await sql`delete from travel.tips`;
await sql`delete from travel.trips where id <> 2001`;
await sql`update travel.trips set start_date = '2027-01-08', end_date = '2027-01-11', created_at = '2027-01-02' where id = 2001`;
for (const [i, d] of ["2027-01-08", "2027-01-09", "2027-01-11"].entries()) await sql`update travel.legs set day = ${d} where id = ${2001 + i}`;
await sql`update travel.stays set check_in = '2027-01-08', check_out = '2027-01-09' where id = 2001`;
await sql`update travel.stays set check_in = '2027-01-09', check_out = '2027-01-11' where id = 2002`;

// For the pictures: names and numbers that look like a real trip.
if (SHOTS) for (const [t, cols] of [["legs", ["from_place", "to_place", "fuel"]], ["stays", ["place"]]]) for (const c of cols)
  await sql.unsafe(`update travel.${t} set ${c} = replace(replace(replace(replace(replace(${c}::text, 'THABO-Start', 'Bloemfontein'), 'THABO-Middle', 'Colesberg'), 'THABO-Far', 'Graaff-Reinet'), 'THABO-Fuel', 'Middelburg'), '"km": 82.5', '"km": 82, "gap_km": 82')::jsonb`);
if (SHOTS) await sql`update travel.trips set name = 'Bloemfontein to Graaff-Reinet'`;
if (SHOTS) await sql`update travel.vehicles set name = 'Honda CB500X' where id = 2001`;

let server;
const stop = () => { try { process.kill(-server.pid); } catch { /* gone */ } };
process.on("exit", stop);
async function at(clock, needsApp = true) {
  if (server) { stop(); if (server.exitCode === null && !server.signalCode) await new Promise((r) => server.once("exit", r)); }
  if (!needsApp) return;
  server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, CLOCK: clock, NODE_OPTIONS: `--import ${process.cwd()}/test/clock.mjs`, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
  server.once("exit", (code) => { if (code) { console.log(`The app stopped by itself (${code}). Run with SHOW=1.`); process.exit(1); } });
  for (let i = 0; ; i++) { try { if ((await fetch(`http://localhost:${PORT}/api/health`)).ok) break; } catch { /* not yet */ } if (i > 80) throw new Error("The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }
}
const get = async (who, url, init = {}) => { const r = await fetch(`http://localhost:${PORT}${url}`, { redirect: "manual", ...init, headers: { cookie: `travel_rider=${token(who)}`, ...init.headers } }); return { status: r.status, text: (await r.text()).replaceAll("<!-- -->", "").replaceAll("&#x27;", "'") }; };
const ids = actionIds();
const act = (who, name, args, url = "/") => get(who, url, { method: "POST", body: JSON.stringify(args), headers: { "content-type": "text/plain;charset=UTF-8", "next-action": ids[name], accept: "text/x-component", origin: `http://localhost:${PORT}` } });
const days = async () => (await sql`select day::text as day, opened, rode from travel.beta_days where rider_id = ${TESTER} order by day`).map((d) => `${d.day} ${d.opened} ${d.rode}`).join(", ");
/** The days the page can ask about, from what it sends to the phone. */
const asks = (r) => [...r.text.matchAll(/\\"day\\":\\"([\d-]+)\\",\\"label/g)].map((m) => m[1]).join();

let browser;
const shot = async (name, who, url, clock, prep) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  browser ??= await createRequire("/")("playwright").chromium.launch();
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await p.clock.install({ time: new Date(clock) });
  await p.context().addCookies([{ name: "travel_rider", value: token(who), domain: "localhost", path: "/" }]);
  await p.addInitScript(() => sessionStorage.setItem("opened", "1"));
  await p.goto(`http://localhost:${PORT}${url}`); await p.waitForTimeout(700);
  if (prep) { await prep(p); await p.waitForTimeout(700); }
  await p.setViewportSize({ width: 390, height: Math.max(844, await p.evaluate(() => document.body.scrollHeight)) }); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(200);
  await p.screenshot({ path: `${SHOTS}/${name}.png` });
  await p.context().close();
};

// ---------- Before the trip ----------
await at("2027-01-05T10:00:00+02:00");
let r = await get(TESTER, "/"); ok(r.text.includes("Beta test: 1 of 3 done") && !asks(r), "a planned trip doesn't give the first tick, or the app already asks");
r = await get(OTHER, "/"); ok(r.text.includes("Beta test: 0 of 3 done"), "a rider without a trip has a tick");
r = await get(ADMIN, "/"); ok(!r.text.includes("Beta test:"), "an admin is a tester");
await sql`update travel.trips set start_date = start_date + 36500, end_date = end_date + 36500 where id = 2001`;
r = await get(TESTER, "/"); ok(r.text.includes("Beta test: 0 of 3 done"), "a trip without dates counts"); await sql`update travel.trips set start_date = start_date - 36500, end_date = end_date - 36500 where id = 2001`;
await act(TESTER, "answerRide", ["2027-01-08", true]); ok(await days() === "", "a day to come can be answered");
await get(TESTER, "/trips/2001/day/2001"); ok(await days() === "", "opening a day before it comes counts as opened on the day");
await act(OTHER, "answerRide", ["2027-01-08", true]); await act(TESTER, "answerRide", ["2026-01-01' or 1=1", true]); await act(TESTER, "answerRide", [null, "yes"]);
ok((await sql`select * from travel.beta_days`).length === 0, "a day that isn't the rider's is saved");
await act(TESTER, "sendFeedback", ["first", {}], "/beta-test/first"); await act(TESTER, "sendFeedback", ["constructor", {}], "/beta-test/first"); ok(!(await sql`select * from travel.beta_feedback`).length, "a closed questionnaire takes answers");

// ---------- The first riding day, not answered ----------
await at("2027-01-08T09:00:00+02:00");
await sql`update travel.riders set joined_at = '2027-01-01' where id = ${TESTER}`; r = await get(TESTER, "/"); ok(r.text.includes("New: short feedback on each riding day") && !r.text.includes("already confirmed") && !asks(r), "a rider from before the rule isn't told, or reads about days they haven't confirmed");
await act(TESTER, "seenRideRule", []); await act(TESTER, "seenRideRule", []); ok(!(await get(TESTER, "/")).text.includes("New: short feedback"), "the notice about the rule comes back");
r = await get(TESTER, "/trips/2001/today"); ok(asks(r) === "2027-01-08", "today's ride doesn't ask");
ok(await days() === "2027-01-08 true null", `the opened route isn't noted (${await days()})`);
if (SHOTS) await shot("0-morning", TESTER, "/trips/2001/today", "2027-01-08T09:00:00+02:00", async (p) => ok(!(await p.getByText("Did you ride today?").count()), "asks in the morning"));

// ---------- The second day ----------
await at("2027-01-09T16:00:00+02:00");
await shot("1-today", TESTER, "/trips/2001/today", "2027-01-09T16:00:00+02:00", async (p) => ok(await p.getByText("Did you ride today?").count() === 1, "doesn't ask in the afternoon"));
await sql`delete from travel.beta_days where day = '2027-01-09'`;
r = await get(TESTER, "/"); ok(asks(r) === "2027-01-09,2027-01-08", `My Trips asks for the wrong days (${asks(r)})`);
await act(TESTER, "answerRide", ["2027-01-09", false]); await act(TESTER, "answerRide", ["2027-01-09", true]);
ok(await days() === "2027-01-08 true null, 2027-01-09 false true", `an answer can't be put right (${await days()})`);
// A Yes alone doesn't count: only the feedback does.
const GOOD = { time: "Longer", wrong: ["Refueling"], help: "  Trompsburg's pumps were <b>closed</b>, so I had to ride back to refuel. " }, count = async () => (await get(ADMIN, "/admin/beta")).text.match(/(\d) of 2 days ridden/)?.[1];
r = await get(TESTER, "/"); ok(r.text.includes("Your ride today doesn't count yet") && r.text.includes("You have until Tue 12 Jan") && r.text.includes("1 of 3 done"), "a day without feedback isn't asked about");
ok(await count() === "0", "a Yes without feedback counts");
r = await get(TESTER, "/trips/2001/today"); ok(r.text.includes("Your ride today doesn't count yet") && r.text.includes("/beta-test/ride/2027-01-09?trip=2001"), "today's ride doesn't ask for the feedback");
r = await get(TESTER, "/beta-test/ride/2027-01-09"); ok(r.text.includes("How long did the ride take") && !r.text.includes("GPX") && /Question 1 of 3\. \S+ to /.test(r.text), "the questions about a day are wrong");
for (const day of ["2027-01-08", "2027-01-07"]) { await act(TESTER, "sendRideFeedback", [day, GOOD]); ok(!(await sql`select 1 from travel.beta_days where answers is not null`).length, `feedback is taken for a day without a Yes (${day})`); }
for (const [n, x] of [[1, {}], [1, { ...GOOD, time: "Never" }], [2, { ...GOOD, wrong: [] }], [2, { ...GOOD, wrong: ["Nothing", "The route"] }], [2, { ...GOOD, wrong: ["Making or exporting the GPX file"] }], [3, { ...GOOD, help: "All good" }], [3, { ...GOOD, help: `a${" ".repeat(60)}b` }]]) { r = await act(TESTER, "sendRideFeedback", ["2027-01-09", x]); ok(r.text.includes(`"missing":${n}`), `feedback that isn't complete is taken (${JSON.stringify(x)})`); }
ok(await count() === "0", "feedback that isn't complete counts");
await sql`update travel.beta_days set gpx = true where day = '2027-01-09'`; ok((await get(TESTER, "/beta-test/ride/2027-01-09")).text.includes("Making or exporting the GPX file"), "a rider who saved the route file isn't asked about it");
await shot("20-time", TESTER, "/beta-test/ride/2027-01-09", "2027-01-09T16:00:00+02:00", async (p) => { await p.getByRole("button", { name: "Longer" }).click(); });
await shot("21-wrong", TESTER, "/beta-test/ride/2027-01-09", "2027-01-09T16:00:00+02:00", async (p) => { await p.getByRole("button", { name: "Longer" }).click(); await p.getByRole("button", { name: "Next", exact: true }).click(); await p.getByRole("button", { name: "Nothing" }).click(); await p.getByRole("button", { name: "Refueling" }).click(); ok(await p.locator("button[aria-pressed=true]").count() === 1, "Nothing stays picked beside something else"); });
await shot("23-warning", TESTER, "/beta-test/ride/2027-01-09", "2027-01-09T16:00:00+02:00", async (p) => { await p.getByRole("button", { name: "Longer" }).click(); await p.getByRole("button", { name: "I have no feedback" }).click(); await p.getByRole("button", { name: "Give feedback" }).click(); ok(await p.locator("button[aria-pressed=true]").count() === 1, "the warning loses what was filled in"); await p.getByRole("button", { name: "I have no feedback" }).click(); });
await shot("24-reminder", TESTER, "/", "2027-01-09T16:00:00+02:00", async (p) => { await p.getByRole("link", { name: "Give feedback" }).click(); await p.waitForURL(/ride/); await p.getByRole("button", { name: "I have no feedback" }).click(); await p.getByRole("button", { name: "Leave it for now" }).click(); await p.waitForURL((u) => u.pathname === "/"); ok(!(await sql`select 1 from travel.beta_days where answers is not null`).length, "no feedback counts"); });
if (SHOTS) await shot("22-help", TESTER, "/beta-test/ride/2027-01-09?trip=2001", "2027-01-09T16:00:00+02:00", async (p) => {
  const next = () => p.getByRole("button", { name: "Next", exact: true }).click(); await p.getByRole("button", { name: "Longer" }).click(); await next(); await p.getByRole("button", { name: "Refueling" }).click(); await next(); await p.locator("textarea").fill("Too short"); await p.getByRole("button", { name: "Send" }).click(); ok(await p.getByText("Please write at least 40 characters.").count() === 1, "a short text isn't pointed out"); await p.locator("textarea").fill("Trompsburg's pumps were closed, so I had to ride back to refuel."); });
// The way out "I didn't actually ride", and the change back: that asks for the feedback again.
r = await act(TESTER, "answerRide", ["2027-01-09", false]); ok(r.text.includes('"ask":false') && !(await get(TESTER, "/")).text.includes("count yet"), "a day that wasn't ridden asks for feedback"); r = await act(TESTER, "answerRide", ["2027-01-09", true]); ok(r.text.includes('"ask":true') && await count() === "0", "'I did ride' goes around the questions");
await act(TESTER, "sendRideFeedback", ["2027-01-09", GOOD]); await act(TESTER, "sendRideFeedback", ["2027-01-09", { ...GOOD, time: "Shorter" }]);
ok((await sql`select answers from travel.beta_days where day = '2027-01-09'`)[0].answers.map((a) => [a.a].flat().join("+")).join("|") === "Longer|Refueling|Trompsburg's pumps were <b>closed</b>, so I had to ride back to refuel.", "the feedback on a day is saved wrong, or twice");
r = await get(TESTER, "/beta-test/ride/2027-01-09"); ok(r.text.includes("Thank you, this day counts. That is 1 of 2 riding days."), "no thank-you after the feedback");
// An admin takes the day off the count; the rider sees why and writes again.
r = await act(TESTER, "takeDayOff", [TESTER, "2027-01-09", "x"]); ok(r.text.includes("Only an admin") || await count() === "1", "a rider takes a day off the count"); ok(await count() === "1", "a rider changed the count");
r = await act(ADMIN, "takeDayOff", [TESTER, "2027-01-09", "  "]); ok(r.text.includes("Say why"), "a day is taken off without a reason"); r = await act(ADMIN, "takeDayOff", [TESTER, "2027-01-08", "x"]); ok(r.text.includes("no longer there"), "a day without feedback is taken off");
await act(ADMIN, "takeDayOff", [TESTER, "2027-01-09", "We couldn't read your feedback."]); ok(await count() === "0", "a day that was taken off still counts"); await act(ADMIN, "takeDayOff", [TESTER, "2027-01-09", null]); ok(await count() === "1", "a day can't be put back");
await shot("25-admin-day", ADMIN, `/admin/beta/${TESTER}`, "2027-01-09T16:00:00+02:00", async (p) => { await p.getByRole("button", { name: "Don't count this day" }).click(); });
await act(ADMIN, "takeDayOff", [TESTER, "2027-01-09", "We couldn't read your feedback."]);
await sql`update travel.beta_days set off_at = '2027-01-09T12:00:00Z' where off_at is not null`; // the database has its own clock
await act(TESTER, "answerRide", ["2027-01-09", false]); r = await act(TESTER, "answerRide", ["2027-01-09", true]); ok(r.text.includes('"ask":true') && await count() === "0", "changing the answer puts a day back on the count");
r = await get(TESTER, "/"); ok(r.text.includes("Your ride today was taken off the count") && r.text.includes("Reason: We couldn't read your feedback.") && r.text.includes("Write it again by Sat 16 Jan"), "the rider isn't told that a day was taken off");
await shot("26-taken-off", TESTER, "/", "2027-01-09T16:00:00+02:00");
await act(TESTER, "sendRideFeedback", ["2027-01-09", GOOD]); ok(await count() === "1" && !(await get(TESTER, "/")).text.includes("taken off"), "better feedback doesn't count");
await shot("2-my-trips", TESTER, "/", "2027-01-09T16:00:00+02:00");
await shot("3-beta-test", TESTER, "/beta-test", "2027-01-09T16:00:00+02:00");
r = await get(TESTER, "/"); ok(r.text.includes("1 of 3 done") && !r.text.includes("How were your first rides?"), "one day gives a tick, or the questionnaire");
r = await get(ADMIN, "/admin/beta"); ok(r.text.includes("1 of 2 days ridden") && r.text.includes("No trip planned yet") && !r.text.includes(">Ada<"), "the list of testers is wrong");
// Thabo: a trip and one of two days, 1.5 of 3 steps. Piet: nothing. Together 25%.
const stage = (name, n) => r.text.includes(`<dt>${name}</dt><dd class="font-bold">${n}</dd>`);
ok(r.text.includes(">25%</b>") && r.text.includes("<b>50%</b>") && r.text.includes("<b>0%</b>") && stage("No trip planned yet", 1) && stage("Trip planned", 1) && stage("Two days ridden", 0) && stage("Riders in Group 1", 2), "the progress of the test is wrong");
ok((await get(ADMIN, `/admin/rider/${TESTER}`)).text.includes("Last opened today") && (await get(ADMIN, `/admin/rider/${OTHER}`)).text.includes("Last opened 4 days ago"), "a rider's page doesn't say when they last opened the app");
await sql`update travel.riders set email = name || '@example.com' where id in (${TESTER}, ${OTHER})`; await sql`update travel.riders set email = replace(lower(email), ' example', '') where id in (${TESTER}, ${OTHER})`;
ok((await get(ADMIN, `/admin/rider/${OTHER}`)).text.includes('href="mailto:piet@example.com"') && !(await get(TESTER, `/admin/rider/${OTHER}`)).text.includes("piet@"), "an admin can't email a rider, or a rider sees the address");
await sql`delete from travel.agreements where rider_id = ${OTHER} and version = -1`;
r = await get(ADMIN, `/admin/rider/${OTHER}`); ok(!r.text.includes("piet@") && r.text.includes("not confirmed yet"), "an admin sees an address that the rider only gave to log in");
await sql`insert into travel.agreements (rider_id, version, wording) values (${OTHER}, -1, 'For the test')`;
ok(!/Last opened|days ago/.test((await get(TESTER, `/admin/rider/${OTHER}`)).text), "a rider sees when somebody last opened the app");
await shot("12-rider", ADMIN, `/admin/rider/${OTHER}`, "2027-01-09T16:00:00+02:00"); await shot("13-account", TESTER, "/settings/account", "2027-01-09T16:00:00+02:00"); await shot("14-privacy", TESTER, "/privacy", "2027-01-09T16:00:00+02:00");
r = await get(ADMIN, `/admin/beta/${TESTER}`); ok(!r.text.includes("THABO") && r.text.includes("Sat 9 Jan") && r.text.includes("&lt;b&gt;closed"), "an admin sees where a tester rode, or not their feedback");

// ---------- Both days done ----------
await act(TESTER, "answerRide", ["2027-01-08", true]); await act(TESTER, "sendRideFeedback", ["2027-01-08", { time: "About the same", wrong: ["Nothing"], help: "The fuel stops were where the app said, and the road was quiet." }]);
ok((await get(ADMIN, "/admin/beta/answers/ride")).text.includes("2 riding days with feedback"), "the feedback on riding days isn't shown together");
r = await get(TESTER, "/"); ok(r.text.includes("2 of 3 done") && !asks(r) && r.text.includes("How were your first rides?"), "after two days: no tick, still asks, or no questionnaire");
await shot("4-first", TESTER, "/beta-test/first", "2027-01-09T16:00:00+02:00", async (p) => {
  await p.setViewportSize({ width: 360, height: 640 }); ok((await p.getByRole("button", { name: "Later" }).boundingBox()).y < 600, "the first questionnaire doesn't fit on a small phone"); await p.setViewportSize({ width: 390, height: 844 });
  await p.getByRole("button", { name: "Just arrived" }).click(); for (let i = 0; i < 2; i++) { await p.getByRole("button", { name: "Next", exact: true }).click(); await p.waitForTimeout(100); } await p.waitForTimeout(500);
  ok(await p.getByText("Question 2 has no answer yet.").count() === 1, "a missing answer isn't pointed out"); });
r = await act(TESTER, "sendFeedback", ["first", { booked: ["Just arrived"], packed: "Something else" }], "/beta-test/first"); ok(/"missing":2/.test(r.text), "an answer that isn't there is taken");
r = await act(TESTER, "sendFeedback", ["last", {}], "/beta-test/first"); ok(/closed/.test(r.text), "the last questionnaire is open in January");
await act(TESTER, "sendFeedback", ["first", { booked: ["Just arrived", "Made up"], packed: "Partly", other: "  Booking.com <b>for hotels</b>. " }], "/beta-test/first");
await act(TESTER, "sendFeedback", ["first", { booked: ["Just arrived"], packed: "No" }], "/beta-test/first");
ok((await sql`select answers from travel.beta_feedback`).map((x) => x.answers.map((a) => a.a).join("|")).join() === "Just arrived|Partly|Booking.com <b>for hotels</b>.", "the feedback is saved wrong, or twice");
r = await get(TESTER, "/"); ok(r.text.includes("2 of 3 done") && !r.text.includes("How were your first rides?"), "the short questionnaire gives the third tick, or stays");
await shot("5-admin-tester", ADMIN, `/admin/beta/${TESTER}`, "2027-01-09T16:00:00+02:00");
r = await get(ADMIN, `/admin/beta/${TESTER}`); ok(r.text.includes("&lt;b&gt;for hotels") && !r.text.includes("THABO") && !r.text.includes("Remind with"), "an admin sees too much, or a reminder with nothing to do");
ok((await get(ADMIN, `/admin/beta/${OTHER}`)).text.includes("wa.me/?text="), "no reminder for a rider without a trip");

// ---------- Too late for a day, and a rider from before the rule ----------
await sql`delete from travel.beta_days where day = '2027-01-08'`; await sql`update travel.beta_days set answers = null where day = '2027-01-09'`; await sql`delete from travel.settings where key = 'ride_rule_seen'`;
await at("2027-01-10T10:00:00+02:00"); r = await get(TESTER, "/"); ok(r.text.includes("For days you've already confirmed, you can do that until Tue 12 Jan"), "the notice doesn't name the last day"); await shot("27-rule", TESTER, "/", "2027-01-10T10:00:00+02:00", async (p) => { ok(await p.getByRole("button", { name: "Later" }).count() === 1, "the notice has no Later"); });
await act(TESTER, "seenRideRule", []); ok(asks(await get(TESTER, "/")) === "2027-01-08", "a day from before the rule can't be confirmed until 10 January");
await at("2027-01-12T20:00:00+02:00"); r = await get(TESTER, "/"); ok(r.text.includes("Your ride on Sat 9 Jan doesn't count yet") && asks(r) === "2027-01-11", `the last day for feedback is wrong (${asks(r)})`); await act(TESTER, "answerRide", ["2027-01-11", false]);
await shot("28-beta-days", TESTER, "/beta-test", "2027-01-12T20:00:00+02:00");
await at("2027-01-13T06:00:00+02:00"); r = await get(TESTER, "/"); ok(!r.text.includes("count yet"), "a day still asks after the last day"); r = await act(TESTER, "sendRideFeedback", ["2027-01-09", GOOD]); ok(r.text.includes("too late") && await count() === "0", "late feedback counts");
ok((await get(TESTER, "/beta-test")).text.includes("no feedback, so it doesn't count") && (await get(ADMIN, `/admin/beta/${TESTER}`)).text.includes("No feedback, so this day doesn't count"), "a late day isn't explained");
await sql`insert into travel.beta_days (rider_id, day, rode) values (${TESTER}, '2027-01-08', true)`; await sql`update travel.beta_days set answers = '[{"k":"help","q":"x","a":"y"}]' where day < '2027-01-10'`;

// ---------- The trip is deleted: what was done stays ----------
await sql`delete from travel.trips where id = 2001`;
ok((await get(TESTER, "/")).text.includes("2 of 3 done"), "deleting the trip takes a tick away");

// ---------- The end of the test ----------
await at("2027-02-15T08:00:00+02:00");
r = await get(TESTER, "/"); ok(r.text.includes("Your feedback on the beta test"), "the last questionnaire isn't asked on 15 February");
ok((await get(OTHER, "/")).text.includes("Your feedback on the beta test"), "a rider who hasn't ridden isn't asked");
ok((await get(ADMIN, `/admin/beta/${TESTER}`)).text.includes("wa.me/27825550101?text="), "the reminder doesn't go to the tester's own number");
await shot("6-last", TESTER, "/beta-test/last", "2027-02-15T08:00:00+02:00");
await act(TESTER, "sendFeedback", ["last", { plan: "Easy", route: "Well", used: ["Fuel stops", "Made up"], again: "Yes", price: "Up to R80", change: "A dark screen for riding at night." }], "/beta-test/last");
r = await get(TESTER, "/"); ok(r.text.includes("3 of 3 done") && r.text.includes("Your first 6 months are free"), "all three, and still not finished");
r = await get(ADMIN, "/admin"); ok(r.text.includes("1 of 2 riders finished"), "the admin page counts wrong");
r = await get(ADMIN, "/admin/beta"); ok(r.text.includes(">50%</b>") && r.text.includes("<b>100%</b>") && stage("Finished, feedback given", 1) && stage("No trip planned yet", 1), "the progress at the end is wrong");
r = await get(ADMIN, "/admin/beta/answers/last"); ok(/Up to R80<\/span><b>1</.test(r.text) && /Fuel stops<\/span><b>1</.test(r.text) && !r.text.includes("Made up"), "the answers are counted wrong");
await shot("7-admin-list", ADMIN, "/admin/beta", "2027-02-15T08:00:00+02:00"); await shot("8-admin-answers", ADMIN, "/admin/beta/answers/last", "2027-02-15T08:00:00+02:00"); await shot("9-done", TESTER, "/beta-test", "2027-02-15T08:00:00+02:00"); await shot("10-admin", ADMIN, "/admin", "2027-02-15T08:00:00+02:00");

// ---------- Too late ----------
await at("2027-03-01T08:00:00+02:00");
await act(OTHER, "sendFeedback", ["last", { plan: "Easy", route: "Well", again: "Yes", price: "Up to R80" }], "/beta-test/last"); ok(!(await sql`select 1 from travel.beta_feedback where rider_id = ${OTHER}`).length, "feedback comes in after 28 February");
ok(!(await get(ADMIN, `/admin/beta/${OTHER}`)).text.includes("Remind with"), "a reminder after the end");
await at("2027-03-08T08:00:00+02:00");
ok(!(await get(TESTER, "/")).text.includes("Beta test:") && (await get(ADMIN, "/admin/beta")).text.includes("6 months free"), "after the test the line stays, or the admin loses the list");
ok((await get(ADMIN, `/admin/rider/${OTHER}`)).text.includes("Last opened"), "after the test the admin no longer sees when riders last opened the app");

// ---------- The new version before the change of the database ----------
await sql`drop function travel.beta_test(date), travel.beta_progress(date), travel.beta_day_off(bigint, date, text)`; await sql`drop table travel.beta_days, travel.beta_feedback`;
await at("2027-01-09T16:00:00+02:00");
ok((await get(TESTER, "/")).text.includes("My Trips") && (await get(ADMIN, "/admin")).text.includes("Activity in the app") && (await get(ADMIN, "/admin/beta")).text.includes("NEXT_HTTP_ERROR_FALLBACK;404"), "the app needs the new tables");
await browser?.close(); await at(null, false); server = undefined;
await sql.end();
console.log(bad.length ? `${bad.length} of ${checks} checks failed` : `The beta test works, ${checks} checks`);
process.exit(bad.length ? 1 : 0);
