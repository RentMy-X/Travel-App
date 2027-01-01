import { amountFor, amountText, isWeather, ruleActivities, UNCATEGORIZED, weatherText, whenText } from "./packing";
import type { Cell, Column } from "./sheet";
import type { ClothingRule, DefaultItem, PackingItem } from "./types";
import { unitsFor, type Units } from "./units";

/**
 * The packing list as a spreadsheet and back (Jesse, Dec 31). Pure: the database is read and written by lib/packingImport.ts.
 * A cell that the rider left alone never changes anything, so what the file can't show (such as "nights in a hotel") always stays.
 */
export type ListName = "own" | "default";
export type Entry = { /** "i5" own item, "c5" clothing, "d5" on the Default list. */ key: string; list: ListName } & ({ clothes: false; row: PackingItem | DefaultItem } | { clothes: true; row: ClothingRule });
export const LISTS: Record<ListName, string> = { own: "My list", default: "Default list" };

const COLS = ["list", "name", "heading", "qty", "days", "min", "max", "extra", "weather", "value", "activities", "border", "camping", "support", "important", "bike", "on", "key"] as const;
type Col = (typeof COLS)[number];
type Cells = Record<Col, string>;
const TITLES: Record<Col, string> = {
  list: "List", name: "Name", heading: "Heading", qty: "How many", days: "One lasts (days)", min: "At least", max: "At most", extra: "Extra", weather: "Weather", value: "Weather number", activities: "Activities",
  border: "Only border crossings", camping: "Only camping", support: "Only with support vehicle", important: "Important", bike: "Stays on the bike", on: "On the list", key: "App number",
};
const WIDTH: Partial<Record<Col, number>> = { list: 12, name: 34, heading: 22, value: 16, activities: 32, border: 12, support: 14 };
const YES_NO = ["border", "camping", "support", "important", "bike", "on"] as const, LIMITS = ["min", "max", "extra"] as const;
const WEATHER = { always: "All trips", cold: "Cold", hot: "Hot", rain: "Rainy" };
/** Names the app uses itself, so no activity can have them. */
const TAKEN = ["border crossings", "camping", "with a support vehicle"];

const low = (s: string) => s.trim().toLowerCase();
const active = (e: Entry) => e.list === "default" || (e.row as PackingItem | ClothingRule).active;
const yes = (b: boolean) => (b ? "Yes" : "No");

/** An item as its row shows it. */
export function cellsOf(e: Entry, u: Units): Cells {
  const { row: r } = e, cond = r.cond === "activity" ? "always" : r.cond, value = r.cond_value ?? "", acts = e.clothes ? ruleActivities(e.row) : e.row.activities;
  const out: Cells = {
    list: LISTS[e.list], name: r.name, heading: r.category, qty: "", days: "", min: "", max: "", extra: "", activities: acts.join(", "),
    weather: cond in WEATHER ? WEATHER[cond as "always"] : weatherText({ cond, cond_value: value }, u), value: cond === "cold" || cond === "hot" ? String(u.deg(value)) : cond === "rain" ? value : "",
    border: "", camping: "", support: "", important: yes(r.important), bike: yes(r.default_location === "bike"), on: yes(active(e)), key: e.key,
  };
  if (!e.clothes) return { ...out, qty: String(e.row.qty), border: yes(e.row.border), camping: yes(e.row.accommodations.includes("Camping")), support: yes(!e.row.bike_ok) };
  if (e.row.days_per_item == null) return { ...out, qty: String(amountFor(e.row, 1)) };
  return { ...out, days: String(Number(e.row.days_per_item)), min: String(e.row.min_qty), max: e.row.max_qty == null ? "" : String(e.row.max_qty), extra: e.row.fixed ? String(e.row.fixed) : "" };
}

/** What the Excel file holds. Only an admin has more than one list, so only an admin's file has a column for it. */
export function sheetOf(entries: Entry[], o: { admin: boolean; headings: string[]; units: Units }): { columns: Column[]; rows: Cell[][]; help: [string, string][] } {
  const cols = COLS.filter((c) => c !== "list" || o.admin), title = (c: Col) => (c === "value" ? `${TITLES.value} (${o.units.degree}, or % for rain)` : TITLES[c]);
  const choices = (c: Col) => (c === "list" ? Object.values(LISTS) : c === "heading" ? o.headings : c === "weather" ? Object.values(WEATHER) : (YES_NO as readonly Col[]).includes(c) ? ["Yes", "No"] : undefined);
  const nums: Col[] = ["qty", "days", ...LIMITS, "value"];
  return {
    columns: cols.map((c) => ({ title: title(c), width: WIDTH[c] ?? 11, choices: choices(c), free: c === "heading" || c === "weather", quiet: c === "key" })),
    rows: entries.map((e) => { const x = cellsOf(e, o.units); return cols.map((c) => (nums.includes(c) && x[c] !== "" && Number.isFinite(Number(x[c])) ? Number(x[c]) : x[c])); }),
    help: [
      ["How it works", "Change the first sheet, save the file, and import it in the app: My Settings, Packing list, Change many at once. The app first shows what will change."],
      ["A new item", "Add a row with at least a name and a heading. Leave the App number empty."],
      ["Take an item off", "Delete its row. The app asks before it takes anything off."],
      ...(o.admin ? [["List", "My list is your own. The Default list is what every new rider starts with; clothing can't be on it."] as [string, string]] : []),
      ["How many", "The number you pack on every trip. For clothing, use this or One lasts, not both."],
      ["One lasts (days)", "Only for clothing: 1 is one a day, 2 is one for every two days, 0.5 is two a day."],
      ["At least, At most, Extra", "Only for clothing with One lasts: the smallest and largest amount, and extra on top."],
      ["Weather", `All trips, Cold (below the number), Hot (above the number) or Rainy (from that chance of rain). Temperatures are in ${o.units.degree}.`],
      ["Activities", "Pack it only when you plan one of these. Put a comma between them. Empty: whatever you plan."],
      ["Only ...", "Pack it only on trips that have this. Not for clothing."],
      ["Important", "The app reminds you on the morning of departure."],
      ["On the list", "No: taken off your list. You can put it back at any time."],
      ["App number", "Leave it as it is. With it, the app knows an item that you gave another name."],
    ],
  };
}

export type Line = { label: string; from: string; to: string };
/** What an import does. `set`: the columns of the database that change. */
export type Change = { entry: Entry; set: Record<string, unknown>; lines: Line[] };
export type New = { list: ListName; clothes: boolean; set: Record<string, unknown>; name: string; about: string };
export type Plan = {
  problems: { row: number; text: string }[]; changes: Change[]; added: New[];
  /** On a list that is in the file, but without a row. They stay, unless the rider ticks them. */ missing: Entry[];
  newHeadings: string[]; newActivities: string[]; /** Rows of the Default list, in the file of someone who is no admin. */ leftOut: number;
};

const toNumber = (s: string) => { const t = s.trim().replace(/\s*(°\s*[CF]?|%)$/i, "").replace(",", "."); return /^-?\d+(\.\d+)?$|^-?\.\d+$/.test(t) ? Number(t) : NaN; };
const toYes = (s: string) => (["yes", "y", "true", "1", "x"].includes(low(s)) ? true : ["no", "n", "false", "0", ""].includes(low(s)) ? false : null);
const toWeather = (s: string) => ({ "": "always", "all trips": "always", cold: "cold", below: "cold", hot: "hot", above: "hot", rainy: "rain", rain: "rain" })[low(s)] ?? null;
const same = (c: Col, a: string, b: string) => {
  if (a.trim() === b.trim()) return true;
  if ((YES_NO as readonly Col[]).includes(c)) return toYes(a) != null && toYes(a) === toYes(b);
  if (c === "weather") return toWeather(a) != null && toWeather(a) === toWeather(b);
  if (c === "activities") { const l = (s: string) => s.split(",").map(low).filter(Boolean).sort().join(); return l(a) === l(b); }
  if (c === "heading") return low(a) === low(b);
  return ["qty", "days", ...LIMITS, "value"].includes(c) && !!a.trim() && !!b.trim() && toNumber(a) === toNumber(b);
};

/** Finds the row with the column headings, and which column is where. Null: this isn't the packing list. */
function findHead(sheets: string[][][]) {
  const bare = (s: string) => low(s.replace(/\(.*/, ""));
  for (const rows of sheets) for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const at = new Map<Col, number>();
    rows[r].forEach((t, i) => { const c = COLS.find((x) => low(TITLES[x].replace(/\(.*/, "")) === bare(t)); if (c && !at.has(c)) at.set(c, i); });
    if (at.has("name") && at.size > 2) return { rows, r, at, fahrenheit: at.has("value") ? /°?\s*F\b/.test(rows[r][at.get("value")!].replace(/^[^(]*/, "")) : null, celsius: at.has("value") && /°\s*C\b/.test(rows[r][at.get("value")!]) };
  }
  return null;
}

/** Compare the file with what the rider has. Null: the packing list isn't in it. */
export function planImport(sheets: string[][][], entries: Entry[], o: { admin: boolean; units: Units; headings: string[]; activities: string[] }): Plan | null {
  const head = findHead(sheets);
  if (!head) return null;
  // The degrees of the file count, also when the rider chose other units since.
  const u = head.fahrenheit ? unitsFor({ ...o.units.choice, temp: "F" }) : head.celsius ? unitsFor({ ...o.units.choice, temp: "C" }) : o.units;
  const plan: Plan = { problems: [], changes: [], added: [], missing: [], newHeadings: [], newActivities: [], leftOut: 0 };
  const has = (c: Col) => head.at.has(c);
  type Row = { n: number; x: Cells; list: ListName; entry?: Entry; keyed?: boolean };
  const rows: Row[] = [];
  head.rows.slice(head.r + 1).forEach((l, i) => {
    const x = Object.fromEntries(COLS.map((c) => [c, String(l[head.at.get(c) ?? -1] ?? "").replace(/\s+/g, " ").trim()])) as Cells, n = head.r + i + 2;
    if (COLS.every((c) => c === "list" || c === "key" || !x[c] || ((YES_NO as readonly Col[]).includes(c) && toYes(x[c]) === false))) { if (!x.key) return; }
    const said = low(x.list), list = !said ? (/^d\d/i.test(x.key) ? "default" : "own") : said === low(LISTS.own) ? "own" : said === low(LISTS.default) ? "default" : null;
    if (!list) { plan.problems.push({ row: n, text: `List: "${x.list}" is not a list. Choose My list or Default list.` }); return; }
    if (list === "default" && !o.admin) { plan.leftOut++; return; }
    rows.push({ n, x, list });
  });

  // Which item each row is: by its App number, and else by its name. A copied row has the number of the first: the one that kept the name stays that item.
  const free = new Set(entries), byKey = new Map(entries.map((e) => [e.key, e]));
  for (const keepsName of [true, false]) for (const r of rows) {
    const e = byKey.get(low(r.x.key));
    if (r.entry || !e || !free.has(e) || e.list !== r.list || (keepsName && low(r.x.name) !== low(e.row.name))) continue;
    r.entry = e; r.keyed = true; free.delete(e);
  }
  for (const r of rows) {
    if (r.entry) continue;
    const l = [...free].filter((e) => e.list === r.list && low(e.row.name) === low(r.x.name)), e = l.find(active) ?? l[0];
    if (e) { r.entry = e; free.delete(e); }
  }

  const spelled = (known: string[], extra: string[], s: string) => {
    const hit = [...known, ...extra].find((k) => low(k) === low(s));
    if (!hit) extra.push(s);
    return hit ?? s;
  };
  /** The final name of every item, to find two with the same one. */
  const names: { list: ListName; name: string; on: boolean; touched: boolean; n: number; missing?: boolean }[] = [];
  for (const r of rows) {
    const { x, entry: e, n } = r, was = e ? cellsOf(e, u) : null, clothes = e ? e.clothes : r.list === "own" && (low(x.heading) === "clothing" || !!x.days || LIMITS.some((c) => x[c]));
    const set: Record<string, unknown> = {}, lines: Line[] = [], before = plan.problems.length;
    const bad = (c: Col, text: string) => { plan.problems.push({ row: n, text: `${TITLES[c]}: ${text}` }); };
    const differs = (c: Col) => has(c) && (was ? !same(c, x[c], was[c]) : !!x[c]);
    const line = (label: string, from: string, to: string) => lines.push({ label, from: from || "none", to: to || "none" });
    const wrong = [...COLS].find((c) => /^#(name|value|ref|div\/0|n\/a|num|null)[!?]?$/i.test(x[c]));
    if (wrong) { bad(wrong, `Excel couldn't work this out (${x[wrong]}). Type it again.`); continue; }

    if (!x.name) bad("name", "Type what the item is.");
    else if (x.name.length > 80) bad("name", "Use at most 80 characters.");
    else if (differs("name")) { set.name = x.name; if (was) line("Name", was.name, x.name); }

    if (has("heading") && !x.heading) bad("heading", "Choose a heading.");
    else if (!was && !has("heading")) bad("heading", "The file has no column for the heading, which a new item needs.");
    else if (x.heading.length > 40) bad("heading", "Use at most 40 characters.");
    else if (differs("heading")) {
      if (!e && r.list === "default" && low(x.heading) === "clothing") bad("heading", "Clothing can't be on the Default list. Every new rider starts with the app's own clothes.");
      else { set.category = spelled(o.headings, plan.newHeadings, x.heading); if (was) line("Heading", was.heading, String(set.category)); }
    }

    // How many.
    const whole = (c: Col, least: number) => { const v = toNumber(x[c]); if (Number.isInteger(v) && v >= least && v <= 999) return v; bad(c, `"${x[c]}" is not a whole number from ${least} to 999.`); return null; };
    if (!clothes) {
      for (const c of ["days", ...LIMITS] as const) if (x[c]) bad(c, "This is only for clothing. Leave it empty.");
      if (differs("qty")) { const v = x.qty ? whole("qty", 1) : (bad("qty", "Type how many you pack."), null); if (v != null) { set.qty = v; if (was) line("How many", was.qty, String(v)); } }
    } else {
      const byDays = !!was?.days, both = !!x.qty && !!x.days;
      // Exactly one of the two was filled in. With both, the one that the rider added counts.
      const days = both ? (was ? !byDays : null) : x.days ? true : x.qty ? false : null;
      if (days == null && (both || (was ? has("qty") && has("days") : false))) bad("qty", both ? "Fill in How many or One lasts, not both." : "Fill in How many or One lasts.");
      else if (days === true && (differs("days") || LIMITS.some(differs) || !byDays)) {
        const d = toNumber(x.days);
        if (!(d > 0 && d <= 365)) bad("days", `"${x.days}" is not a number of days. Type for example 2, or 0.5 for two a day.`);
        else {
          const from = byDays ? was! : null, min = !has("min") && from ? Number(from.min) : x.min ? whole("min", 0) : from ? 0 : 1, max = !has("max") && from ? (from.max ? Number(from.max) : null) : x.max ? whole("max", 1) : null, extra = !has("extra") && from ? Number(from.extra || 0) : x.extra ? whole("extra", 0) : 0;
          if (min != null && max != null && max < min) bad("max", "The largest amount can't be less than the smallest.");
          else if (min != null && extra != null) {
            Object.assign(set, { days_per_item: d, per_day: Math.round(10000 / d) / 10000, min_qty: min, max_qty: max, fixed: extra });
            const say = (v: string) => (v ? `${v} ${Number(v) === 1 ? "day" : "days"}` : "");
            if (was && !byDays) line("How many", `${was.qty} on every trip`, amountText({ days_per_item: d, fixed: 0, min_qty: 0, max_qty: null }));
            else if (was && differs("days")) line("One lasts", say(was.days), say(String(d)));
            if (was) for (const c of LIMITS) { const v = { min, max: max ?? "", extra: extra || "" }[c]; if (!byDays ? v !== "" && !(c === "min" && v === 1) : differs(c) && String(v) !== was[c]) line(TITLES[c], was[c], String(v)); }
          }
        }
      } else if (days === false && (differs("qty") || byDays || LIMITS.some(differs))) {
        const left = LIMITS.find((c) => x[c] && (!was || !same(c, x[c], was[c]))), v = whole("qty", 1);
        if (left) bad(left, "This only works together with One lasts. Leave it empty.");
        else if (v != null && (differs("qty") || byDays)) {
          Object.assign(set, { days_per_item: null, per_day: 0, fixed: v, min_qty: 1, max_qty: null });
          if (was) line("How many", byDays ? amountText(e!.row as ClothingRule) : was.qty, byDays ? `${v} on every trip` : String(v));
        }
      }
    }

    // The weather and the activities.
    const old = e ? { cond: e.row.cond === "activity" ? "always" : e.row.cond, cond_value: e.row.cond === "activity" ? null : e.row.cond_value, activities: e.clothes ? ruleActivities(e.row) : e.row.activities } : { cond: "always", cond_value: null as string | null, activities: [] as string[] };
    const now = { ...old };
    const cond = differs("weather") ? toWeather(x.weather) : old.cond;
    if (cond == null) bad("weather", `"${x.weather}" is not a choice. Choose All trips, Cold, Hot or Rainy.`);
    else if (isWeather(cond) && (cond !== old.cond || differs("value"))) {
      const v = toNumber(x.value), rain = cond === "rain";
      if (!Number.isFinite(v)) bad("value", x.value ? `"${x.value}" is not a number.` : "Type a number for the weather.");
      else if (rain ? v < 1 || v > 100 : u.toC(v) < -50 || u.toC(v) > 60) bad("value", rain ? "Type a chance of rain from 1 to 100." : `${x.value}${u.degree} can't be right.`);
      else Object.assign(now, { cond, cond_value: String(rain || cond !== old.cond || String(v) !== was?.value ? (rain ? v : u.toC(v)) : old.cond_value) });
    } else if (!isWeather(cond)) {
      if (differs("value") && x.value) bad("value", "Choose Cold, Hot or Rainy with this number, or leave it empty.");
      if (cond !== old.cond) Object.assign(now, { cond, cond_value: null });
    }
    if (differs("activities")) {
      const parts = x.activities.split(/[,;]/).map((s) => s.trim()).filter(Boolean), known = [...o.activities, ...old.activities], acts: string[] = [];
      for (let i = 0; i < parts.length; i++) {
        // An activity can have a comma in its own name.
        let k = parts.length; while (k > i + 1 && !known.some((a) => low(a) === low(parts.slice(i, k).join(", ")))) k--;
        const s = parts.slice(i, k).join(", "); i = k - 1;
        if (low(s) === low(UNCATEGORIZED)) continue;
        if (TAKEN.includes(low(s))) { bad("activities", `"${s}" has a column of its own.`); continue; }
        if (s.length > 40) { bad("activities", `"${s}" is too long. Use at most 40 characters.`); continue; }
        const a = spelled(known, plan.newActivities, s);
        if (!acts.includes(a)) acts.push(a);
      }
      now.activities = acts;
    }
    const weathers = now.cond !== old.cond || now.cond_value !== old.cond_value, plans = now.activities.join("|") !== old.activities.join("|");
    if (weathers || plans) {
      Object.assign(set, now);
      if (was && weathers) line("Weather", weatherText(old, o.units), weatherText(now, o.units));
      if (was && plans) line("Activities", old.activities.length ? old.activities.join(", ") : "any", now.activities.length ? now.activities.join(", ") : "any");
    }

    // Yes or No.
    const tick = (c: (typeof YES_NO)[number]): boolean | null => { if (!differs(c)) return null; const v = toYes(x[c]); if (v == null) bad(c, `"${x[c]}" is not Yes or No.`); return v; };
    const flag = (c: (typeof YES_NO)[number], put: (v: boolean) => void) => { const v = tick(c); if (v == null) return; put(v); if (was) line(TITLES[c], was[c] || "No", yes(v)); };
    if (clothes) { for (const c of ["border", "camping", "support"] as const) if (toYes(x[c]) !== false) bad(c, "This isn't possible for clothing. Leave it empty."); }
    else {
      const rest = ((e?.row as DefaultItem | undefined)?.accommodations ?? []).filter((a) => a !== "Camping");
      flag("border", (v) => { set.border = v; }); flag("support", (v) => { set.bike_ok = !v; }); flag("camping", (v) => { set.accommodations = v ? [...rest, "Camping"] : rest; });
    }
    flag("important", (v) => { set.important = v; }); flag("bike", (v) => { set.default_location = v ? "bike" : "bag"; });
    // Only packed with a support vehicle: then it goes in the vehicle (Jesse, Jan 1).
    const side = set.default_location as string | undefined, bikeOk = set.bike_ok as boolean | undefined;
    if (!clothes && !(bikeOk ?? (e?.row as DefaultItem | undefined)?.bike_ok ?? true)) {
      if (side === "bike") bad("bike", "An item that is only for trips with a support vehicle goes in the vehicle. Change one of the two.");
      else if (bikeOk === false && e?.row.default_location === "bike" && side == null) { set.default_location = "bag"; line(TITLES.bike, "Yes", "No"); }
    }
    // An empty cell is no answer here, so nothing goes off the list by accident.
    const on = !has("on") || !x.on ? (r.keyed ? null : true) : toYes(x.on), wasOn = e ? active(e) : true;
    if (has("on") && x.on && on == null) bad("on", `"${x.on}" is not Yes or No.`);
    else if (on != null && on !== wasOn) {
      if (r.list === "default") bad("on", "To take it off the Default list, delete the row.");
      else { set.active = on; if (was) line("On the list", yes(wasOn), yes(on)); }
    }

    names.push({ list: r.list, name: low(x.name), on: (set.active as boolean | undefined) ?? wasOn, touched: !e || "name" in set || "active" in set, n });
    if (plan.problems.length > before) continue;
    if (e) { if (Object.keys(set).length) plan.changes.push({ entry: e, set, lines }); continue; }
    const full = { name: x.name, category: "", activities: [], accommodations: [], bike_ok: true, border: false, cond: "always", cond_value: null, days_per_item: null, fixed: 1, min_qty: 1, max_qty: null, qty: 1, ...set } as unknown as DefaultItem & ClothingRule;
    const when = whenText(full, o.units);
    plan.added.push({ list: r.list, clothes, set, name: x.name, about: [full.category, clothes ? amountText(full) : full.qty > 1 && `${full.qty} on every trip`, when && when[0].toLowerCase() + when.slice(1), set.active === false && "not on the list"].filter(Boolean).join(", ") });
  }

  // Only lists that are in the file: a file with only the own list says nothing about the Default list.
  const lists = new Set(rows.map((r) => r.list));
  plan.missing = [...free].filter((e) => lists.has(e.list) && active(e));
  for (const e of free) if (active(e)) names.push({ list: e.list, name: low(e.row.name), on: true, touched: false, n: 0, missing: lists.has(e.list) });
  for (const [i, a] of names.entries()) {
    if (!a.touched || !a.on || !a.name) continue;
    const b = names.find((y, k) => k !== i && y.on && y.list === a.list && y.name === a.name && (!y.touched || k < i));
    if (b) plan.problems.push({ row: a.n, text: b.n ? `Name: this is the same name as row ${b.n}. Give one of them another name.` : `Name: an item with this name is on ${a.list === "own" ? "your" : "the Default"} list already, but not in the file. Choose another name.` });
  }
  plan.problems.sort((a, b) => a.row - b.row);
  return plan;
}
