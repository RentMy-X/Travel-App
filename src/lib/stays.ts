import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import { cityOf } from "./cities";
import { familiar } from "./names";
import type { Place } from "./types";

/**
 * data/stays.json.gz: places to stay in Africa south of the equator, made by scripts/places/stays.py out of Overture Maps. For the place search:
 * the map service misses many guest farms, such as "Wandersheim" near Lüneburg (a rider, Dec 30).
 */
type File = { towns: [string, string, string][]; stays: [string, string, number, number, number, 0 | 1][] };
type Stay = { name: string[]; around: string[]; i: number };
let all: Promise<{ file: File; list: Stay[] }> | null = null;

/** The words of a name, without capitals, accents and signs: "Lüneburg" and "Luneburg" are the same. */
export const words = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f'’`]/g, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const load = () => (all ??= (async () => {
  const file = JSON.parse((await promisify(gunzip)(await readFile(join(process.cwd(), "data", "stays.json.gz")))).toString()) as File;
  const around = file.towns.map(([town, province]) => words(`${town} ${province}`));
  return { file, list: file.stays.map((s, i) => ({ name: words(s[0]), around: around[s[4]], i })) };
})().catch((e) => { all = null; throw e; }));

// They say what kind of place it is, not which one: a search needs another word as well.
const KIND_WORDS = new Set(words("hotel guest house guesthouse guestfarm lodge farm b bnb bed breakfast self catering cottage cottages chalets camp site camping campsite caravan park resort inn motel backpackers accommodation place rooms the at and near in on of die by"));
const SHORT: Record<string, string> = { kzn: "kwazulu natal", ec: "eastern cape", wc: "western cape", nc: "northern cape", fs: "free state", mp: "mpumalanga" };

/** At most `most` letters wrong, missing or too many. */
function almost(a: string, b: string, most: number): boolean {
  if (Math.abs(a.length - b.length) > most) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...next) > most) return false;
    row = next;
  }
  return row[b.length] <= most;
}
/** Typed right (2), half typed (1.5), a letter wrong (1), or another word (0). */
const like = (typed: string, word: string) => (typed === word ? 2 : typed.length >= 4 && word.startsWith(typed) ? 1.5
  : typed.length >= 5 && typed[0] === word[0] && almost(typed, word, typed.length >= 9 ? 2 : 1) ? 1 : 0);
const best = (typed: string, among: string[]) => among.reduce((m, w) => Math.max(m, like(typed, w)), 0);

/**
 * The places to stay with this name, best first: { place, exact: it is the whole name }. Every word has to be in the name, or in the town or
 * province ("Wandersheim Luneburg"); what comes after a comma only helps to choose.
 */
export async function findStays(q: string, near: [number, number]): Promise<{ place: Place; exact: boolean }[]> {
  const [first, ...rest] = q.split(","), typed = words(first), hints = rest.flatMap((r) => words(r)).flatMap((w) => words(SHORT[w] ?? w));
  if (!typed.some((w) => w.length >= 3 && !KIND_WORDS.has(w))) return [];
  const { file, list } = await load(), cos = Math.cos((near[0] * Math.PI) / 180);
  const found: { s: Stay; score: number; exact: boolean; d: number }[] = [];
  for (const s of list) {
    let sum = 0, named = false, ok = true;
    for (const w of typed) {
      const a = best(w, s.name), b = a === 2 ? 0 : Math.min(...words(SHORT[w] ?? w).map((x) => best(x, s.around)));
      if (!a && !b && !KIND_WORDS.has(w)) { ok = false; break; }
      if (a && !KIND_WORDS.has(w)) named = true;
      sum += Math.max(a, b * 0.9);
    }
    if (!ok || !named) continue;
    const [, , lat, lon] = file.stays[s.i], hint = hints.length ? hints.filter((h) => best(h, s.around) > 0).length / hints.length : 1;
    const exact = hint > 0 && s.name.join("") === typed.join("");
    // Words the rider didn't type make it less likely.
    found.push({ s, exact, score: sum / typed.length + (exact ? 2 : 0) + hint * 2 - Math.max(0, s.name.length - typed.length) * 0.05, d: Math.hypot(lat - near[0], (lon - near[1]) * cos) });
  }
  const country = new Intl.DisplayNames(["en"], { type: "region" });
  const out = found.sort((a, b) => b.score - a.score || a.d - b.d).slice(0, 10).map(({ s, exact }) => {
    const [name, kind, lat, lon, t, outside] = file.stays[s.i], [town, province, land] = file.towns[t];
    const city = cityOf({ lat, lon })?.name; // in a big city, never the suburb
    const label = [name.replace(/,/g, ""), kind || "Place to stay", city ? familiar(city, { lat, lon }) : `${outside ? "near " : ""}${familiar(town, { lat, lon })}`, province !== (city ?? town) ? province : "", land ? country.of(land) : ""].filter(Boolean).join(", ");
    return { place: { name: label, lat, lon }, exact };
  });
  return out.filter((a, i) => out.findIndex((b) => b.place.name === a.place.name) === i).slice(0, 5);
}
