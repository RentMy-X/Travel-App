/*
 * Can one rider reach another rider's things? Runs against the built app (npm run build) and a throwaway database (test/db.sh).
 *
 *   node test/isolation.mjs            both locks on, as it is live
 *   node test/isolation.mjs app-only   the lock in the database switched off: the app's own checks must be enough
 *
 * Every page, address and action is found in the code itself. One that has no check in the lists below makes this fail, so that
 * nothing new can go live unchecked. Each is tried with somebody else's numbers by another rider, an admin, someone whose login ended
 * and someone without a login; afterwards not one row of the owner may have changed, and none of it may be in the answer.
 * The owner tries it too, to prove that the try itself works.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { globSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { actionIds, ACTION_FILES } from "./actionIds.mjs";
import { JPEG, seed, snapshot, TABLES, uuid } from "./seed.mjs";

const appOnly = process.argv[2] === "app-only";
const NAME = appOnly ? "iso_app" : "iso", PORT = appOnly ? 3212 : 3211, PG = "127.0.0.1:5544";
const bad = [];
let checks = 0;
const ok = (yes, what) => { checks++; if (!yes) { bad.push(what); console.log("  FAIL", what); } };

// ---------- What there is, from the code ----------
const route = (f) => "/" + f.replace(/^src\/app\/?/, "").replace(/\/?(page|route)\.tsx?$/, "");
const pages = globSync("src/app/**/page.tsx").map(route), apis = globSync("src/app/**/route.{ts,tsx}").map(route);

// ---------- What each is tried with. `o`: the first number of the owner's rows (see seed.mjs) ----------
/** see: what the owner sees there (so the others must not). open: for everybody. list: a page that everybody has, each with their own things. fixed: the same text for everybody, with nothing of a rider in it. */
const ago = (n) => new Date(Date.now() + 72e5 - n * 864e5).toISOString().slice(0, 10);
const PAGES = {
  "/": { list: true }, "/login": { open: true }, "/unlock": { open: true }, "/offline": { open: true }, "/beta": { open: true }, "/privacy": { open: true }, "/join/[token]": { open: true, url: () => `/join/${"x".repeat(43)}` },
  "/welcome": { list: true }, "/welcome/tour": { list: true }, "/preview": { list: true, fixed: true }, "/tips": { list: true }, "/tips/[id]": { url: (o) => `/tips/${o + 1}` }, "/tips/[id]/question": { url: (o) => `/tips/${o + 1}/question` }, "/tips/[id]/dispute": { url: (o) => `/tips/${o + 1}/dispute`, bare: true }, "/beta-test": { list: true }, "/report": { list: true, plain: true }, "/beta-test/[form]": { list: true, url: () => "/beta-test/first" }, "/beta-test/ride/[day]": { list: true, url: () => `/beta-test/ride/${ago(1)}` }, "/trips/new": { list: true },
  "/settings": { list: true }, "/settings/account": { list: true }, "/settings/checklist": { list: true }, "/settings/choices": { list: true }, "/settings/clothing": { list: true }, "/settings/level": { list: true, plain: true }, "/settings/units": { list: true, plain: true }, "/settings/more": { list: true, plain: true }, "/settings/more/hours": { list: true, plain: true }, "/settings/more/day": { list: true, plain: true }, "/settings/more/trips": { list: true, plain: true },
  "/settings/packing": { list: true }, "/settings/skipped": { list: true }, "/settings/clothing/[id]": { url: (o) => `/settings/clothing/${o + 1}` }, "/settings/packing/item/[id]": { url: (o) => `/settings/packing/item/${o + 1}` },
  "/settings/vehicle/[id]": { url: (o) => `/settings/vehicle/${o + 1}` },
  "/settings/packing/default": { admin: "What every new rider starts with" }, "/settings/packing/default/[id]": { admin: "Take it off the Default list", url: () => "/settings/packing/default/1" },
  "/admin": { admin: "Activity in the app", shows: true }, "/admin/active": { admin: "Riders who opened the app that day" }, "/admin/where": { admin: "From the sign-up form" }, "/admin/where/unknown": { admin: "Choose the country of these riders", shows: true }, "/admin/where/[who]": { admin: "Your choice always wins", url: (o) => `/admin/where/r${o / 1000}`, shows: true }, "/admin/invite": { admin: "So you know whose link it is" }, "/admin/tips": { admin: "Tips to check", shows: true }, "/admin/tips/questions": { admin: "About tips, the newest first", shows: true }, "/admin/warning": { admin: "Riders accept it before they can use the app", shows: true }, "/admin/names": { admin: "View in Google Sheets", shows: true }, "/admin/names/[id]": { admin: "Take it off the list", url: () => "/admin/names/1" }, "/admin/signups": { admin: "Riders who want to join the test", shows: true }, "/admin/signups/connect": { admin: "Make the script" }, "/admin/signups/[id]": { admin: "Put on hold and Decline only change this list", url: (o) => `/admin/signups/${o + 1}`, shows: true }, "/admin/beta": { admin: "Trip planned, two days ridden", shows: true }, "/admin/beta/[id]": { admin: "Two days ridden", url: (o) => `/admin/beta/${o / 1000}`, shows: true }, "/admin/beta/answers/[form]": { admin: "Did you pack with the app's packing list?", url: () => "/admin/beta/answers/first", shows: true }, "/admin/rider/[id]": { admin: "Remove", url: (o) => `/admin/rider/${o / 1000}`, shows: true },
  ...Object.fromEntries(Object.entries({
    "": "", "/add": "/add", "/check": "/check", "/details": "/details", "/details/sleep": "/details/sleep", "/details/stops": "/details/stops", "/map": "/map", "/fuel": "/fuel", "/pack": "/pack", "/pack/add": "/pack/add", "/pack/off/[item]": "/pack/off/ITEM", "/pack/item/[item]": "/pack/item/iITEM", "/review": "/review", "/today": "/today",
    "/day/[leg]": "/day/LEG", "/day/[leg]/beeline": "/day/LEG/beeline", "/day/[leg]/beeline/parts": "/day/LEG/beeline/parts", "/day/[leg]/change": "/day/LEG/change", "/day/[leg]/map": "/day/LEG/map", "/day/[leg]/road": "/day/LEG/road?from=10&to=20", "/day/[leg]/roads": "/day/LEG/roads", "/day/[leg]/stretch": "/day/LEG/stretch?from=10&to=20&is=gravel", "/day/[leg]/sleep": "/day/LEG/sleep", "/day/[leg]/stop/[n]": "/day/LEG/stop/0", "/rest/[leg]": "/rest/LEG",
  }).map(([p, u]) => [`/trips/[id]${p}`, { url: (o) => `/trips/${o + 1}${u.replace("ITEM", o + 1).replace("LEG", o + 1)}`, bare: ["/fuel", "/today", "/rest/[leg]", "/day/[leg]/sleep"].includes(p) }])),
};
const place = (n) => ({ name: n, lat: -28.5, lon: 28.5 });
const json = (body, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json" } });
/** For the addresses: the tries, and whether the owner's own try works without the map services (`net`: it needs them). */
const APIS = {
  "/api/health": { open: true, tries: () => [["/api/health"]] },
  "/api/signups": { open: true, tries: (o) => [["/api/signups", json({ key: "x".repeat(43), rows: [] })], ["/api/signups", json({ key: "x".repeat(43), rows: [{ id: `g${o}`, at: "2026-12-28T10:00:00Z", answers: [["Your name", "Taken over"]] }] })], ["/api/signups", json({ rows: [] })]] },
  "/api/tile/[z]/[x]/[y]": { any: true, tries: () => [["/api/tile/5/18/18"]] },
  "/api/roads/[z]/[x]/[y]": { any: true, tries: () => [["/api/roads/9/299/295"]] },
  "/api/alerts": { list: true, tries: () => [["/api/alerts"]] },
  "/api/route-km": { any: true, tries: () => [["/api/route-km", json({})]] },
  "/api/tips/near": { any: true, tries: () => [["/api/tips/near"]] },
  "/api/here": { any: true, tries: () => [["/api/here"]] },
  "/api/tips": { list: true, tries: (o) => [["/api/tips"], ["/api/tips", json({ client_id: uuid(o + 1), deleted: true })], ["/api/tips", json({ client_id: uuid(o + 1), lat: 1, lon: 1, type: "food", place: "Taken over", note: "Taken over" })],
    ["/api/tips", json({ client_id: uuid(o + 4), lat: 1, lon: 1, type: "road", place: "Taken over", photo: null })], ["/api/tips", json({ client_id: uuid(o + 4), deleted: true })]] },
  "/api/tips/[id]": { list: true, tries: (o) => [[`/api/tips/${o + 1}`, json({ lat: 1, lon: 1, type: "food", place: "Taken over", note: "x", photo: null, seen: "" }, "PUT")]] },
  "/api/tips/[id]/photo": { photo: true, tries: (o) => [[`/api/tips/${o + 1}/photo`], [`/api/tips/${o + 2}/photo`], [`/api/tips/${o + 3}/photo`]] },
  "/trips/[id]/pdf": { tries: (o) => [[`/trips/${o + 1}/pdf`]] },
  "/settings/packing/file": { list: true, tries: () => [["/settings/packing/file"]] },
  "/trips/[id]/pack/pdf": { tries: (o) => [[`/trips/${o + 1}/pack/pdf`]] },
  ...Object.fromEntries([["alerts", "GET"], ["gpx", "GET"], ["names", "POST"], ["plan", "POST"], ["road", "POST"], ["roads", "GET"], ["stretch", "GET"], ["towns", "GET"], ["twisty", "POST"], ["wind", "GET"]].map(([n, method]) => [`/api/legs/[id]/${n}`, { net: true, tries: (o) => [[`/api/legs/${o + 1}/${n}`, method === "POST" ? json({}) : {}]] }])),
  "/api/legs/[id]/stations": { net: true, tries: (o) => [[`/api/legs/${o + 1}/stations?km=100`], [`/api/legs/${o + 1}/stations`, json({ action: "skip", station: { lat: -28, lon: 28, label: "x" }, km: 100 })], [`/api/legs/${o + 1}/stations`, json({ action: "reset" })]] },
  ...Object.fromEntries([["change", { pace: "leisurely" }], ["replan", { nights: 1 }], ["stops", {}], ["towns", { keep: true }]].map(([n, b]) => [`/api/trips/[id]/${n}`, { net: true, tries: (o) => [[`/api/trips/${o + 1}/${n}`, json(b)], [`/api/trips/${o + 1}/${n}`, { ...json(b), headers: { "content-type": "application/json", accept: "application/x-ndjson" } }],
    ...(n === "change" ? [{ pace: "own", own: 100 }, { day: o + 1, own: 100 }, { day: o + 1, own: null }, { scenic: false }].map((x) => [`/api/trips/${o + 1}/change`, json(x)]) : [])] }])),
};
const item = (name, more = {}) => ({ name, category: "Electronics", important: true, ...more });
const change = { name: "Taken over", category: "Electronics", important: true, onBike: true, when: { cond: "hot", cond_value: "25", activities: ["Hiking"] }, amount: { days: null, qty: 7 } };
const plan = (o) => ({ shape: "oneway", start: place("A"), destination: place("B"), via: [], suggest: false, there: [], back: [], loop: [], bikeId: o + 1, pace: "longer", dated: true, startDate: "2027-05-01", endDate: "", stayNights: 1, month: null, group: false, camping: false, support: true, name: "Taken over" });
const draft = (o) => ({ kind: "Leisure", direction: "sameday", mode: "moto_support", carId: o + 2, bikeId: o + 1, start: place("A"), destination: place("B"), via: [], stops: [], startDate: "2027-05-01", endDate: "2027-05-01", legModes: [], accommodation: [], activities: [], name: "Taken over" });
const form = (o) => ({ form: o });
/** For the actions: the tries. own: changes the owner's rows when the owner does it. self: works on whoever asks. net: needs the map services. admin: only for admins. door: for people who aren't logged in. */
const own = (...tries) => ({ own: true, tries }), more = (x, ...tries) => ({ ...x, tries });
const ACTIONS = {
  searchPlaces: more({ net: true }, () => ["Li"]), createTrip: more({ bikes: true }, (o) => [draft(o)]), createPlannedTrip: more({ bikes: true }, (o) => [plan(o)]),
  copyTrip: own((o) => [o + 1]), resetTrip: own((o) => [o + 1]), removeTripFamily: own((o) => [o + 1], (o) => [o + 3], (o) => [o + 1, true]), deleteTripVersion: own((o) => [o + 1]), deleteTrip: own((o) => [o + 1]), removeTrip: own((o) => [o + 2]),
  refreshWeather: more({ net: true }, (o) => [o + 1]), moveTrip: own((o) => [o + 1, "2027-06-01"]), saveSleepAndPlans: own((o) => [o + 1, [{ id: o + 1, accommodation: "Hotel" }], ["Taken over"]]),
  setSupportVehicle: own((o) => [o + 1, true]), setPace: own((o) => [o + 1, "leisurely"]), setGroup: own((o) => [o + 1, true]), setGroupLevel: own((o) => [o + 1, "experienced"]), setCamping: own((o) => [o + 1, true]), addTripItem: own((o) => [o + 1, item("Taken over")], (o) => [o + 1, item("Taken over", { once: true })], (o) => [o + 1, item("Taken over"), true]), packAnyway: own((o) => [o + 1, { on: "clothes", id: o + 1 }], (o) => [o + 1, { on: "own", id: o + 1 }]), keepItem: own((o) => [o + 90]), renameItem: own((o) => [o + 90, "Taken over", "Electronics"]),
  setItem: own((o) => [o + 1, { packed: true, qty: 7 }]), takeOffItem: own((o) => [o + 1, true, false]), changeItem: own((o) => [{ on: "own", id: o + 1 }, change], (o) => [{ on: "own", id: o + 1 }, change, o + 1], (o) => [{ on: "clothes", id: o + 1 }, change, o + 1]), setOnDefault: more({ admin: true }, () => [ADMIN + 1, true]), appAmount: more({ reads: true }, (o) => [o + 1]), checkItem: own((o) => [o + 1, true]), haveEverything: own((o) => [o + 1]), setCheck: own((o) => [o + 1, true]), addCheck: own((o) => [o + 1, "Taken over", true]),
  nextDayTank: own((o) => [o + 1, { dest_fuel: false, final_gap_km: 90, max_km: 300 }]), planLegFuel: more({ net: true }, (o) => [o + 1]), fuelContext: more({ reads: true }, (o) => [o + 1]), allowStation: own((o) => [o + 1]), repairStopNames: more({ net: true }, (o) => [o + 1]),
  setLegVehicle: own((o) => [o + 1, o + 3]), setTripBike: own((o) => [o + 1, o + 3]), setLegVia: own((o) => [o + 1, [place("Taken over")]]), saveStops: more({ reads: true }, (o) => [o + 1, [], "x"]), directDay: more({ reads: true }, (o) => [o + 1]), dropMorningVisit: more({ reads: true }, (o) => [o + 1]), rideOnAfterVisit: more({ reads: true }, (o) => [o + 1]), sleepAtVisit: more({ reads: true }, (o) => [o + 1]), passSideRoad: more({ reads: true }, (o) => [o + 1, { lat: -27.2, lon: 28.2 }]), rideSideRoad: more({ reads: true }, (o) => [o + 1, { lat: -27.2, lon: 28.2 }]),
  setRouteChoice: more({ net: true }, (o) => [o + 1, "short"]), setFerryChoice: more({ net: true }, (o) => [o + 1, "road"]), setDayRoads: more({ net: true }, (o) => [o + 1, "tar"]), setTripRoads: own((o) => [o + 1, "gravel"]), setFerryTime: own((o) => [o + 1, "half"]), setTwisty: own((o) => [o + 1, "keep"]), acceptOverLimit: own((o) => [o + 1, true]), keepShortDay: own((o) => [o + 1, true]), setBreaks: own((o) => [o + 1, 60]), balanceTowns: more({ net: true }, (o) => [o + 1, o + 2]), townFit: more({ reads: true }, (o) => [o + 1, place("Taken over")]),
  moveOvernight: own((o) => [String(o + 1), String(o + 2), place("Taken over")]), changeDayEnd: own((o) => [o + 1, place("Taken over"), null, "endHere"]), restDayTravel: own((o) => [o + 3, "2027-01-01", place("Taken over"), null]), makeRestDay: own((o) => [o + 1, "push"]),
  addOvernightStop: own((o) => [o + 1, place("Taken over"), "push", null, 1, true, null]), addTripDays: own((o) => [o + 1, { kind: "nights", legId: o + 1, nights: 1 }], (o) => [o + 1, { kind: "stop", legId: o + 1, place: place("Taken over"), nights: 1, accommodation: null }]),
  neverPack: own((o) => [o + 1, o + 1]), finishReview: own((o) => [o + 1, "Taken over"]), saveVehicle: own((o) => [form({ id: o + 1, name: "Taken over", kind: "motorcycle", refuel_km: 100, max_km: 120 })]), setRuleActive: own((o) => [o + 1, false]),
  saveLaundryDays: more({ self: true }, () => [form({ laundry_days: 3 })]), saveAllModes: more({ self: true }, () => [form({ all_modes: "on" })]), saveMaxDayKm: more({ self: true }, () => [form({ max_day_km: 333 })]), saveRideHours: more({ self: true }, () => [form({ max_ride_hours: 7.5 })]), saveLevel: more({ self: true }, () => ["experienced"]), saveUnits: more({ self: true }, () => [{ dist: "mi", temp: "F" }]), saveTripSort: more({ self: true }, () => ["name"]), saveTwistyList: more({ self: true }, () => [true]), saveGravelList: more({ self: true }, () => [true]), tellRoad: more({ net: true }, (o) => [o + 1, 10, 20, "tar"]),
  importList: more({ self: true }, (o) => [form({ file: new File([`List,Name,Heading,App number\nMy list,Taken over,Electronics,i${o + 1}\nMy list,Taken over too,Clothing,c${o + 1}\nDefault list,Taken over,Electronics,d1\n`], "list.csv") })]),
  addListItem: more({ self: true }, () => ["own", item("Taken over")]), setOwnActive: own((o) => [o + 1, false]), deleteDefaultItem: more({ admin: true }, () => [1]), saveCheckTemplate: own((o) => [form({ id: o + 1, text: "Taken over" })]),
  addActivity: more({ self: true }, () => ["Fishing trip"]), deleteOption: more({ self: true }, (o) => ["activity", `${markOf(o)}-Fishing`]), applyReplan: own((o) => [o + 1, { stops: [{ place: place("Taken over"), nights: 1, accommodation: null, added: true, keep: false }], legs: [{ from: place("A"), to: place("B"), via: [], keepLegId: o + 1 }], choices: [{ key: "home_earlier", start: "2027-05-01" }], delta: 0, destStop: 0 }, "home_earlier"]),
  setFixedDays: own((o) => [o + 1, true]), undoNewTowns: more({ reads: true }, (o) => [o + 1]),
  answerRide: own(() => [ago(1), false]), sendRideFeedback: own(() => [ago(2), { time: "Longer", wrong: ["Nothing"], help: "Taken over, and long enough to count as feedback." }]), seenRideRule: more({ self: true }, () => []), takeDayOff: more({ admin: true }, (o) => [o / 1000, ago(1), "Taken over"]), sendFeedback: more({ self: true }, () => ["first", { packed: "Yes" }], () => ["last", {}]),
  renameTrip: own((o) => [o + 1, "Taken over"]),
  login: more({ door: true }, () => ["nobody@example.com", "wrong password"]), join: more({ door: true }, () => ["x".repeat(43), "a@example.com", "a long password"]), spareKey: more({ door: true }, () => ["wrong", "a@example.com", "a long password"]),
  leave: more({ self: true, last: true }, () => [false], () => [true]), changeMyLogin: more({ self: true }, () => ["wrong password", { email: "taken@example.com" }]), deleteMyAccount: more({ self: true }, () => ["wrong password"]),
  understood: more({ self: true }, () => [1]), confirmMyEmail: more({ self: true }, () => ["taken@example.com", "wrong password"]), tourDone: more({ self: true }, () => []), saveFirstBike: more({ self: true }, () => [{ name: "Bike", icon: "classic", color: "red", max: 300, refuel: 200, day: 300 }]),
  invite: more({ admin: true }, () => ["Taken over"]), freshLink: more({ admin: true }, (o) => [o / 1000]), block: more({ admin: true }, (o) => [o / 1000, true]), betaOut: more({ admin: true }, (o) => [o / 1000, true]), makeAdmin: more({ admin: true }, (o) => [o / 1000, true]), remove: more({ admin: true }, (o) => [o / 1000]),
  askRider: more({ admin: true }, (o, seen) => [o + 1, seen, "Where is it?"]), answerQuestion: more({ own: true }, (o) => [o + 1, "Here", "Taken over"]),
  judgeTip: more({ admin: true }, (o, seen) => [o + 1, seen, true]), judgeRoad: more({ admin: true }, (o) => [o + 1, true]),
  thanked: more({ reads: true }, (o) => [[o + 4], [o + 2]]), answerTip: more({ reads: true }, (o) => [o + 1, true], (o) => [o + 4, false, "nonsense", "Taken over"]), settleDispute: more({ admin: true }, () => [OTHER + 4, "2100-01-01", true]),
  saveTownName: more({ admin: true }, () => [2, null, "Taken over", "Port Elizabeth"], () => [0, { map: "Clarens", lat: -28.51, lon: 28.42 }, "Taken over", "Clarens"]), removeTownName: more({ admin: true }, () => [3]),
  judgeSignup: more({ admin: true }, (o) => [o + 1, "declined"]), inviteFromSignup: more({ admin: true }, (o) => [o + 1]), removeSignup: more({ admin: true }, (o) => [o + 1]), connectForm: more({ admin: true }, () => []), chooseCountry: more({ admin: true }, (o) => [`r${o / 1000}`, "NA"], (o) => [`s${o + 1}`, "NA"]),
};
const LISTED = [["page", pages, PAGES], ["address", apis, APIS], ["action", ACTION_FILES.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/^export async function (\w+)/gm)].map((m) => m[1])), ACTIONS]];
for (const [what, inCode, list] of LISTED) {
  for (const x of inCode) ok(x in list, `${what} ${x} has no check here`);
  for (const x of Object.keys(list)) ok(inCode.includes(x), `${what} ${x} is no longer in the code`);
}
// Only two files may use the database without saying who the rider is, and "use server" files must all be known here.
for (const f of globSync("src/**/*.{ts,tsx}")) {
  const s = readFileSync(f, "utf8");
  if (/from "(@\/lib|\.)\/rawDb"/.test(s)) ok(["src/lib/db.ts", "src/lib/riders.ts"].includes(f), `${f} uses the database without a rider`);
  if (/^\s*"use server"/m.test(s)) ok(ACTION_FILES.includes(f), `${f} has actions that aren't checked`);
  if (/travel\.(riders|sessions|links|tries|usage|agreements)\b/.test(s.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ""))) ok(["src/lib/riders.ts", "src/lib/signups.ts"].includes(f), `${f} reads logins`);
  if (/travel\.signup/.test(s)) ok(f === "src/lib/signups.ts", `${f} reads sign-ups`);
}
if (bad.length) process.exit(1);

// ---------- A database and the app ----------
const run = (...a) => execFileSync("test/db.sh", a, { stdio: "inherit" });
run("start"); run("fresh", NAME);
const sql = postgres(`postgres://postgres@${PG}/${NAME}`, { onnotice() {} });
if (appOnly) for (const { t } of await sql`select tablename as t from pg_tables where schemaname = 'travel'`) await sql.unsafe(`alter table travel.${t} disable row level security`);
const server = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env: { ...process.env, DATABASE_URL: `postgres://travel_app@${PG}/${NAME}`, APP_PASSCODE: "test-passcode", GEOAPIFY_KEY: "", GEOAPIFY_API_KEY: "" }, stdio: ["ignore", "ignore", "pipe"], detached: true });
const errors = []; server.stderr.on("data", (d) => errors.push(String(d)));
const stop = () => { try { process.kill(-server.pid); } catch { /* gone */ } };
process.on("exit", stop);
for (let i = 0; ; i++) { try { if ((await fetch(`http://localhost:${PORT}/api/health`)).ok) break; } catch { /* not yet */ } if (i > 60) throw new Error("The app didn't start"); await new Promise((r) => setTimeout(r, 250)); }

/** Olive disputes a shared tip of Otto's. */
const dispute = () => sql`insert into travel.tip_answers (tip_id, rider_id, agrees, reason, note) values (${OTHER + 4}, 2, false, 'gone', 'OLIVE-Dispute') on conflict do nothing`;
// Owner: Olive. Trying: Otto (a rider), Ada (an admin), Bob (blocked), someone whose login doesn't exist, and nobody.
const OWNER = 2000, OTHER = 3000, ADMIN = 4000;
const markOf = (o) => ({ 2000: "OLIVE", 3000: "OTTO", 4000: "ADA" })[o];
const token = (n) => createHash("sha256").update(`token ${n}`).digest("base64url");
const scramble = (t) => createHash("sha256").update(t).digest("hex");
const PASSWORD = `scrypt$${"A".repeat(24)}$${"A".repeat(43)}=`; // the right shape, and no password fits
async function people() {
  await sql`delete from travel.tips`;
  await sql`delete from travel.riders where id > 1`;
  for (const [id, name, admin, blocked] of [[2, "Olive", false, false], [3, "Otto", false, false], [4, "Ada", true, false], [5, "Bob", false, true]]) {
    await sql`insert into travel.riders (id, name, email, password, is_admin, blocked, welcome, joined_at) values (${id}, ${name}, ${`${name}@example.com`}, ${PASSWORD}, ${admin}, ${blocked}, 'done', now())`;
    await sql`insert into travel.agreements (rider_id, version, wording) values (${id}, 999, 'For the test'), (${id}, -1, 'For the test')`;
    await login(id);
  }
}
await sql`select setval(pg_get_serial_sequence('travel.riders', 'id'), 100)`;
const login = (id) => sql`insert into travel.sessions (token, rider_id, seen_on) values (${scramble(token(id))}, ${id}, (now() + interval '2 hours')::date) on conflict (token) do nothing`;
await people();
await seed(sql, 2, OWNER, "OLIVE"); await seed(sql, 3, OTHER, "OTTO"); await seed(sql, 4, ADMIN, "ADA"); await dispute();
const cookie = (t) => (t ? { cookie: `travel_rider=${t}` } : {});
const TRY = [["another rider", token(3), 3], ["an admin", token(4), 4], ["a blocked rider", token(5), 5], ["a login that ended", token(99)], ["nobody", null]];
const get = async (t, url, init = {}) => {
  const r = await fetch(`http://localhost:${PORT}${url}`, { redirect: "manual", ...init, headers: { ...cookie(t), ...init.headers } });
  const buf = Buffer.from(await r.arrayBuffer());
  const set = r.headers.getSetCookie().find((c) => c.startsWith("travel_rider=")) ?? "";
  return { status: r.status, set, token: /^travel_rider=([\w-]{43});/.exec(set)?.[1], to: r.headers.get("location") ?? "", type: r.headers.get("content-type") ?? "", text: buf.toString("latin1"), buf };
};
const ids = actionIds();
const manifest = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")).node;
/** Send an action the way the app does. */
const act = async (t, name, args, url) => {
  const f = args.find((a) => a?.form)?.form;
  let body, headers = {};
  if (f) { body = new FormData(); for (const [k, v] of Object.entries(f)) body.append(`_1_${k}`, v instanceof File ? v : String(v)); body.append("0", '["$K1"]'); }
  else { body = JSON.stringify(args); headers = { "content-type": "text/plain;charset=UTF-8" }; }
  return get(t, url, { method: "POST", body, headers: { ...headers, "next-action": ids[name], accept: "text/x-component", origin: `http://localhost:${PORT}` } });
};
/** A screen of the asker's own from which the action can be sent. */
const from = (name, o) => {
  const w = Object.keys(manifest[ids[name]].workers).filter((x) => x.endsWith("/page")).map((x) => x.replace(/^app/, "").replace(/\/page$/, "") || "/");
  const p = w.find((x) => !x.includes("[")) ?? w[0];
  return p.replace("/trips/[id]", `/trips/${o + 1}`).replace("[item]", o + 1).replace("[leg]", o + 1).replace("[n]", "1").replace("[id]", o + 1).replace("[token]", "x".repeat(43));
};
const row = async (id) => JSON.stringify(await sql`select id, name, email, password, is_admin, blocked, beta_out, welcome, country, (select count(*) from travel.links l where l.rider_id = r.id) as links, (select count(*) from travel.sessions s where s.rider_id = r.id) as phones from travel.riders r where id = ${id}`);
const state = async () => ({ ...(await snapshot(sql, 2)), rider: [await row(2)], defaults: [JSON.stringify(await sql`select * from travel.default_items order by id`)], names: [JSON.stringify(await sql`select * from travel.town_names order by id`)], signups: [JSON.stringify(await sql`select id, response_id, name, phone, answers, status, invited_id, country from travel.signups order by id`), JSON.stringify(await sql`select key from travel.signup_key`)] });
const diff = (a, b) => Object.keys(a).filter((t) => JSON.stringify(a[t]) !== JSON.stringify(b[t]));
await signups();
let before = await state();
const untouched = async (what) => { const now = await state(), d = diff(before, now); ok(!d.length, `${what}: changed the owner's ${d.join(", ")}`); if (d.length) { await reset(); } };
async function signups() {
  await sql`delete from travel.signups`;
  await sql`insert into travel.signups (id, response_id, name, phone, answers, sent_at) values (${OWNER + 1}, ${`g${OWNER}`}, 'OLIVE-Signup', '082 123 4567', ${sql.json([["Your name and surname", "OLIVE-Signup"], ["Where do you live?", "OLIVE-Town"]])}, '2026-12-28T10:00:00Z')`;
}
async function reset() { await people(); await signups(); await seed(sql, 2, OWNER, "OLIVE"); await seed(sql, 3, OTHER, "OTTO"); await seed(sql, 4, ADMIN, "ADA"); await dispute(); before = await state(); }
const leaks = (r) => /OLIVE|olive@example|Olive@example/i.test(r.text.replace(/OLIVE-Fishing/g, (m) => m));
const toLogin = (r) => (r.status >= 300 && r.status < 400 && /\/login$/.test(r.to)) || /NEXT_REDIRECT;[a-z]+;\/login/.test(r.text) || /url=\/login/.test(r.text);

// ---------- Pages ----------
for (const [p, c] of Object.entries(PAGES)) {
  const url = (c.url ?? (() => p))(OWNER);
  const mine = await get(token(2), url);
  if (!c.admin && !c.open && !c.list && !c.bare) ok(mine.status === 200 && leaks(mine), `page ${p}: the owner doesn't see it (${mine.status} ${mine.to})`);
  if (c.list) ok(mine.status < 400, `page ${p}: the owner gets ${mine.status}`);
  if (c.admin) {
    const a = await get(token(4), url); ok(a.text.includes(c.admin), `page ${p}: an admin doesn't see it (${a.status})`);
    ok(!mine.text.includes(c.admin), `page ${p}: open to a rider who isn't an admin`);
  }
  before = await state(); // opening a packing list brings it up to date
  for (const [who, t, id] of TRY) for (const rsc of [false, true]) {
    const r = await get(t, url, rsc ? { headers: { rsc: "1" } } : {});
    const inside = id === 3 || id === 4;
    if (!(c.shows && id === 4)) ok(!leaks(r), `page ${p}: ${who} sees something of the owner`);
    if (!inside && !c.open && !(c.fixed && t)) ok(toLogin(r), `page ${p}: ${who} isn't sent to the login (${r.status} ${r.to})`);
    if (inside && !c.open && !c.list && !c.admin && !rsc) ok(r.status === 404 || r.text.includes("NEXT_HTTP_ERROR_FALLBACK;404") || ((r.status === 307 || /NEXT_REDIRECT;[a-z]+;\/;/.test(r.text)) && !leaks(r)), `page ${p}: ${who} gets ${r.status} instead of "doesn't exist"`);
  }
  await untouched(`page ${p}`);
}
console.log(`${Object.keys(PAGES).length} pages, ${checks} checks`);

// ---------- Addresses ----------
for (const [p, c] of Object.entries(APIS)) for (const [k, [url, init]] of c.tries(OWNER).entries()) {
  const what = `${init?.method ?? "GET"} ${p} (${k + 1})`;
  for (const [who, t, id] of TRY) {
    const r = await get(t, url, init), inside = id === 3 || id === 4;
    ok(!leaks(r), `${what}: ${who} gets something of the owner`);
    if (!inside && !c.open) ok(toLogin(r), `${what}: ${who} isn't sent to the login (${r.status})`);
    if (inside && !c.open && !c.any && !c.list && !c.photo) ok(r.status === 404, `${what}: ${who} gets ${r.status} instead of 404`);
    if (c.photo && inside) ok((r.status === 200) === (id === 4 && k !== 1), `${what}: ${who} gets ${r.status}`); // an admin sees finished tips
    if (c.photo && !inside) ok(!r.buf.equals(JPEG), `${what}: ${who} gets the photo`);
    if (id && !c.any && !c.open) await untouched(`${what} by ${who}`);
  }
  if (c.photo) ok((await get(token(2), url)).buf.equals(JPEG), `${what}: the owner doesn't get the photo`);
}
const pdf = await get(token(2), `/trips/${OWNER + 1}/pdf`); ok(pdf.type.includes("pdf") && pdf.buf.length > 3000, `the owner doesn't get the PDF (${pdf.status})`);
const list = await get(token(2), `/trips/${OWNER + 1}/pack/pdf`); ok(list.type.includes("pdf") && list.buf.length > 1000, `the owner doesn't get the packing list PDF (${list.status})`);
await reset();
ok((await get(token(2), "/api/tips", json({ client_id: uuid(OWNER + 1), deleted: true }))).status === 200 && diff(before, await state()).includes("tips"), "the owner can't delete a tip");
await reset();
console.log(`${Object.keys(APIS).length} addresses, ${checks} checks`);

// ---------- Actions ----------
const [{ seen }] = await sql`select updated_at::text as seen from travel.tips where id = ${OWNER + 1}`;
for (const [name, c] of Object.entries(ACTIONS)) for (const [k, make] of c.tries.entries()) {
  const args = make(OWNER, seen), what = `action ${name} (${k + 1})`;
  for (const [who, t, id] of TRY) {
    const inside = id === 3 || id === 4;
    if (inside && (c.net && name === "searchPlaces")) continue;
    if (id === 4 && c.admin) continue; // tried below
    // Someone without a login could also send it from a page that is open to everybody.
    for (const url of inside ? [from(name, id * 1000)] : [from(name, OWNER), "/login"]) {
      const r = await act(t, name, args, url);
      ok(!leaks(r), `${what}: ${who} gets something of the owner`);
      if (!inside && !c.door && name !== "leave" && name !== "understood") ok(toLogin(r) || r.status >= 400 || r.status === 303, `${what}: ${who} isn't refused at ${url} (${r.status})`);
      if (inside && c.own) ok(r.status < 500, `${what}: ${who} gets ${r.status}`);
    }
    await untouched(`${what} by ${who}`);
    if (inside) {
      const copy = Object.values(await snapshot(sql, id)).flat().filter((x) => x.includes("OLIVE"));
      ok(!copy.length, `${what}: ${who} now has a copy of the owner's data`);
      const foreign = await sql`select count(*)::int as n from travel.legs l join travel.vehicles v on v.id in (l.vehicle_id, l.support_vehicle_id) where v.rider_id <> l.rider_id`;
      ok(foreign[0].n === 0, `${what}: ${who} uses the owner's bike`);
    }
    if (name === "leave" && id) await login(id);
  }
  // The owner (or an admin) does it: proof that the tries above were real ones.
  if (c.own || c.bikes) {
    const r = await act(token(2), name, args, from(name, OWNER));
    ok(r.status < 400 && diff(before, await state()).length > 0, `${what}: does nothing for the owner either (${r.status}) ${process.env.SHOW ? r.text.slice(-400) : ""}`);
    await reset();
  }
  if (c.reads) { const r = await act(token(2), name, args, from(name, OWNER)); ok(r.status === 200, `${what}: ${r.status} for the owner`); await reset(); }
  if (c.admin) {
    const n = (await sql`select count(*)::int as n from travel.riders`)[0].n;
    const [{ s }] = await sql`select updated_at::text as s from travel.tips where id = ${OWNER + 1}`;
    const r = await act(token(4), name, make(OWNER, s), from(name, ADMIN));
    const after = (await sql`select count(*)::int as n from travel.riders`)[0].n;
    ok(r.status < 400 && (diff(before, await state()).length > 0 || after !== n), `${what}: does nothing for an admin either (${r.status})`);
    if (name === "deleteDefaultItem") await sql`insert into travel.default_items (id, name) values (1, 'ID') on conflict do nothing`;
    await reset();
  }
}
console.log(`${Object.keys(ACTIONS).length} actions, ${checks} checks`);

for (const list of ["own", "default"]) {
  await act(token(3), "addListItem", [list, item("Pushed", { toDefault: true })], "/settings/packing");
  ok(!(await sql`select 1 from travel.default_items where name = 'Pushed'`).length, `a rider puts something on the Default list (${list})`);
  await act(token(4), "addListItem", [list, item(`By admin ${list}`, { toDefault: true })], "/settings/packing");
  ok((await sql`select 1 from travel.default_items where name = ${`By admin ${list}`}`).length === 1, `an admin can't put something on the Default list (${list})`);
}
await act(token(3), "changeItem", [{ on: "default", id: 1 }, change], "/settings/packing"); ok(!(await sql`select 1 from travel.default_items where name = 'Taken over'`).length, "a rider changes the Default list");
await act(token(4), "changeItem", [{ on: "default", id: 1 }, change], "/settings/packing"); ok((await sql`select 1 from travel.default_items where name = 'Taken over'`).length === 1, "an admin can't change the Default list");
// The same with a file: first the check, then saving exactly that, with somebody else's App numbers and rows of the Default list in it.
await reset();
{
  const csv = (o) => new File([`List,Name,Heading,App number\nMy list,From a file,Electronics,i${o + 1}\nDefault list,From a file,Electronics,\nDefault list,Renamed by file,Electronics,d1\n`], "list.csv");
  const send = async (id, more = {}) => (await act(token(id), "importList", [form({ file: csv(OWNER), ...more })], "/settings/packing")).text;
  const sigOf = (t) => /"sig":"([0-9a-f]{64})"/.exec(t)?.[1];
  const rider = await send(3); ok(/"leftOut":2/.test(rider) && !/"name":"default"/.test(rider), "a rider's file reaches the Default list"); await untouched("a file that is only checked");
  ok(/"saved":true/.test(await send(3, { sig: sigOf(rider), remove: `i${OWNER + 1}` })), "a rider can't save a file"); await untouched("a file with the owner's App number");
  const adm = await send(4); ok(/"name":"default"/.test(adm) && /"saved":true/.test(await send(4, { sig: sigOf(adm) })) && (await sql`select 1 from travel.default_items where name in ('From a file', 'Renamed by file')`).length === 2, "an admin can't change the Default list with a file");
  ok(/Default list/.test((await get(token(4), "/settings/packing")).text) && !/Default list/.test((await get(token(3), "/settings/packing")).text.replace(/<script[\s\S]*?<\/script>/g, "")), "a rider reads about the Default list");
  const x = (await get(token(3), "/settings/packing/file")); ok(x.status === 200 && x.type.includes("spreadsheetml") && x.buf.length > 3000, "a rider doesn't get the file");
}
// One's own trip with somebody else's item, and the other way round.
await reset();
for (const args of [["packAnyway", [OTHER + 1, { on: "own", id: OWNER + 1 }]], ["packAnyway", [OTHER + 1, { on: "clothes", id: OWNER + 1 }]], ["packAnyway", [OWNER + 1, { on: "own", id: OTHER + 1 }]], ["changeItem", [{ on: "own", id: OTHER + 1 }, change, OWNER + 1]], ["changeItem", [{ on: "own", id: OWNER + 1 }, change, OTHER + 1]]]) {
  await act(token(3), ...args, "/settings/packing"); await untouched(`${args[0]} ${JSON.stringify(args[1].slice(0, 2))}`);
  ok(!Object.values(await snapshot(sql, 3)).flat().some((x) => x.includes("OLIVE")), `${args[0]}: a copy of the owner's item`);
}

// ---------- Leaks between lists: what is shared is shared without a name ----------
await reset();
await sql`update travel.tips set status = 'rejected' where id = ${OWNER + 1}`;
const check = (await get(token(4), "/admin/tips")).text.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ");
// Olive: three finished tips and two answers about roads; the tip without details doesn't count.
ok(/Added by\s+Olive\s+5 tips in total: 2 \(40%\) approved, 2 \(40%\) declined, 1 \(20%\) waiting/.test(check), "an admin doesn't see who added a tip, with the right totals");
ok(!/Added by\s+Ada/.test(check), "an admin's own tips wait for a check");
{
// Agree or dispute: totals for everybody, names for admins only, one answer each, and none on their own tip.
await reset();
const answers = async (tip) => JSON.stringify((await sql`select rider_id::int r, agrees a, reason, settled_at is not null as done from travel.tip_answers where tip_id = ${tip} order by rider_id`).map((x) => Object.values(x)));
const T = OTHER + 4, text = async (id, url) => (await get(token(id), url)).text.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
await act(token(3), "answerTip", [T, true], "/tips"); ok(await answers(T) === '[[2,false,"gone",false]]', "a rider answers on their own tip");
await act(token(4), "answerTip", [T, true], "/tips"); await act(token(4), "answerTip", [T, true], "/tips"); ok(await answers(T) === '[[2,false,"gone",false],[4,true,null,false]]', `one answer per rider: ${await answers(T)}`);
await act(token(4), "answerTip", [OTHER + 1, true], "/tips"); await act(token(4), "answerTip", [OTHER + 3, true], "/tips"); ok(await answers(OTHER + 1) === "[]" && await answers(OTHER + 3) === "[]", "a tip that isn't shared gets an answer");
const own = await text(3, "/tips"), one = await text(3, `/tips/${T}`), theirs = await text(2, `/tips/${T}`), adm = await text(4, "/admin/tips");
ok([own, one, theirs].every((x) => x.includes("1 of 2 riders agree (50%)")) && ![own, one].some((x) => /Olive|OLIVE/.test(x)), "the totals of a tip are wrong, or show who answered");
ok(theirs.includes("You disputed this tip") && !one.includes("Is this tip right?"), "a rider doesn't see their answer, or is asked about their own tip");
ok(/Disputed by Olive , today Not there any more\. OLIVE-Dispute 1 of 2 riders agree \(50%\) Added by Otto/.test(adm), "an admin doesn't see the dispute");
await act(token(4), "settleDispute", [T, "2000-01-01", true], "/admin/tips"); ok((await answers(T)).startsWith('[[2,false,"gone",false]'), "a dispute is settled that the admin hasn't seen");
await act(token(3), "settleDispute", [T, "2100-01-01", false], "/admin/tips"); ok((await sql`select status s from travel.tips where id = ${T}`)[0].s === "approved", "a rider settles a dispute");
await act(token(4), "settleDispute", [T, "2100-01-01", true], "/admin/tips"); ok((await answers(T)).startsWith('[[2,false,"gone",true]') && !(await text(4, "/admin/tips")).includes("Disputed by"), "a tip that is kept is still to be checked");
await act(token(2), "answerTip", [T, false, "place", ""], "/tips"); ok((await answers(T)).startsWith('[[2,false,"place",false]'), "a changed dispute isn't checked again");
await act(token(4), "settleDispute", [T, "2100-01-01", false], "/admin/tips"); ok((await sql`select status s from travel.tips where id = ${T}`)[0].s === "rejected", "Stop sharing does nothing");
const gone = await text(2, `/tips/${T}`); ok(!gone.includes("Is this tip right?") && !gone.includes("Shared note"), "a tip is still shown after Stop sharing");
// An admin's own tip can be stopped too, and changing it starts afresh.
const A = ADMIN + 4; await act(token(3), "answerTip", [A, false, "gone", ""], "/tips"); await act(token(4), "settleDispute", [A, "2100-01-01", false], "/admin/tips"); ok((await sql`select status s from travel.tips where id = ${A}`)[0].s === "rejected", "an admin can't stop sharing their own tip");
await get(token(4), "/api/tips", json({ client_id: uuid(A), lat: -27.2, lon: 28.2, type: "food", place: "Here", note: "New words" })); ok((await sql`select status s from travel.tips where id = ${A}`)[0].s === "approved" && await answers(A) === "[]", "a changed tip keeps the answers about the old one");
await reset();
}
// The thank-you: once, for what another person approved, and only for the rider's own.
{
  const say = async (id) => (await get(token(id), "/")).text.replace(/<!-- -->/g, "").replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").match(/Thank you, [^!]+! .*?riders?(?: can now see (?:it|them))?\./)?.[0];
  ok(!(await say(2)) && !(await say(4)), "thanks for tips that nobody approved, or for an admin's own");
  await sql`update travel.tips set approved_by = '4' where id in (${OWNER + 4}, ${OTHER + 4})`;
  ok(await say(2) === "Thank you, Olive! Your tip about Shared place was approved, and other riders can now see it.", `one approved tip: ${await say(2)}`);
  await sql`update travel.road_fixes set approved_by = '4' where id = ${OWNER + 2}`;
  ok(await say(2) === "Thank you, Olive! 2 of your tips were approved, and other riders can now see them.", `two approved: ${await say(2)}`);
  await act(token(3), "thanked", [[OWNER + 4], [OWNER + 2]], "/"); ok((await say(2))?.includes("2 of your tips"), "somebody else closes a rider's thank-you");
  await act(token(2), "thanked", [[OWNER + 4], []], "/"); ok(await say(2) === "Thank you, Olive! Your tip about the road at Shared road was approved, and it now helps other riders.", `only the road left: ${await say(2)}`);
  await act(token(2), "thanked", [[], [OWNER + 2]], "/"); ok(!(await say(2)) && !!(await say(3)), "a closed thank-you comes back, or closes another rider's");
  ok((await sql`select 1 from travel.tips where id = ${OWNER + 4} and status = 'approved'`).length === 1, "closing the thank-you takes the approval away");
  await reset();
}
const near = await get(token(3), "/tips"); ok(!near.text.includes("Shared note") || !near.text.includes("Olive"), "a shared tip shows whose it is");
if (errors.length) console.log(`(the app logged ${errors.length} errors, for example ${errors.join("").slice(0, Number(process.env.SHOW ?? 300))})`);

// ---------- Logins and links ----------
if (!appOnly) {
  await reset();
  await sql`delete from travel.tries`;
  const pass = "a good long password", does = async (t, name, args, url = "/login") => { const r = await act(t, name, args, url); r.says = /^1:\{"error":"([^"]*)"/m.exec(r.text)?.[1] ?? null; return r; };
  const inside = async (t) => (await get(t, "/trips/new")).status === 200 && !toLogin(await get(t, "/settings"));
  const linkOf = (r) => /\/join\/([\w-]{43})/.exec(r.text)?.[1];
  // An invitation: works once, makes a rider who isn't an admin and who starts with nothing of anybody else.
  const inv = await does(token(4), "invite", ["Nina"], "/admin/invite"), link = linkOf(inv);
  ok(!!link, "no invitation link");
  const count = async () => /(\d+) riders?</.exec((await get(token(4), "/settings")).text.replaceAll("<!-- -->", ""))?.[1];
  const joined = await count(); ok(joined === "5", `an open invitation counts as a rider, or the count is gone (${joined} instead of 5)`);
  const [nina] = await sql`select id::int as id from travel.riders where name = 'Nina'`;
  ok(!(await sql`select 1 from travel.links where token = ${link}`).length, "the link itself is kept in the database");
  ok((await get(null, `/join/${link}`)).text.includes("Nina"), "the invitation doesn't open");
  ok((await does(null, "join", [link, "olive@example.com", pass], "/join/x")).says?.includes("can't be used"), "two riders with one email address");
  ok((await does(null, "join", [link, "nina@example.com", "short"])).says?.includes("at least 10"), "a short password is accepted");
  const [one, two] = await Promise.all([does(null, "join", [link, "nina@example.com", pass]), does(null, "join", [link, "nina@example.com", pass])]);
  ok([one, two].filter((r) => r.token).length === 1, "an invitation used twice at the same moment");
  const n1 = one.token ?? two.token, cookieLine = one.set || two.set;
  ok(/HttpOnly/i.test(cookieLine) && /Secure/i.test(cookieLine) && /SameSite=lax/i.test(cookieLine), `the login cookie isn't protected: ${cookieLine.replace(/=[\w-]{43}/, "")}`);
  ok(!(await sql`select 1 from travel.sessions where token = ${n1}`).length && !JSON.stringify(await sql`select * from travel.riders where id = ${nina.id}`).includes(pass), "a login or password is readable in the database");
  ok((await does(null, "join", [link, "other@example.com", pass])).says?.includes("doesn't work"), "a used link works again");
  ok((await get(null, `/join/${link}`)).text.includes("work any more"), "a used link opens");
  const [n] = await sql`select is_admin, welcome from travel.riders where id = ${nina.id}`;
  ok((await count()) === "6", "a rider who joined isn't counted");
  ok(!n.is_admin && n.welcome === "beta", "a new rider doesn't start with the Beta notice, or is an admin");
  const start = await snapshot(sql, nina.id);
  ok(!start.trips.length && !start.vehicles.length && !start.tips.length && start.packing_items.length > 5 && !/OLIVE|OTTO|ADA|By admin own/.test(JSON.stringify([start.trips, start.settings, start.options])), "a new rider starts with something of somebody else");
  ok(Number((await sql`select days_per_item from travel.clothing_rules where rider_id = ${nina.id} and name = 'Shirts / tops'`)[0]?.days_per_item) === 1, "a new rider doesn't start with one shirt a day");
  for (const p of ["/", "/settings", "/trips/new"]) { const r = await get(n1, p); ok(p !== "/" || /\/welcome/.test(r.to + r.text), `${p}: a new rider doesn't get the Beta notice first`); }
  ok((await get(n1, "/welcome")).text.includes("Beta means that the app"), "the Beta notice isn't shown");
  await does(n1, "understood", [0], "/welcome"); ok((await get(n1, "/welcome")).text.includes("Beta means that the app"), "accepting an older version of the warning counts");
  await does(n1, "understood", [1], "/welcome"); ok((await get(n1, "/welcome")).text.includes("What do you ride"), "no bike screen after the Beta notice");
  const bike = [{ name: "CB", icon: "classic", color: "red", max: 400, refuel: 320, day: 400 }];
  await does(n1, "saveFirstBike", bike, "/welcome"); await does(n1, "saveFirstBike", bike, "/welcome");
  ok((await snapshot(sql, nina.id)).vehicles.length === 1, "the first bike is saved twice");
  await does(n1, "tourDone", [], "/welcome"); ok(!/\/welcome"/.test((await get(n1, "/")).to), "the welcome never ends");

  // The safety warning: a rider who uses the app already has to accept it first, keeps everything, and gets back to the screen they wanted.
  const [said] = await sql`select version, wording, accepted_at > now() - interval '1 minute' as fresh from travel.agreements where rider_id = ${nina.id} and version > 0`;
  ok(said?.version === 1 && said.fresh && said.wording.includes("[I understand and accept]") && said.wording.includes("Refueling Point"), "what the rider accepted isn't saved");
  ok((await sql`select wording from travel.agreements where rider_id = ${nina.id} and version = -1`)[0]?.wording.includes("to contact you"), "what a new rider read about the email address isn't saved");
  await sql`delete from travel.agreements where rider_id = 2 and version > 0`;
  before = await state();
  const toWarning = (r) => /\/welcome/.test(r.to) || /NEXT_REDIRECT;[a-z]+;\/welcome/.test(r.text) || /url=\/welcome/.test(r.text), o = token(2);
  for (const [p, c] of Object.entries(PAGES)) if (!c.open && !c.admin && !c.fixed && p !== "/welcome") { const r = await get(o, (c.url ?? (() => p))(OWNER)); ok(toWarning(r) && !leaks(r), `page ${p}: opens without accepting the warning (${r.status} ${r.to})`); }
  ok((await act(o, "renameTrip", [OWNER + 1, "Sneaked past"], `/trips/${OWNER + 1}`)).text.includes("Sneaked") === false && !diff(before, await state()).length, "a change goes through without accepting the warning");
  ok((await get(o, "/api/alerts")).status === 200 && (await get(o, `/trips/${OWNER + 1}/pdf`)).type.includes("pdf"), "the spoken alerts or the PDF stop until the warning is accepted");
  before = await state(); // the PDF was counted
  const day = `/trips/${OWNER + 1}/day/${OWNER + 1}`, sent = await get(o, day);
  ok(decodeURIComponent(sent.to + sent.text).includes(`/welcome?to=${day}`), `the way back to the day is lost (${sent.to})`);
  ok((await get(o, `/welcome?to=${day}`)).text.includes("Your trips stay as they are"), "a rider who uses the app doesn't get the warning");
  ok((await get(token(4), "/admin/warning")).text.includes("Asked the next time they open the app"), "the admin doesn't see who hasn't accepted");
  await does(o, "understood", [1], `/welcome?to=${day}`);
  const back = await get(o, `/welcome?to=${day}`); ok(back.to === day || back.text.includes(`;${day};`), `not back at the day after accepting (${back.to})`);
  for (const evil of ["//evil.example", "https://evil.example", "/\\evil.example"]) { const r = await get(o, `/welcome?to=${encodeURIComponent(evil)}`); ok(!/evil/.test(r.to) && !/NEXT_REDIRECT;[a-z]+;[^;]*evil/.test(r.text), `sent to another website: ${evil}`); }
  ok(!diff(before, await state()).length && leaks(await get(o, day)), "accepting the warning changes the rider's trips or place");
  // The email address, also for keeping in touch: once, for riders who joined before that. Another address only with the password.
  await sql`delete from travel.agreements where rider_id = 2 and version = -1`; before = await state();
  const asked = async () => (await get(o, `/welcome?to=${day}`)).text.includes("Until now, your email address"), mail = async () => (await sql`select email from travel.riders where id = 2`)[0].email;
  for (const [p, c] of Object.entries(PAGES)) if (!c.open && !c.admin && !c.fixed && p !== "/welcome") { const r = await get(o, (c.url ?? (() => p))(OWNER)); ok(toWarning(r) && !leaks(r), `page ${p}: opens before the email address is confirmed (${r.status} ${r.to})`); }
  ok((await get(o, "/api/alerts")).status === 200, "the spoken alerts stop until the email address is confirmed");
  ok(await asked(), "a rider isn't asked about the email address");
  ok((await does(o, "confirmMyEmail", ["new@example.com", "wrong"], "/welcome")).says?.includes("not right") && (await mail()) === "Olive@example.com" && (await asked()), "another email address is saved without the password");
  ok((await does(o, "confirmMyEmail", ["nothing", "wrong"], "/welcome")).says?.includes("full email address") && (await asked()), "half an email address is accepted");
  await does(o, "confirmMyEmail", [" olive@example.com ", ""], "/welcome");
  const on = await get(o, `/welcome?to=${day}`); ok(on.to === day || on.text.includes(`;${day};`), `not back at the day after confirming the email address (${on.to})`);
  ok(!diff(before, await state()).length && (await mail()) === "Olive@example.com" && leaks(await get(o, day)), "confirming the email address changes something else");
  ok((await sql`select wording from travel.agreements where rider_id = 2 and version = -1`)[0]?.wording.includes("[Confirm my email address]"), "what the rider confirmed isn't saved");
  const asApp = postgres(`postgres://travel_app@${PG}/${NAME}`, { onnotice() {}, max: 1 });
  for (const q of ["update travel.agreements set version = 2", "delete from travel.agreements"]) ok(await asApp.begin(async (tx) => { await tx`select set_config('travel.door', 'open', true)`; await tx.unsafe(q); }).then(() => false, (e) => e.code === "42501"), `the app can do: ${q}`);
  await asApp.end();

  // Password links: 24 hours, once, and they end the other logins. A new link ends the old one.
  const r1 = linkOf(await does(token(4), "freshLink", [nina.id], `/admin/rider/${nina.id}`)), r2 = linkOf(await does(token(4), "freshLink", [nina.id], `/admin/rider/${nina.id}`));
  ok((await does(null, "join", [r1, null, "another password"])).says?.includes("doesn't work"), "an older link still works");
  ok((await sql`select 1 from travel.links where rider_id = ${nina.id} and expires_at between now() + interval '23 hours' and now() + interval '25 hours'`).length === 1, "a password link doesn't end after 24 hours");
  await sql`update travel.links set expires_at = now() - interval '1 second' where rider_id = ${nina.id}`;
  ok((await does(null, "join", [r2, null, "another password"])).says?.includes("doesn't work"), "a link that is out of date works");
  const r3 = linkOf(await does(token(4), "freshLink", [nina.id], `/admin/rider/${nina.id}`)), n2 = (await does(null, "join", [r3, "changed@example.com", "another password"])).token;
  ok(!!n2 && (await inside(n2)) && !(await inside(n1)), "a password link doesn't end the other logins");
  ok((await sql`select email from travel.riders where id = ${nina.id}`)[0].email === "nina@example.com", "a password link changes the email address");
  ok((await does(null, "login", ["nina@example.com", pass])).says && (await does(null, "login", ["NINA@example.com ", "another password"])).token, "the new password doesn't work, or the old one still does");

  // Own login, log out, log out everywhere.
  const w = await does(n2, "changeMyLogin", ["wrong", { password: "third password" }], "/settings/account");
  ok(w.says?.includes("not right"), `a new password without the old one (${w.status} ${w.says})`);
  const n3 = (await does(n2, "changeMyLogin", ["another password", { password: "third password" }], "/settings/account")).token;
  ok((await inside(n3)) && !(await inside(n2)), "a new password doesn't end the other logins");
  const n4 = (await does(null, "login", ["nina@example.com", "third password"])).token, n5 = (await does(null, "login", ["nina@example.com", "third password"])).token;
  await does(n4, "leave", [false], "/settings/account"); ok(!(await inside(n4)) && (await inside(n5)), "logging out doesn't work, or logs out other phones");
  await does(n5, "leave", [true], "/settings/account"); ok(!(await inside(n5)) && !(await inside(n3)), "logging out everywhere leaves a phone in");

  // Blocked: out at once, no login, no link. Then let in again.
  const n6 = (await does(null, "login", ["nina@example.com", "third password"])).token, open = linkOf(await does(token(4), "freshLink", [nina.id], `/admin/rider/${nina.id}`));
  await does(token(4), "block", [nina.id, true], `/admin/rider/${nina.id}`);
  ok(!(await inside(n6)) && (await does(null, "login", ["nina@example.com", "third password"])).says && (await does(null, "join", [open, null, "fourth password"])).says, "a blocked rider gets in");
  await does(token(4), "block", [nina.id, false], `/admin/rider/${nina.id}`);
  ok(!!(await does(null, "login", ["nina@example.com", "third password"])).token, "a rider who is let in again can't log in");

  // Wrong passwords: stopped after a few, the right one too, and for that address only.
  await sql`delete from travel.tries`;
  for (let i = 0; i < 8; i++) await does(null, "login", ["nina@example.com", `guess ${i}`]);
  ok((await does(null, "login", ["nina@example.com", "third password"])).says?.startsWith("Too many"), "guessing passwords isn't stopped");
  await sql`update travel.tries set at = at - interval '16 minutes'`;
  const n7 = (await does(null, "login", ["nina@example.com", "third password"])).token; ok(!!n7, "still stopped after 15 minutes");
  await sql`delete from travel.tries`;
  const many = (await Promise.all(Array.from({ length: 12 }, (_, i) => does(null, "login", ["nina@example.com", `guess ${i}`])))).filter((r) => r.says?.startsWith("Too many")).length;
  ok(many === 4, `many guesses at the same moment get around the limit (${many} of 12 stopped, should be 4)`);
  await sql`delete from travel.tries`;

  // The last admin can't go; a rider can delete the own account, and nothing is left of it.
  await sql`update travel.riders set is_admin = (id = 4)`;
  ok((await does(token(4), "makeAdmin", [4, false], "/admin/rider/4")).says && (await does(token(4), "block", [4, true], "/admin/rider/4")).says && (await does(token(4), "remove", [4], "/admin/rider/4")).says, "the only admin can take away the own rights");
  ok((await does(n7, "deleteMyAccount", ["wrong"], "/settings/account")).says?.includes("not right"), "an account is deleted without the password");
  await does(n7, "deleteMyAccount", ["third password"], "/settings/account");
  ok(!(await sql`select 1 from travel.riders where id = ${nina.id}`).length && !Object.values(await snapshot(sql, nina.id)).flat().length && !(await inside(n7)), "a deleted account left something");
  await sql`update travel.riders set is_admin = true where id = 1`;

  // The spare key: only with the passcode, only the first rider's login.
  ok((await does(null, "spareKey", ["wrong", "jesse@example.com", pass])).says?.includes("not right") && (await sql`select email from travel.riders where id = 1`)[0].email === null, "the spare key works with a wrong passcode");
  const j = (await does(null, "spareKey", ["test-passcode", "jesse@example.com", pass])).token;
  ok(toWarning(await get(j, "/admin")), "the first rider, an admin, doesn't have to accept the warning");
  await does(j, "understood", [1], "/welcome?to=/admin"); await does(j, "confirmMyEmail", ["jesse@example.com", ""], "/welcome?to=/admin");
  ok((await inside(j)) && (await get(j, "/admin")).text.includes("Activity in the app"), "the spare key doesn't work");
  ok(!diff(before, await state()).filter((t) => t !== "defaults").length, "the logins of others changed the owner");
  console.log(`logins, ${checks} checks`);
}

// ---------- Sign-ups from the Google Form ----------
if (!appOnly) {
  await reset();
  const send = async (key, rows) => { const r = await get(null, "/api/signups", json({ key, rows })); return { ...r, remove: r.status === 200 ? JSON.parse(r.text).remove : null }; };
  const script = async () => { const r = await act(token(4), "connectForm", [], "/admin/signups/connect"); return { key: /const KEY = \\?"([\w-]{43})/.exec(r.text)?.[1], url: /const APP = \\?"([^"\\]+)/.exec(r.text)?.[1] }; };
  const all = () => sql`select id::int as id, response_id, name, phone, answers, status, invited_id::int as invited from travel.signups where response_id <> ${`g${OWNER}`} order by response_id`;
  const row1 = (id, name, phone) => ({ id, at: "2026-12-28T10:00:00.000Z", answers: [["Your name and surname", name], ["Your WhatsApp number", phone], ["Your email address", "rider@example.com"], ["Is your phone Android or iPhone?", "iPhone"], ["In which Facebook group did you see my post?", ""]] });
  const { key, url } = await script();
  ok(!!key && url?.endsWith("/api/signups"), "no script to connect the form");
  ok(!(await sql`select 1 from travel.signup_key where key = ${key}`).length, "the form's key itself is kept in the database");
  const rows = [row1("a", "Nina Botha", "082 123 4567"), row1("b", "Sam O'Neil <b>", "+264 81 123 4567")];
  ok((await send(key, rows)).remove?.length === 0 && (await all()).length === 2, "sign-ups don't come in");
  ok((await all())[0].name === "Nina Botha" && (await all())[0].phone === "082 123 4567" && (await all())[0].answers.length === 5, "a sign-up came in wrong");
  await send(key, rows); ok((await all()).length === 2, "the same sign-up comes in twice");
  ok((await send(key, [{ id: "c", at: "never", answers: [] }])).status === 400 && (await send(key, "x")).status === 400 && (await get(null, "/api/signups", { method: "POST", body: "{" })).status === 400, "a wrong message isn't refused");
  ok((await send("x".repeat(43), [row1("c", "Nobody", "1")])).status === 401 && (await all()).length === 2, "sign-ups come in with a wrong key");
  const page = (await get(token(4), "/admin/signups")).text; ok(page.includes("Nina Botha") && page.includes("&lt;b&gt;") && !page.includes("O'Neil <b>"), "the list of sign-ups is wrong");
  await send(key, [...rows, { ...row1("z", "Late Lena", "083 123 4567"), at: "2026-12-29T07:30:00.000Z" }]);
  const groups = (await get(token(4), "/admin/signups")).text, at = (s) => groups.indexOf(s);
  ok(at("Nina Botha") > 0 && at("Nina Botha") < at("Waiting List") && at("Waiting List") < at("Late Lena"), "somebody who signed up after the first group was full isn't on the Waiting List");
  // With a trip planned: straight to New. Only one of two sign-ups with the same number, and nobody whom an admin put aside.
  const says = async (id, what) => (await get(token(4), `/admin/signups/${id}`)).text.includes(`${what}. Signed up`), idOf = async (r) => (await sql`select id::int as id from travel.signups where response_id = ${r}`)[0].id;
  const trip = (id, name, phone, answer) => { const r = row1(id, name, phone); return { ...r, at: "2026-12-30T07:30:00.000Z", answers: [...r.answers, ["Will you be touring by motorcycle in January or February 2027?", answer]] }; }, yes = "Yes, I have a trip planned";
  await send(key, [...rows, trip("t1", "Tess", "084 111 2222", yes), trip("t2", "Tess again", "+27 84 111 2222", yes), trip("t3", "Pete", "084 333 4444", "Probably, but nothing is fixed yet"), trip("t4", "Pete again", "0843334444", yes)]);
  const [t1, t2, t3, t4] = await Promise.all(["t1", "t2", "t3", "t4"].map(idOf));
  ok(await says(t1, "New"), "somebody with a trip planned isn't under New"); ok(await says(t2, "On the Waiting List"), "somebody who signed up twice is under New twice");
  ok(await says(t3, "On the Waiting List") && (await says(t4, "New")), "somebody without a planned trip is under New, or can't sign up again once there is one");
  await sql`update travel.signups set status = 'waiting' where id = ${t3}`; ok(await says(t4, "On the Waiting List"), "somebody put on hold comes back under New by signing up again");
  await sql`delete from travel.signups where response_id like 't_'`;
  // From another country: under New with Probably too, not with No (Jesse, Jan 1), but only once, and not from South Africa or when the country isn't clear.
  const from = (id, name, phone, lives, answer = "Probably, but nothing is fixed yet") => { const r = trip(id, name, phone, answer); return { ...r, answers: [...r.answers, ["Where do you live?", lives]] }; };
  await send(key, [...rows, from("t1", "Greta", "+49 171 222 3333", "Hamburg, Germany"), from("t2", "Greta again", "0049 171 222 3333", "Hamburg"), from("t3", "Thabo", "082 999 8888", "Durban"), from("t4", "Nowhere", "12", "On a farm"), from("t5", "Nora", "+49 171 555 6666", "Hamburg, Germany", "No"), from("t6", "Yves", "+49 171 777 8888", "Hamburg, Germany", yes)]);
  ok((await says(await idOf("t5"), "On the Waiting List")) && (await says(await idOf("t6"), "New")), "somebody from Germany without a trip is under New, or with one isn't");
  const [f1, f2, f3, f4] = await Promise.all(["t1", "t2", "t3", "t4"].map(idOf));
  ok((await says(f1, "New")) && (await says(f2, "On the Waiting List")), "somebody from Germany isn't under New once"); ok((await says(f3, "On the Waiting List")) && (await says(f4, "On the Waiting List")), "somebody from South Africa, or without a clear country, is under New without a trip");
  await sql`update travel.signups set country = 'SE' where id = ${f4}`; ok(await says(f4, "New"), "a country that an admin chose doesn't count");
  await sql`update travel.signups set status = 'waiting' where id = ${f1}`; ok((await says(f1, "On hold")) && (await says(f2, "On the Waiting List")), "somebody from abroad who was put on hold is under New");
  await sql`delete from travel.signups where response_id like 't_'`;
  // Filled in twice: an exact copy goes, here and in Google, and the first one stays. One letter or digit different, or already invited: both stay.
  const twice = (id, minute, name = "Dora Double", phone = "085 111 2222") => ({ ...trip(id, name, phone, yes), at: `2026-12-30T08:0${minute}:00.000Z` });
  const pair = [twice("t1", 1), twice("t2", 2), twice("t3", 3, "Dora Doubel"), twice("t4", 4, "Dora Double", "085 111 2223")];
  ok((await send(key, [...rows, ...pair])).remove?.join() === "t2" && (await sql`select string_agg(response_id, ',' order by response_id) as x from travel.signups where response_id like 't_' and status <> 'deleted'`)[0].x === "t1,t3,t4", "an exact copy stays, or another sign-up went");
  ok(await says(await idOf("t1"), "New"), "the first of two copies isn't as it was");
  const other = (await get(token(4), `/admin/signups/${await idOf("t4")}`)).text; ok(other.includes("Possibly signed up twice") && other.includes("085 111 2223") && other.includes("085 111 2222"), "the admin doesn't see what differs");
  await sql`update travel.signups set status = 'new', name = 'Dora Double', phone = '085 111 2222', answers = (select answers from travel.signups where response_id = 't1'), invited_id = 3, deleted_at = null where response_id = 't2'`;
  ok((await send(key, [...rows, ...pair])).remove?.length === 0, "a copy that was invited is deleted");
  await sql`update travel.signups set invited_id = null, status = 'declined' where response_id = 't2'`; await sql`update travel.signups set phone = '1' where response_id in ('t1', 't2')`;
  ok((await send(key, [...rows, ...pair])).remove?.length === 0, "copies without a number are deleted");
  await sql`update travel.signups set phone = '085 111 2222' where response_id in ('t1', 't2')`; ok((await send(key, [...rows, ...pair])).remove?.join() === "t2", "a declined copy from before stays");
  await sql`delete from travel.signups where response_id like 't_'`;
  await sql`update travel.signups set id = 37 where response_id = 'z'`;
  ok((await get(token(4), "/admin/signups/37")).text.includes("On hold. Signed up"), "somebody put on hold isn't under On hold");
  await sql`delete from travel.signups where response_id = 'z'`;
  const [nina, sam] = await all();
  // An invitation must not reach a stranger: a number is used only when its country is clear, and a guess is shown.
  const reads = async (typed) => { await sql`update travel.signups set phone = ${typed} where id = ${sam.id}`; const t = (await get(token(4), `/admin/signups/${sam.id}`)).text.replace(/<script[\s\S]*?<\/script>/g, ""); return t.includes("Check the number.") ? "check" : t.includes("No country code was typed.") ? "guess" : "sure"; };
  for (const [typed, want] of [["3055551234", "check"], ["13055551234", "check"], ["12", "check"], ["0612345678", "guess"], ["82 123 4567", "guess"], ["27821234567", "sure"], ["+1 305 555 1234", "sure"], ["0049 171 1234567", "sure"], ["+264 81 123 4567", "sure"]]) ok(await reads(typed) === want, `the number ${typed} should be "${want}"`);
  // No WhatsApp: the rider chose email on the form, or left the number out.
  const kept = (await sql`select answers from travel.signups where id = ${sam.id}`)[0].answers, how = async (extra, phone) => {
    await sql`update travel.signups set answers = ${sql.json([...kept.map(([q, a]) => [q, /WhatsApp/.test(q) ? phone : a]), ...extra])}, phone = ${phone || null} where id = ${sam.id}`;
    const t = (await get(token(4), `/admin/signups/${sam.id}`)).text.replace(/<script[\s\S]*?<\/script>/g, ""); return t.includes("By email, not WhatsApp.") && !t.includes("Check the number.");
  };
  ok(await how([["How should I contact you?", "Email"]], "+1 305 555 1234") && (await how([], "")), "a rider who chose email, or has no number, is still for WhatsApp");
  ok(!(await how([["How should I contact you?", "WhatsApp"]], "+264 81 123 4567")) && !(await how([], "+264 81 123 4567")), "a rider with WhatsApp gets email");
  await sql`update travel.signups set answers = ${sql.json(kept)}, phone = '+264 81 123 4567' where id = ${sam.id}`;
  const inv = await Promise.all([1, 2].map(() => act(token(4), "inviteFromSignup", [nina.id], "/admin/signups")));
  const links = inv.map((r) => /\/join\/([\w-]{43})/.exec(r.text)?.[1]).filter(Boolean);
  ok(links.length === 1 && (await sql`select 1 from travel.riders where name = 'Nina Botha'`).length === 1, "two taps on Invite make two invitations, or none");
  ok((await get(token(4), `/admin/signups/${nina.id}`)).text.includes("not joined yet"), "an invited rider isn't shown as invited");
  const [{ rider }] = await sql`select invited_id::int as rider from travel.signups where id = ${nina.id}`, says2 = async (u) => (await get(token(4), u)).text.replaceAll("<!-- -->", "");
  ok((await act(token(4), "betaOut", [rider, true], `/admin/rider/${rider}`)).text.includes("Only a rider who has joined"), "somebody who hasn't joined is taken out of the test");
  await act(token(4), "judgeSignup", [nina.id, "declined"], "/admin/signups"); ok((await all())[0].status === "waiting", "an invited rider can be declined");
  await act(null, "join", [links[0], "nina@example.com", "a good long password"], "/login");
  ok((await get(token(4), `/admin/signups/${nina.id}`)).text.includes("Joined. Signed up"), "a rider who joined isn't shown as joined");
  // Out of the test: another group, nothing for testers any more, and everything else as before. Then back in.
  const n9 = (await act(null, "login", ["nina@example.com", "a good long password"], "/login")).token, OUT = "Removed or left the test", total = async () => Number(/(\d+) riders?</.exec(await says2("/settings"))?.[1]);
  ok(!!n9 && (await get(n9, "/beta-test")).status === 200, "a tester can't see the beta test"); const was = await total();
  await act(n9, "betaOut", [3, true], "/settings"); ok(!(await sql`select 1 from travel.riders where beta_out`).length, "a rider takes somebody out of the test");
  await act(token(4), "betaOut", [rider, true], `/admin/rider/${rider}`);
  ok((await says2(`/admin/signups/${nina.id}`)).includes(`${OUT}. Signed up`) && (await says2("/admin")).includes(`${OUT} (1)`) && (await total()) === was - 1 && !(await says2("/admin/beta")).includes("Nina Botha"), "a rider who is out isn't in the group, or still counts as a tester");
  const can = [(await get(n9, "/settings")).status, (await get(n9, "/beta-test")).text.includes("Plan a real trip")].join();
  ok(can === "200,false" && !!(await act(null, "login", ["nina@example.com", "a good long password"], "/login")).token, `a rider who is out of the test can't use the app, or is still asked for the test (${can})`);
  await act(token(4), "betaOut", [rider, false], `/admin/rider/${rider}`);
  ok((await says2(`/admin/signups/${nina.id}`)).includes("Joined. Signed up") && (await total()) === was && (await get(n9, "/beta-test")).status === 200, "a rider who is put back isn't a tester again");
  // Deleted here: nothing personal is left, Google is told to delete it, and it doesn't come back.
  await act(token(4), "removeSignup", [sam.id], "/admin/signups");
  ok(!/Neil|264/.test(JSON.stringify(await sql`select * from travel.signups`)), "a deleted sign-up left something");
  ok((await send(key, rows)).remove?.join() === "b" && (await all()).filter((x) => x.name).length === 1, "Google isn't told to delete, or the sign-up came back");
  await sql`update travel.signups set deleted_at = now() - interval '8 days' where status = 'deleted'`;
  ok((await send(key, rows)).remove?.join() === "b", "the deletion is forgotten while Google still has the answers");
  await send(key, rows.slice(0, 1)); ok((await all()).length === 1, "the number of a deleted sign-up stays for ever");
  const next = await script(); ok((await send(key, rows)).status === 401 && (await send(next.key, rows)).status === 200, "an older key still works, or the new one doesn't");
  // Without the new tables (the app goes live before the database changes): everything else works.
  await sql`alter table travel.signups rename to signups_away`;
  ok((await get(token(4), "/admin")).text.includes("Activity in the app") && (await get(token(4), "/settings")).text.includes("Admin page"), "the admin page needs the new tables");
  await sql`alter table travel.signups_away rename to signups`;
  console.log(`sign-ups, ${checks} checks`);
}

// ---------- The lock in the database, without the app's help ----------
if (!appOnly) {
  await reset();
  const db = postgres(`postgres://travel_app@${PG}/${NAME}`, { onnotice() {} });
  const as = (rider, work) => db.begin(async (tx) => { await tx`select set_config('travel.rider', ${rider ? String(rider) : ""}, true)`; return work(tx); });
  const refused = async (p) => { try { const r = await p; return r.count === 0; } catch (e) { return ["42501", "23503", "23505", "23502"].includes(e.code); } };
  const all = (await sql`select c.relname as t, c.relrowsecurity as on from pg_class c where relnamespace = 'travel'::regnamespace and relkind = 'r'`);
  for (const { t, on } of all) ok(on, `table ${t} has no lock`);
  ok(await refused(as(3, (tx) => tx`update travel.town_names set name = 'Taken over'`)) && await refused(as(3, (tx) => tx`insert into travel.town_names (map_name, name, lat, lon) values ('x', 'Taken over', 1, 1)`)), "a rider changes the town names");
  const owned = (await sql`select table_name as t from information_schema.columns where table_schema = 'travel' and column_name = 'rider_id'`).map((r) => r.t);
  for (const { t } of all) ok(owned.includes(t) || ["riders", "tries", "default_items", "tip_photos", "town_names", "signups", "signup_key", "signup_counts", "active_days", "offer_full", "page_visits"].includes(t), `table ${t} has no owner`);
  for (const [who, id] of [["another rider", 3], ["an admin", 4], ["nobody", null]]) for (const t of TABLES) {
    // Shared between riders: approved ones, and for an admin those to check.
    const shared = t === "tips" || t === "road_fixes";
    const where = t === "tips" && id === 4 ? "and type is null" : t === "road_fixes" && id === 4 ? "and false" : (t === "tip_answers" || t === "tip_messages") && id === 4 ? "and false" : shared ? "and status <> 'approved'" : "";
    ok((await as(id, (tx) => tx.unsafe(`select 1 from travel.${t} where rider_id = 2 ${where}`))).length === 0, `database: ${who} reads ${t}`);
    if (!(id === 4 && (shared || t === "tip_answers"))) ok(await refused(as(id, (tx) => tx.unsafe(`update travel.${t} set rider_id = rider_id where rider_id = 2`))), `database: ${who} changes ${t}`);
    ok(await refused(as(id, (tx) => tx.unsafe(`delete from travel.${t} where rider_id = 2`))), `database: ${who} deletes ${t}`);
    if (id) ok(await refused(as(id, (tx) => tx.unsafe(`update travel.${t} set rider_id = 2 where rider_id = ${id}`))), `database: ${who} gives ${t} away`);
  }
  for (const t of ["riders", "sessions", "links", "tries", "usage", "signups", "signup_key", "signup_counts", "active_days", "offer_full", "page_visits"]) for (const id of [3, 4]) ok((await as(id, (tx) => tx.unsafe(`select 1 from travel.${t}`))).length === 0, `database: ${t} is open outside the login code`);
  ok(await refused(as(3, (tx) => tx`insert into travel.legs (trip_id, seq, day, mode, from_place, to_place) values (${OWNER + 1}, 9, now(), 'motorcycle', '{}', '{}')`)), "database: a day in someone else's trip");
  ok(await refused(as(3, (tx) => tx`update travel.legs set vehicle_id = ${OWNER + 1} where id = ${OTHER + 1}`)), "database: a day on someone else's bike");
  ok(await refused(as(3, (tx) => tx`update travel.trip_items set item_id = ${OWNER + 1} where id = ${OTHER + 1}`)), "database: someone else's item on a list");
  ok(await refused(as(3, (tx) => tx`insert into travel.trips (name, kind, direction, mode, start_date, end_date, rider_id) values ('x', 'x', 'oneway', 'motorcycle', now(), now(), 2)`)), "database: a trip for someone else");
  ok(await refused(as(3, (tx) => tx`insert into travel.default_items (name) values ('x')`)) && await refused(as(3, (tx) => tx`delete from travel.default_items`)), "database: the Default list by a rider");
  ok((await as(3, (tx) => tx`select 1 from travel.tip_photos where tip_id = ${OWNER + 1}`)).length === 0 && await refused(as(3, (tx) => tx`delete from travel.tip_photos where tip_id = ${OWNER + 4}`)), "database: a photo of someone else");
  // Approving is for admins only.
  await as(3, (tx) => tx`update travel.tips set status = 'approved' where rider_id = 3`);
  ok((await sql`select 1 from travel.tips where rider_id = 3 and status = 'approved' and id <> ${OTHER + 4}`).length === 0, "database: a rider approves a tip");
  await as(3, (tx) => tx`update travel.tips set note = 'Changed' where id = ${OTHER + 4}`);
  ok((await sql`select status from travel.tips where id = ${OTHER + 4}`)[0].status === "new", "database: a changed tip stays approved");
  await as(4, (tx) => tx`insert into travel.tips (client_id, lat, lon, type, note) values (${uuid(777)}, 1, 1, 'food', 'x')`);
  ok((await sql`select status from travel.tips where client_id = ${uuid(777)}`)[0].status === "approved", "database: an admin's own tip isn't approved at once");
  await as(3, (tx) => tx`update travel.road_fixes set status = 'approved' where rider_id = 3`);
  ok((await sql`select 1 from travel.road_fixes where rider_id = 3 and status = 'approved' and id <> ${OTHER + 2}`).length === 0, "database: a rider approves an answer about a road");
  await as(3, (tx) => tx`update travel.road_fixes set surface = 'tar' where id = ${OTHER + 2}`);
  ok((await sql`select status from travel.road_fixes where id = ${OTHER + 2}`)[0].status === "new", "database: a changed answer about a road stays approved");
  await as(4, (tx) => tx`insert into travel.road_fixes (surface, line, place, km) values ('tar', '[]', 'By admin', 5)`);
  ok((await sql`select status from travel.road_fixes where place = 'By admin'`)[0].status === "approved", "database: an admin's own answer about a road isn't approved at once");
  ok(await refused(as(3, (tx) => tx`insert into travel.tip_answers (tip_id, agrees) values (${OTHER + 4}, true)`)) && await refused(as(3, (tx) => tx`insert into travel.tip_answers (tip_id, agrees) values (${OWNER + 1}, true)`)) && await refused(as(3, (tx) => tx`insert into travel.tip_answers (tip_id, rider_id, agrees) values (${ADMIN + 4}, 4, true)`)), "database: an answer on their own tip, on one that isn't shared, or for someone else");
  ok(await refused(as(4, (tx) => tx`update travel.tip_answers set agrees = true, reason = null where rider_id = 2`)), "database: an admin changes a rider's answer");
  const say = (id, tip, admin) => as(id, (tx) => tx`insert into travel.tip_messages (tip_id, about, from_admin, body) values (${tip}, 'x', ${admin}, 'x')`);
  ok(await refused(say(3, OWNER + 1, true)) && await refused(say(3, OWNER + 1, false)) && await refused(say(3, OTHER + 1, true)), "database: a rider writes about somebody else's tip, or as an admin");
  ok(await refused(say(4, OWNER + 1, false)) && await refused(say(4, OWNER + 4, true)) && await refused(say(4, OWNER + 2, true)), "database: an admin answers for a rider, or asks about a tip that doesn't wait for the check");
  await say(2, OWNER + 1, false); ok(await refused(say(2, OWNER + 1, false)), "database: a rider answers when nothing was asked");
  await say(4, OWNER + 1, true); ok((await sql`select author, rider_id::int as r from travel.tip_messages order by id desc limit 1`)[0].author === "Ada", "database: a question without the admin's name");
  ok(await refused(as(4, (tx) => tx`update travel.tip_messages set body = 'y'`)) && await refused(as(4, (tx) => tx`delete from travel.tip_messages`)), "database: the record of questions can be changed");
  ok(!(await refused(as(4, (tx) => tx`delete from travel.tip_photos where tip_id = ${OWNER + 1}`))) && await refused(as(4, (tx) => tx`delete from travel.tip_photos where tip_id = ${OWNER + 4}`)), "database: an admin edits the photo of a tip that is shared, or can't for one that waits");
  ok((await as(null, (tx) => tx`select * from travel.tip_answer_totals()`)).length === 0, "database: nobody reads the totals of tips");
  ok((await as(3, (tx) => tx`select travel.activity(30) as a`))[0].a === null, "database: a rider reads the totals");
  ok((await as(3, (tx) => tx`select travel.remove_rider(2) as g`))[0].g === false, "database: a rider removes a rider");
  // Removing a rider takes everything but approved tips, which stay without an owner.
  const rest = await snapshot(sql, 3);
  ok((await as(4, (tx) => tx`select travel.remove_rider(2) as g`))[0].g === true, "database: an admin can't remove a rider");
  ok(Object.values(await snapshot(sql, 2)).flat().length === 0 && (await row(2)) === "[]", "a removed rider left something behind");
  ok((await sql`select 1 from travel.tips where id = ${OWNER + 4} and rider_id is null and status = 'approved'`).length === 1, "an approved tip of a removed rider is gone");
  ok((await sql`select status from travel.road_fixes where id = ${OWNER + 2} and rider_id is null`)[0]?.status === "approved" && !(await sql`select 1 from travel.road_fixes where id = ${OWNER + 1}`).length, "answers about roads of a removed rider: the approved one is gone, or the other one is left");
  ok((await sql`select count(*)::int as n from travel.legs where from_place::text like '%OLIVE%'`)[0].n === 0, "days of a removed rider are left");
  ok(!diff(rest, await snapshot(sql, 3)).length, "removing a rider changed another one");
  await db.end();
}
await sql.end();
stop();
console.log(bad.length ? `\n${bad.length} of ${checks} checks FAILED` : `\nAll ${checks} checks passed${appOnly ? " with the database's lock off" : ""}.`);
process.exit(bad.length ? 1 : 0);
