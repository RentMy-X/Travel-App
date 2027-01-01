/*
 * "Where riders live" on the Admin page (Jesse, Dec 30), against the built app (npm run build) and a throwaway database.
 * SHOTS=folder: also saves pictures.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import postgres from "postgres";

const NAME = "where_live", PORT = 3227, PG = "127.0.0.1:5544", URL0 = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
const token = createHash("sha256").update("where").digest("base64url");
// The first rider is the admin (South Africa from db/0035); 21 joined through the form, one joined without it, one is only invited.
await sql`update travel.riders set name = 'Ada', is_admin = true, welcome = 'done', joined_at = now() where id = 1`;
await sql`insert into travel.agreements (rider_id, version, wording) values (1, 999, 'For the test'), (1, -1, 'For the test')`;
await sql`insert into travel.sessions (token, rider_id, seen_on) values (${createHash("sha256").update(token).digest("hex")}, 1, '2027-01-31')`;
let n = 0;
const signUp = async (name, answer, phone, rider = null) => (await sql`insert into travel.signups (response_id, name, phone, answers, sent_at, invited_id) values (${`g${++n}`}, ${name}, ${phone}, ${sql.json([["Your name", name], ["Where do you live?", answer]])}, now(), ${rider}) returning id::int as id`)[0].id;
for (let i = 2; i <= 24; i++) await sql`insert into travel.riders (id, name, welcome, joined_at) values (${i}, ${`Rider ${i}`}, 'done', ${i === 24 ? null : new Date()})`;
const ids = {};
for (let i = 2; i <= 20; i++) ids[i] = await signUp(`Rider ${i}`, ["Jhb", "KZN", "Hartbeespoort", "Cape town"][i % 4], `082 000 00${i + 10}`, i);
ids[21] = await signUp("Rider 21", "Walvis bay", "+264 81 123 4567", 21); ids[22] = await signUp("Rider 22", "Hanoi, Vietnam", "+84 912 345 678", 22);
await signUp("Rider 24", "Durban", "083 555 5555", 24);
const twice = [await signUp("Twice", "Maun", "+27 84 111 2222"), await signUp("Twice", "Botswana", "084 111 2222")], zurich = await signUp("Zoe", "Zurich Switzerland", "0041 79 123 45 67"), lost = await signUp("Lost", "On a farm", "12");

const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: "ignore", detached: true });
process.on("exit", () => { try { process.kill(-server.pid); } catch { /* gone */ } });
for (let i = 0; ; i++) { try { if ((await fetch(`${URL0}/api/health`)).ok) break; } catch { /* not yet */ } assert(i < 80, "The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }
const browser = await createRequire("/")("playwright").chromium.launch();
async function open(path, width = 390, height = 844) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true });
  await ctx.addCookies([{ name: "travel_rider", value: token, domain: "localhost", path: "/" }]);
  await ctx.addInitScript(() => sessionStorage.setItem("opened", "1"));
  const p = await ctx.newPage(); p.errors = []; p.on("pageerror", (e) => p.errors.push(e.message));
  await p.goto(URL0 + path, { waitUntil: "networkidle" }); return p;
}
const shot = async (p, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.waitForTimeout(400); await p.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const text = async (p) => (await p.locator("body").innerText()).replace(/\s+/g, " ");
const has = async (p, ...all) => { const t = await text(p); for (const x of all) assert(t.includes(x), `"${x}" isn't on the screen:\n${t}`); };
const fits = async (p) => {
  const over = await p.evaluate(() => { const nav = document.querySelector("nav a[href=\"/trips/new\"]").getBoundingClientRect().top; return Math.max(...[...document.querySelectorAll("main p, main button")].map((e) => e.getBoundingClientRect().bottom)) - nav; });
  assert(over <= 0, `${p.url()}: ${Math.round(over)} px too long`);
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "wider than the phone");
};

await has(await open("/admin"), "Where riders live 21 of 23 in Africa, 91%");
for (const [w, h] of [[360, 740], [390, 844]]) {
  const p = await open("/admin/where", w, h);
  await has(p, "23 riders joined", "Africa 21 riders 91% South Africa 20 Namibia 1", "Asia 1 rider 4% Vietnam 1", "Not known 1 rider 4%", "Nobody yet in Europe, North America, South America or Oceania.");
  await fits(p); await shot(p, `1-joined-${w}`);
  await p.getByRole("button", { name: "Signed up", exact: true }).tap();
  // 22 riders with a form (one only invited), Twice once, Zoe and Lost.
  await has(p, "25 people signed up", "Africa 22 riders 88% South Africa 20 Botswana 1 Namibia 1", "Europe 1 rider 4% Switzerland 1", "Not known 1 rider 4%"); await shot(p, `2-everyone-${w}`);
  assert.deepEqual(p.errors, []);
}
// Visits to the sign-up page: counted per country, without robots and people who are logged in.
const FB = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/FBIOS;FBAV/490.0]", visit = (country, ua = FB, more = {}) => fetch(`${URL0}/beta`, { headers: { "user-agent": ua, ...(country ? { "x-vercel-ip-country": country } : {}), ...more } }).then((r) => r.text());
for (const c of ["DE", "DE", "DE", "GB", "IT", "ZA", "ZA", "", "US"]) await visit(c);
await visit("FR", "facebookexternalhit/1.1"); await visit("FR", "WhatsApp/2.24"); await visit("FR", "Mozilla/5.0 (compatible; Googlebot/2.1)"); await visit("FR", FB, { cookie: `travel_rider=${token}` }); await visit("FR", FB, { "sec-purpose": "prefetch" });
await new Promise((r) => setTimeout(r, 500));
assert.deepEqual((await sql`select country, n from travel.page_visits order by country`).map((r) => `${r.country}${r.n}`), ["1", "DE3", "GB1", "IT1", "US1", "ZA2"]);
{
  const p = await open("/admin/where", 360, 740); await p.getByRole("button", { name: "Page visits" }).tap();
  await has(p, "9 visits to the sign-up page since", "Europe 5 visits 56% Germany 3", "Africa 2 visits 22% South Africa 2", "North America 1 visit 11%", "Not known 1 visit 11%"); assert(!(await text(p)).includes("Tap to choose"));
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "wider than the phone"); await shot(p, "5-visits"); assert.deepEqual(p.errors, []);
}
// The rider without a form: chosen by the admin.
const p = await open("/admin/where", 360, 740);
await p.getByText("Tap to choose the country").tap(); await p.waitForURL("**/admin/where/r23");
await has(p, "Rider 23", "No answer on the sign-up form"); await fits(p); await shot(p, "3-choose");
await p.getByPlaceholder("Search for a country").fill("switz"); await p.getByRole("radio", { name: "Switzerland" }).tap(); await shot(p, "4-search");
await p.getByRole("button", { name: "Save Switzerland" }).tap(); await p.waitForURL("**/admin/where");
await has(p, "Europe 1 rider 4% Switzerland 1"); assert(!(await text(p)).includes("Not known"));
await has(await open("/admin/rider/23"), "Country Switzerland");
await has(await open("/admin/rider/21"), "Country Namibia");
await has(await open(`/admin/signups/${lost}`), "Country Not known");

// Answers deleted after the test: both counts stay the same, and nothing personal is left.
const del = async (id) => { const q = await open(`/admin/signups/${id}`); await q.getByRole("button", { name: /^Delete .*'s answers$/ }).tap(); await q.getByRole("button", { name: "Delete", exact: true }).tap(); await q.waitForTimeout(700); await q.context().close(); };
for (const id of [ids[21], ids[22], twice[0], twice[1], zurich, lost]) await del(id);
const q = await open("/admin/where");
await has(q, "23 riders joined", "Africa 21 riders", "Vietnam 1", "Namibia 1");
await q.getByRole("button", { name: "Signed up", exact: true }).tap();
await has(q, "25 people signed up", "Botswana 1", "Namibia 1", "Switzerland 1", "Vietnam 1", "Not known 1 rider");
assert(!(await text(q)).includes("Tap to choose")); // nobody left to choose for
assert.deepEqual((await sql`select country, n from travel.signup_counts order by country`).map((r) => `${r.country}${r.n}`), ["1", "BW1", "CH1", "NA1", "VN1"]);
assert.equal((await sql`select 1 from travel.signups where status = 'deleted' and (name is not null or answers is not null or country is not null)`).length, 0, "a deleted sign-up left something");

// Before the database has changed, the rest works.
await sql`drop table travel.page_visits`; assert((await visit("DE")).includes("Riders wanted")); assert(!(await text(await open("/admin/where"))).includes("Page visits"));
await sql`alter table travel.signup_counts rename to away`; await sql`alter table travel.riders rename column country to away`; await sql`alter table travel.signups rename column country to away`;
const old = await text(await open("/admin")); assert(old.includes("Activity in the app") && !old.includes("Where riders live"));
await has(await open("/admin/rider/20"), "Rider 20"); await has(await open("/admin/signups"), "Joined"); await del(ids[20]);
assert.equal((await sql`select status from travel.signups where id = ${ids[20]}`)[0].status, "deleted");
await browser.close(); await sql.end();
console.log("Where riders live, on the screen: all right");
process.exit(0);
