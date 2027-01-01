/*
 * The 6 free months for 75 + 75 riders (Jesse, Dec 31), against the built app (npm run build) and a throwaway database: open, full for
 * South Africa, full for both. SHOTS=folder: also saves pictures.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import postgres from "postgres";
import { actionIds } from "./actionIds.mjs";

const NAME = "offer", PORT = 3231, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS, bad = [];
let checks = 0;
const ok = (yes, what) => { checks++; if (!yes) { bad.push(what); console.log("  FAIL", what); } };
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {}, max: 1 });
const sha = (t, as = "hex") => createHash("sha256").update(t).digest(as), token = (n) => sha(`token ${n}`, "base64url");
const ADMIN = 4, OLD = "2026-12-30T10:00:00Z", NEW = "2027-01-02T10:00:00Z";
const login = async (id) => {
  await sql`insert into travel.agreements (rider_id, version, wording) values (${id}, 999, 'For the test'), (${id}, -1, 'For the test') on conflict do nothing`;
  await sql`insert into travel.sessions (token, rider_id, seen_on) values (${sha(token(id))}, ${id}, '2027-02-20')`;
};
await sql`insert into travel.riders (id, name, is_admin, welcome, joined_at, country) values (${ADMIN}, 'Ada', true, 'done', now(), 'ZA')`; await login(ADMIN);
await sql`select setval(pg_get_serial_sequence('travel.riders', 'id'), 100)`;
let next = 10_000, form = 0; // far from the numbers that the app gives out itself
const join = async (n, country, more = {}) => { const ids = Array.from({ length: n }, () => next++); await sql`insert into travel.riders ${sql(ids.map((id) => ({ id, name: `Rider ${id}`, welcome: "done", joined_at: new Date(), country, free_offer: true, ...more })))}`; return ids; };
const signUp = async (name, lives, phone, at) => (await sql`insert into travel.signups (response_id, name, phone, answers, sent_at) values (${`f${++form}`}, ${name}, ${phone}, ${sql.json([["Your name", name], ["Where do you live?", lives]])}, ${at}) returning id::int as id`)[0].id;

let server;
const stop = async () => { if (server) { try { process.kill(-server.pid); } catch { /* gone */ } if (server.exitCode === null && !server.signalCode) await new Promise((r) => server.once("exit", r)); server = undefined; } };
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
/** Again for each stage: the sign-up page keeps what it counted for a minute. */
async function start(clock = "2027-02-20T10:00:00+02:00") {
  await stop();
  server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, CLOCK: clock, NODE_OPTIONS: `--import ${process.cwd()}/test/clock.mjs`, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: ["ignore", "ignore", process.env.SHOW ? "inherit" : "ignore"], detached: true });
  for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } if (i > 80) throw new Error("The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }
}
const get = async (who, url, init = {}) => { const r = await fetch(URL0 + url, { redirect: "manual", ...init, headers: { ...(who ? { cookie: `travel_rider=${token(who)}` } : {}), ...init.headers } }); return { status: r.status, text: (await r.text()).replaceAll("<!-- -->", "").replaceAll("&#x27;", "'") }; };
const ids = actionIds();
const act = async (name, args, url) => (await get(ADMIN, url, { method: "POST", body: JSON.stringify(args), headers: { "content-type": "text/plain;charset=UTF-8", "next-action": ids[name], accept: "text/x-component", origin: URL0 } })).text;
const link = (text) => text.match(/\/join\/[\w-]{43}/)?.[0];
const invite = async (id) => { const text = await act("inviteFromSignup", [id], `/admin/signups/${id}`), url = link(text); return { text, url, full: url ? (await get(null, url)).text.includes("6 free months is full") : null, offer: /"offer":true/.test(text) }; };
const count = (r, name, n, full) => r.text.includes(`<dt>${name}${full ? '<span class="tag ml-2">Full</span>' : ""}</dt><dd class="font-bold">${n}</dd>`);
const browser = SHOTS ? await createRequire("/")("playwright").chromium.launch() : null;
const shot = async (name, who, url, part) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  const p = await browser.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 });
  if (who) await p.context().addCookies([{ name: "travel_rider", value: token(who), domain: "localhost", path: "/" }]);
  await p.addInitScript(() => sessionStorage.setItem("opened", "1"));
  await p.goto(URL0 + url); await p.waitForTimeout(500);
  if (part) await p.locator(part).first().screenshot({ path: `${SHOTS}/${name}.png` });
  else { if (name.startsWith("full")) await p.setViewportSize({ width: 390, height: await p.evaluate(() => document.body.scrollHeight) }); await p.screenshot({ path: `${SHOTS}/${name}.png` }); }
  await p.context().close();
};

// ---------- Open: 74 from South Africa, plus some who don't count ----------
const za = await join(74, "ZA"), abroad = await join(30, "DE");
await join(1, "ZA", { beta_out: true }); await join(1, "ZA", { blocked: true }); await join(1, "ZA", { joined_at: null });
await start();
let r = await get(null, "/beta"); ok(r.text.includes("Finish the test and get 6 months free") && r.text.includes("the first 75 from other countries") && !r.text.includes("is full"), "the page doesn't show the open offer");
const early = await signUp("Pieter Early", "Durban", "+27 82 000 0001", OLD), late = await signUp("Lerato Late", "Durban", "+27 82 000 0002", NEW);
const german = await signUp("Greta", "Hamburg, Germany", "+49 171 000 0003", NEW), lost = await signUp("Lost", "On a farm", null, NEW), kept = await signUp("Kept", "Durban", "+27 82 000 0004", NEW), ran = await signUp("Ran Out", "Durban", "+27 82 000 0005", NEW);
const again = await signUp("Pieter Early", "Durban", "082 000 0001", NEW);
let i = await invite(kept); ok(i.offer && i.full === false, "an invitation in time has no offer");
const inTime = i.url; i = await invite(ran); ok(i.offer, "an invitation in time has no offer (2)");
const [{ rider: keptId }] = await sql`select invited_id::int as rider from travel.signups where id = ${kept}`, [{ rider: ranId }] = await sql`select invited_id::int as rider from travel.signups where id = ${ran}`;

// ---------- The 75th joins: full for South Africa ----------
za.push(...await join(1, "ZA")); await start();
r = await get(null, "/beta"); ok(r.text.includes("For riders from South Africa this offer is full") && r.text.includes("still open for the first 75 riders who join from other countries") && !/Group [12]|class [AB]/i.test(r.text.replace(/<script.*?<\/script>/gs, "")), "the page is wrong when only South Africa is full");
await shot("page-one-full", null, "/beta", "section[class*=offer]");
ok(!(await get(null, inTime)).text.includes("is full"), "an invitation in time loses the offer");
i = await invite(late); ok(!i.offer && i.full, "a late rider from South Africa gets the offer"); await shot("invitation", null, i.url);
const [{ rider: lateId }] = await sql`select invited_id::int as rider from travel.signups where id = ${late}`;
i = await invite(german); ok(i.offer && i.full === false, "a rider from Germany doesn't get the offer");
const finn = await signUp("Finn", "Oslo, Norway", "+47 912 00 006", NEW), under = async (id, what) => (await get(ADMIN, `/admin/signups/${id}`)).text.includes(`${what}. Signed up`);
ok(await under(finn, "New"), "somebody from Norway isn't under New while there are places");
i = await invite(lost); ok(!i.url && i.text.includes("Choose the country first") && (await sql`select invited_id from travel.signups where id = ${lost}`)[0].invited_id === null, "somebody without a country is invited");
i = await invite(again); ok(i.offer, "who signed up before the limit, and again after it, loses the offer");
i = await invite(early); ok(i.offer, "who signed up before the limit loses the offer");
let t = await act("freshLink", [keptId], "/admin"); ok(/"offer":true/.test(t) && !(await get(null, link(t))).text.includes("is full"), "a new link in place of one that works loses the offer");
await sql`update travel.links set expires_at = now() - interval '1 hour' where rider_id = ${ranId}`;
t = await act("freshLink", [ranId], "/admin"); ok(/"offer":false/.test(t) && (await get(null, link(t))).text.includes("is full"), "a new invitation after the old one ran out still has the offer");
ok((await get(ADMIN, "/admin/invite")).text.includes("Where do they live?"), "inviting by name doesn't ask the country");
t = await act("invite", ["Nina"], "/admin/invite"); ok(t.includes("Choose the country first"), "an invitation by name without a country");
t = await act("invite", ["Nina", "ZA"], "/admin/invite"); ok(/"offer":false/.test(t), "an invitation by name in South Africa has the offer"); t = await act("invite", ["Nils", "SE"], "/admin/invite"); ok(/"offer":true/.test(t), "an invitation by name abroad has no offer");
// Somebody leaves: it stays full.
await sql`update travel.riders set beta_out = true where id = ${za[0]}`; await start();
ok((await get(null, "/beta")).text.includes("For riders from South Africa this offer is full"), "it opens again when somebody leaves");

// ---------- What riders of both groups see, and an admin ----------
await sql`update travel.riders set joined_at = now(), welcome = 'done' where id in (${lateId}, ${keptId})`; await login(lateId); await login(keptId);
r = await get(keptId, "/"); ok(r.text.includes("Beta test: 0 of 3 done") && r.text.includes("for 6 months free") && (await get(keptId, "/beta-test")).text.includes("Do these three things"), "a rider with the offer doesn't see the three steps");
r = await get(lateId, "/"); ok(r.text.includes("Your feedback on the beta test") && !r.text.includes("Beta test:") && !/6 months|free months|Group [12]/.test(r.text), "a rider without the offer reads about it, or gets no questionnaire");
ok((await get(lateId, "/beta-test")).text.includes("NEXT_HTTP_ERROR_FALLBACK;404"), "a rider without the offer opens the three steps");
await get(lateId, "/", { method: "POST", body: JSON.stringify(["last", { plan: "Easy", route: "Well", used: [], again: "Yes", price: "Up to R80" }]), headers: { "content-type": "text/plain;charset=UTF-8", "next-action": ids.sendFeedback, origin: URL0 } });
r = await get(lateId, "/beta-test/last"); ok(r.text.includes("your feedback was sent") && !r.text.includes("months") && r.text.includes("My Trips"), "after the questionnaire a rider without the offer reads about it");
r = await get(ADMIN, "/admin/beta"); const body = r.text;
ok(count(r, "South Africa", "75 of 75", true) && count(r, "Other countries", "30 of 75") && count(r, "South Africa", "1") && count(r, "Other countries", "0") && body.includes("All riders") && body.includes("Questionnaire answered"), "the groups are counted wrong");
await shot("full-admin", ADMIN, "/admin/beta"); await shot("admin", ADMIN, "/admin/beta");
r = await get(ADMIN, `/admin/beta/${lateId}`); ok(r.text.includes("Group 2: without the free months") && !r.text.includes("Remind") && r.text.includes("Up to R80"), "the admin's page of a rider without the offer is wrong");
ok((await get(ADMIN, `/admin/rider/${lateId}`)).text.includes("Group 2: without") && (await get(ADMIN, `/admin/rider/${keptId}`)).text.includes("Group 1: can earn"), "a rider's page doesn't say the group");

// ---------- Full for both ----------
abroad.push(...await join(45, "US")); await start();
r = await get(null, "/beta"); ok(r.text.includes("You're still welcome to join") && r.text.includes("that offer has ended") && !r.text.includes("get 6 months free") && r.text.includes("Sign up to test"), "the page is wrong when it's full for both");
await shot("page-full", null, "/beta", "section[class*=offer]");
ok(await under(finn, "On the Waiting List"), "somebody from abroad is still under New once their places are taken");
i = await invite(lost); ok(i.url && i.full, "somebody without a country can't be invited once both are full");
ok(!(await get(ADMIN, "/admin/invite")).text.includes("Where do they live?"), "inviting by name still asks the country");
t = await act("invite", ["Olga"], "/admin/invite"); ok(/"offer":false/.test(t), "an invitation by name still has the offer");

// ---------- The new version before the change of the database ----------
await sql`drop table travel.offer_full`; await sql`alter table travel.riders drop column free_offer`; await sql.unsafe((await import("node:fs")).readFileSync("db/0038_beta_out.sql", "utf8")); await start();
ok((await get(null, "/beta")).text.includes("Finish the test and get 6 months free") && (await get(keptId, "/")).text.includes("My Trips"), "the app needs the new table");
t = await act("invite", ["Olaf"], "/admin/invite"); ok(/"offer":true/.test(t) && !(await get(null, link(t))).text.includes("is full"), "nobody can be invited before the change of the database");
await browser?.close(); await stop(); await sql.end();
console.log(bad.length ? `${bad.length} of ${checks} checks failed` : `The free months work, ${checks} checks`);
process.exit(bad.length ? 1 : 0);
