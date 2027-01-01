// The packing list as a spreadsheet and back, without the app: what Excel, Google Sheets and a CSV file make of it, and every mistake a rider can type.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";

registerHooks({ resolve: (s, c, next) => next(/^\.\.?\//.test(s) && !/\.\w+$/.test(s) ? `${s}.ts` : s, c) });
const { planImport, sheetOf, cellsOf } = await import("../src/lib/packingFile.ts");
const { readSheets, writeXlsx } = await import("../src/lib/sheet.ts");
const { unitsFor, METRIC } = await import("../src/lib/units.ts");
const km = unitsFor(METRIC), mi = unitsFor({ dist: "mi", temp: "F" });

const item = (id, name, category, more = {}) => ({ key: `i${id}`, list: "own", clothes: false, row: { id, name, category, modes: ["motorcycle"], kinds: [], activities: [], accommodations: [], qty: 1, default_location: "bag", bike_ok: true, border: false, important: false, cond: "always", cond_value: null, active: true, ...more } });
const rule = (id, name, more = {}) => ({ key: `c${id}`, list: "own", clothes: true, row: { id, name, category: "Clothing", days_per_item: "2", fixed: 0, min_qty: 1, max_qty: null, cond: "always", cond_value: null, activities: [], important: false, default_location: "bag", active: true, sort: 100, ...more } });
const def = (id, name, category) => ({ ...item(id, name, category), key: `d${id}`, list: "default" });
const LIST = [
  item(1, "Torch", "Electronics"), item(2, "Biltong & \"droëwors\", <2 kg>; ½", "Shoes and extras", { accommodations: ["Hotel", "Camping"], important: true, default_location: "bike" }),
  item(3, "=SUM(1)", "Tools", { qty: 2, bike_ok: false }), item(4, "Fan", "Camping", { cond: "hot", cond_value: "25", activities: ["Hiking", "Gym"] }), item(5, "Belt(s)", "Shoes and extras", { active: false }), item(6, "Old", "Tools", { activities: ["Uncategorized"] }),
  rule(1, "Shirts", { days_per_item: "0.67", max_qty: 7, fixed: 1 }), rule(2, "Rain suit", { days_per_item: null, fixed: 1, cond: "rain", cond_value: "40" }), rule(3, "Swimwear", { cond: "activity", cond_value: "Swimming" }), rule(4, "Suit", { cond: "kind", cond_value: "Business", days_per_item: null, fixed: 0 }), rule(5, "Fleece", { cond: "cold", cond_value: "12.5" }),
  def(1, "Torch", "Electronics"), def(2, "Hat(s)", "Shoes and extras"),
];
const O = { admin: true, units: km, headings: ["Documents", "Electronics", "Clothing", "Toiletries and health", "Shoes and extras", "Tools", "Camping"], activities: ["Hiking", "Gym", "Swimming", "Meals, drinks"] };
const file = (l = LIST, o = O) => { const { columns, rows, help } = sheetOf(l, o); return writeXlsx("Packing list", columns, rows, help); };
const read = (b, o = O, l = LIST) => planImport(readSheets(b), l, o);
const quiet = (p, why) => { assert.ok(p, why); assert.deepEqual([p.problems, p.changes, p.added, p.missing, p.newHeadings, p.newActivities], [[], [], [], [], [], []], why); };

quiet(read(file()), "as it was made");
quiet(read(file(LIST, { ...O, units: mi })), "made in °F, read by a rider in °C");
quiet(read(file(), { ...O, units: mi }), "made in °C, read by a rider in °F");

// What other programs make of it.
const table = sheetOf(LIST, O), grid = [table.columns.map((c) => c.title), ...table.rows].map((r) => r.map(String));
const q = (s) => (/[",;\t\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s), csv = (g, sep, comma) => g.map((r) => r.map((v) => q(comma && /^\d+\.\d+$/.test(v) ? v.replace(".", ",") : v)).join(sep)).join("\r\n") + "\r\n";
quiet(read(Buffer.from(csv(grid, ","))), "CSV with commas");
quiet(read(Buffer.from("\ufeff" + csv(grid, ";", true))), "CSV with semicolons and decimal commas, as Excel saves it in South Africa");
quiet(read(Buffer.from("sep=;\r\n" + csv(grid, ";", true))), "CSV with a sep= line");
quiet(read(Buffer.from("\ufeff" + csv(grid, "\t"), "utf16le")), "Unicode text");
quiet(read(Buffer.from(csv(grid, ";", true), "latin1")), "CSV in Windows' letters");
if (existsSync("/usr/bin/soffice")) {
  const dir = mkdtempSync("/tmp/listfile-"); writeFileSync(join(dir, "a.xlsx"), file());
  const to = (f, as, out) => { execFileSync("soffice", ["--headless", `-env:UserInstallation=file://${dir}/lo`, "--convert-to", as, "--outdir", join(dir, out), join(dir, f)], { stdio: "ignore" }); return readFileSync(join(dir, out, `a.${as.split(":")[0]}`)); };
  quiet(read(to("a.xlsx", "xlsx", "x")), "saved again by LibreOffice"); quiet(read(to("a.xlsx", "csv", "c")), "CSV from LibreOffice");
  quiet(read(to("x/a.xlsx", "ods", "o") && to("o/a.ods", "xlsx", "y")), "by way of another kind of file");
  assert.throws(() => readSheets(to("a.xlsx", "xls", "z")), /old/);
} else console.log("LibreOffice isn't here: left that part out.");
assert.throws(() => readSheets(Buffer.from("PK\x03\x04 broken")), /damaged/);
assert.throws(() => readSheets(Buffer.from([137, 80, 78, 71, 0, 0, 1])), /kind/);
assert.equal(planImport(readSheets(Buffer.from("a,b\n1,2")), LIST, O), null);
assert.equal(planImport(readSheets(Buffer.from("\n")), LIST, O), null);

// Changes. `put`: cells by the key of their row.
const T = grid[0], C = (t) => T.findIndex((x) => x.startsWith(t));
function plan(put, { drop = [], add = [], o = O, l = LIST } = {}) {
  const g = grid.filter((r) => !drop.includes(r.at(-1))).map((r) => r.map((v, i) => put[r.at(-1)]?.[T[i].replace(/ \(.*/, "")] ?? v));
  for (const a of add) g.push(T.map((t) => a[t.replace(/ \(.*/, "")] ?? ""));
  return planImport([g], l, o);
}
const one = (put, x) => { const p = plan(put, x); assert.deepEqual(p.problems, []); assert.equal(p.changes.length, 1, JSON.stringify(p.changes)); return { set: p.changes[0].set, say: p.changes[0].lines.map((l) => `${l.label}: ${l.from} > ${l.to}`), p }; };
const no = (put, text, x) => { const p = plan(put, x); assert.match(p.problems.map((z) => z.text).join(" "), text); return p; };

assert.deepEqual(one({ i1: { Name: "Head torch" } }).set, { name: "Head torch" });
assert.deepEqual(one({ i1: { Heading: "tools" } }).set, { category: "Tools" });
assert.deepEqual(one({ i1: { Heading: "Fishing" } }).p.newHeadings, ["Fishing"]);
assert.deepEqual(one({ i1: { "How many": "3" } }).set, { qty: 3 });
assert.deepEqual(one({ i1: { Important: "x" } }).set, { important: true });
assert.deepEqual(one({ i2: { "Only camping": "No" } }).set, { accommodations: ["Hotel"] }); // what the file can't show stays
assert.deepEqual(one({ i3: { "Only with support vehicle": "" } }).set, { bike_ok: true });
assert.deepEqual(one({ i5: { "On the list": "Yes" } }).set, { active: true });
assert.deepEqual(one({ i1: { "On the list": "no" } }).set, { active: false });
quiet(plan({ i1: { "On the list": "" }, i2: { Weather: "" } }), "empty cells that say nothing");
assert.deepEqual(one({ i4: { "Weather number": "28,5" } }), { ...one({ i4: { "Weather number": "28.5" } }), set: { cond: "hot", cond_value: "28.5", activities: ["Hiking", "Gym"] }, say: ["Weather: Above 25° > Above 28.5°"] });
assert.deepEqual(one({ i1: { Weather: "Cold", "Weather number": "10" } }).set, { cond: "cold", cond_value: "10", activities: [] });
assert.deepEqual(one({ i4: { Weather: "All trips" } }).set, { cond: "always", cond_value: null, activities: ["Hiking", "Gym"] });
assert.deepEqual(one({ i4: { Activities: "gym; Meals, drinks, Yoga" } }).set.activities, ["Gym", "Meals, drinks", "Yoga"]);
assert.deepEqual(one({ i4: { Activities: "gym; Meals, drinks, Yoga" } }).p.newActivities, ["Yoga"]);
assert.deepEqual(one({ i6: { Activities: "Hiking" } }).set.activities, ["Hiking"]);
assert.deepEqual(one({ c3: { Activities: "Swimming, Gym" } }).set, { cond: "always", cond_value: null, activities: ["Swimming", "Gym"] });
assert.deepEqual(one({ c4: { Activities: "Gym" } }).set, { cond: "kind", cond_value: "Business", activities: ["Gym"] });
assert.deepEqual(one({ c5: { "One lasts": "3" } }), { p: one({ c5: { "One lasts": "3" } }).p, set: { days_per_item: 3, per_day: 0.3333, min_qty: 1, max_qty: null, fixed: 0 }, say: ["One lasts: 2 days > 3 days"] });
assert.deepEqual(one({ c1: { "At most": "" } }).set, { days_per_item: 0.67, per_day: 1.4925, min_qty: 1, max_qty: null, fixed: 1 });
assert.deepEqual(one({ c2: { "How many": "", "One lasts": "2" } }).set, { days_per_item: 2, per_day: 0.5, min_qty: 1, max_qty: null, fixed: 0 });
assert.deepEqual(one({ c2: { "One lasts": "2" } }).say, ["How many: 1 on every trip > 1 for every 2 days"]);
assert.deepEqual(one({ c5: { "How many": "2" } }).set, { days_per_item: null, per_day: 0, fixed: 2, min_qty: 1, max_qty: null });
{ const p = planImport([grid.map((r, i) => r.map((v, c) => (c === C("Weather number") && r.at(-1) === "i4" ? "86" : !i && c === C("Weather number") ? "Weather number (°F, or % for rain)" : r.at(-1) === "c5" && c === C("Weather number") ? "55" : v)))], LIST, O); assert.deepEqual(p.problems, []); assert.deepEqual(p.changes.map((x) => x.set.cond_value), ["30"]); }

// New, copied, missing and swapped rows, and files with fewer columns.
{ const p = plan({}, { add: [{ Name: "Ear plugs", Heading: "Toiletries and health" }, { Name: "Bandana", Heading: "clothing", "One lasts": "3" }, { List: "Default list", Name: "Ear plugs", Heading: "Tools" }, {}] });
  assert.deepEqual(p.problems, []); assert.deepEqual(p.added.map((a) => [a.list, a.clothes, a.set]), [["own", false, { name: "Ear plugs", category: "Toiletries and health" }], ["own", true, { name: "Bandana", category: "Clothing", days_per_item: 3, per_day: 0.3333, min_qty: 1, max_qty: null, fixed: 0 }], ["default", false, { name: "Ear plugs", category: "Tools" }]]); assert.equal(p.changes.length, 0); }
{ const copy = Object.fromEntries(T.map((t, i) => [t.replace(/ \(.*/, ""), grid[4][i]])), p = plan({}, { add: [{ ...copy, Name: "Big fan" }] }); assert.deepEqual([p.problems, p.changes], [[], []]); assert.deepEqual(p.added.map((a) => a.set.name), ["Big fan"]); assert.equal(p.added[0].set.cond_value, "25"); }
{ const p = plan({}, { drop: ["i1", "i5", "d2"] }); assert.deepEqual(p.missing.map((e) => e.key), ["i1", "d2"]); assert.equal(p.changes.length, 0); } // Belt(s) was off already
assert.deepEqual(plan({}, { drop: ["d1", "d2"] }).missing, []); // a file with only the own list
assert.deepEqual(plan({ i1: { Name: "Old" }, i6: { Name: "Torch" } }).problems, []);
quiet(planImport([grid.map((r) => [r[C("Name")], r[C("Heading")], r[C("Important")], r[C("App")]])], LIST, O), "fewer columns");
{ const own = LIST.filter((e) => e.list === "own"), p = plan({}, { l: own, o: { ...O, admin: false } }); assert.equal(p.leftOut, 2); quiet(p, "an admin's file with a rider"); assert.ok(!sheetOf(own, { ...O, admin: false }).columns.some((c) => c.title === "List")); assert.doesNotMatch(JSON.stringify(sheetOf(own, { ...O, admin: false })), /Default/); }
{ const other = LIST.filter((e) => e.list === "own").map((e) => ({ ...e, key: e.key + "99", row: { ...e.row, id: e.row.id + 99 } })); quiet(plan({}, { l: other, o: { ...O, admin: false } }), "a file from someone else goes by name"); }

// Mistakes.
no({ i1: { Name: "" } }, /Name: Type what/); no({ i1: { Heading: "" } }, /Choose a heading/); no({ i1: { "How many": "two" } }, /whole number/); no({ i1: { "How many": "1.5" } }, /whole number/); no({ i1: { "How many": "" } }, /how many/);
no({ i1: { "One lasts": "2" } }, /only for clothing/); no({ c5: { "Only camping": "Yes" } }, /isn't possible for clothing/); no({ c5: { "One lasts": "46023" } }, /not a number of days/); no({ c5: { "One lasts": "" } }, /How many or One lasts/); no({ c1: { "At most": "0" } }, /At most/); no({ c1: { "At least": "9" } }, /largest amount/);
no({ c2: { "At least": "2" } }, /together with One lasts/); no({ i1: { Weather: "Windy" } }, /not a choice/); no({ i1: { Weather: "Cold" } }, /Type a number/); no({ i1: { "Weather number": "12" } }, /Choose Cold, Hot/); no({ i4: { "Weather number": "250" } }, /can't be right/); no({ c2: { "Weather number": "140" } }, /1 to 100/);
no({ i1: { Important: "maybe" } }, /not Yes or No/); no({ i1: { Name: "#NAME?" } }, /couldn't work this out/); no({ i1: { List: "Ours" } }, /not a list/); no({ i4: { Activities: "Camping" } }, /column of its own/); no({ d1: { "On the list": "No" } }, /delete the row/);
no({ i1: { Name: "shirts" } }, /same name as row/); no({ i1: { Name: "Old" } }, /not in the file/, { drop: ["i6"] }); no({}, /same name as row/, { add: [{ Name: "New", Heading: "Tools" }, { Name: "new", Heading: "Tools" }] }); no({}, /Clothing can't be on the Default list/, { add: [{ List: "Default list", Name: "Vest", Heading: "Clothing" }] }); no({}, /not both/, { add: [{ Name: "Vest", Heading: "Clothing", "One lasts": "1", "How many": "2" }] });
no({ d1: { Name: "Hat(s)" } }, /same name/); assert.equal(no({ i2: { Important: "?" } }, /Important/).problems[0].row, 3);
// Only with a support vehicle: in the vehicle.
no({ i3: { "Stays on the bike": "Yes" } }, /goes in the vehicle/); no({ i1: { "Only with support vehicle": "Yes", "Stays on the bike": "Yes" } }, /goes in the vehicle/);
assert.deepEqual(one({ i2: { "Only with support vehicle": "Yes" } }).set, { bike_ok: false, default_location: "bag" });
assert.deepEqual(one({ i3: { "Only with support vehicle": "", "Stays on the bike": "Yes" } }).set, { bike_ok: true, default_location: "bike" });
assert.equal(cellsOf(LIST[7], km).qty, "1");
console.log("The packing list goes to a spreadsheet and back.");
