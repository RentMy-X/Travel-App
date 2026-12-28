import { START_NAMES } from "./startNames";

/**
 * Our own names for towns (Jesse, Dec 28), for all riders: the official new name with the old one in brackets, "Gqeberha (Port Elizabeth)".
 * A search for either finds the town. Admins keep the list on the Admin page.
 * `map`: what the map called the town when it was put on the list; it is shown again when the town is taken off (`off`).
 * `also`: other names the app has shown, so that trips saved under those are found too.
 */
export type TownName = { map: string; name: string; old: string | null; lat: number; lon: number; also?: string[]; off?: boolean };
type At = { lat: number; lon: number };
/** Belfast is a town in Mpumalanga and a city in Ireland: a name only counts this close to the town on the list. */
const NEAR_KM = 40;

/**
 * The list as this server knows it (lib/townNames.ts keeps it fresh). `version` goes up with every change; 0 is the list in the code.
 * On globalThis, because a build can hold this file more than once (screens, addresses), each with its own variables.
 */
type List = { version: number; names: TownName[] };
const all = globalThis as { __towns?: List };
export const townList = (): List => (all.__towns ??= { version: 0, names: START_NAMES });
export const setTownList = (version: number, names: TownName[]) => { all.__towns = { version, names }; };

export const shownName = (t: TownName) => (t.off ? t.map : t.old ? `${t.name} (${t.old})` : t.name);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** What the app itself has called the town: enough to know it by without a position. */
const ours = (t: TownName) => [t.map, shownName(t), ...(t.old ? [`${t.old} (${t.name})`, `${t.name} (${t.old})`] : []), ...(t.also ?? [])];
const allNames = (t: TownName) => [...new Set([...ours(t), t.name, ...(t.old ? [t.old] : [])])];
export function near(t: At, at: At): boolean {
  const cos = Math.cos((t.lat * Math.PI) / 180);
  return Math.hypot(t.lat - at.lat, (t.lon - at.lon) * cos) * 111.2 <= NEAR_KM;
}
const find = (town: string, at?: At) => townList().names.find((t) => (at ? near(t, at) && allNames(t).some((n) => same(n, town)) : ours(t).some((n) => same(n, town))));

/**
 * "Gqeberha" → "Gqeberha (Port Elizabeth)", also in a longer label ("Gqeberha, Eastern Cape", "Shell · near Gqeberha").
 * `at`: where the place is; without it only names that can't be another town are changed.
 */
export function familiar(name: string, at?: At): string {
  if (!name) return name;
  const parts = name.split(", ").map((part, i) => {
    const [, before, raw, after] = part.match(/^((?:.* · )?(?:near |\d+ km from )?)(.+?)( \(\d+ km\))?$/i) ?? [null, "", part, ""];
    // The map service sometimes gives this municipality as the town itself.
    const town = i === 0 && raw === "Dr Beyers Naudé" ? "Graaff-Reinet" : raw;
    const hit = find(town, at);
    return `${before}${hit ? shownName(hit) : town}${after ?? ""}`;
  });
  return parts.filter((p, i) => i === 0 || p !== parts[0]).join(", ");
}

/** A text of the app itself ("No fuel after Gqeberha") about these places, with our names for the towns there. */
export function renameText(text: string, at: At[]): string {
  const towns = townList().names.filter((t) => at.some((p) => near(t, p)));
  if (!text || !towns.length) return text;
  const to = new Map(towns.flatMap((t) => allNames(t).map((n) => [n, shownName(t)] as [string, string])));
  const any = [...to.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return text.replace(new RegExp(`(?<![\\p{L}\\d-])(?:${any})(?![\\p{L}\\d-])`, "gu"), (n) => to.get(n) ?? n);
}

const plain = (s: string) => s.toLowerCase().replace(/[-\s]+/g, " ").trim();
/**
 * What to ask the map service for: what the rider typed, and for a town on the list its other name as well ("graaff reinet", also
 * half typed), because a map service may know only one of them.
 */
export function searchesFor(q: string): string[] {
  const typed = plain(q);
  for (const t of townList().names) {
    const both = [...new Set([t.map, t.name, ...(t.old ? [t.old] : [])])];
    if (ours(t).some((n) => n.includes("(") && plain(n) === typed)) return both;
    for (const n of both) {
      const others = both.filter((x) => x !== n), from = plain(n);
      if (typed.length >= 5 && from.startsWith(typed)) return [q, ...others];
      if (` ${typed} `.includes(` ${from} `)) return [q, ...others.map((x) => ` ${typed} `.replace(` ${from} `, ` ${x} `).trim())];
    }
  }
  return [q];
}

/** Municipality names are not towns: never show them as a place. */
export const isMunicipality = (n: string) => /\b(Local|Metropolitan|District) Municipality\b|\bMunicipality\b/i.test(n);

/** Prefer an English, then Afrikaans name when a service returns the raw map tags. */
export function bestName(p: { name?: string; datasource?: { raw?: Record<string, unknown> }; name_international?: Record<string, string> }): string | undefined {
  const raw = p.datasource?.raw ?? {};
  const pick = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  return pick(p.name_international?.en) ?? pick(raw["name:en"]) ?? pick(p.name_international?.af) ?? pick(raw["name:af"]) ?? p.name;
}

/** Province (where known, never a municipality) and country for a search result (Jesse, Dec 23): "Maseru, Maseru District, Lesotho". */
export function region(base: string, state?: string, country?: string): string[] {
  return [state && state !== base && !isMunicipality(state) ? state : "", country && country !== base ? country : ""].filter(Boolean);
}
