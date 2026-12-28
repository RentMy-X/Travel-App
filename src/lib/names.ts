/**
 * Familiar place names (Jesse, Dec 22): riders and road signs often still use the older English or Afrikaans names
 * of towns that were renamed. Show "Port Elizabeth (Gqeberha)", and let a search for either name find the town.
 */
const RENAMED: Record<string, string> = {
  Gqeberha: "Port Elizabeth", Kariega: "Uitenhage", Komani: "Queenstown", Makhanda: "Grahamstown", Qonce: "King William's Town",
  Mthatha: "Umtata", Mbombela: "Nelspruit", eMalahleni: "Witbank", Emalahleni: "Witbank", Polokwane: "Pietersburg",
  Mokopane: "Potgietersrus", Modimolle: "Nylstroom", "Bela-Bela": "Warmbaths", Mookgophong: "Naboomspruit", Musina: "Messina",
  Makhado: "Louis Trichardt", Lephalale: "Ellisras", Mahikeng: "Mafikeng", eMkhondo: "Piet Retief", Emkhondo: "Piet Retief",
  KwaDukuza: "Stanger", eMakhazeni: "Belfast", Emakhazeni: "Belfast", eNtokozweni: "Machadodorp", Emgwenya: "Waterval Boven",
  Mashishing: "Lydenburg", Mbizana: "Bizana", Ntabankulu: "Tabankulu", "Dr Beyers Naudé": "Graaff-Reinet",
};
const FAMILIAR_TO_NEW = Object.fromEntries(Object.entries(RENAMED).map(([n, f]) => [f.toLowerCase(), n]));

/**
 * Names the app never shows, with the one it shows instead (Jesse, Dec 28), and nothing in brackets: [on the map, in the app].
 * The names are long and unmistakable, so they are replaced wherever they stand in a text. A list that riders or an admin can add
 * to needs more care: "George" is also a street.
 */
export const OWN_NAMES: [string, string][] = [
  ["Robert Sobukwe Town", "Graaff-Reinet"],
  ["Graaff-Reinet (Dr Beyers Naudé)", "Graaff-Reinet"], // from before Dec 28; the municipality was sometimes given as the town
];
/** Any text with the app's own names in it. */
export const ownNames = (text: string): string => OWN_NAMES.reduce((t, [map, own]) => t.replaceAll(map, own), text);
/** An answer from a map service (JSON), with the app's own names in it. */
export const parseOwn = (json: string): unknown =>
  OWN_NAMES.some(([map]) => json.includes(map)) ? JSON.parse(json, (_, v) => (typeof v === "string" ? ownNames(v) : v)) : JSON.parse(json);

/** The same search under the other name of a town in OWN_NAMES ("graaff reinet", "Robert Sobukwe"; also half typed): map services may know only one. */
export function otherName(q: string): string | null {
  const plain = (s: string) => s.toLowerCase().replace(/[-\s]+/g, " ").trim();
  const typed = plain(q);
  for (const [map, own] of OWN_NAMES) {
    if (map.includes(own)) continue;
    for (const [from, to] of [[plain(own), map], [plain(map), own]]) {
      if (typed.includes(from)) return typed.replace(from, to);
      if (typed.length >= 5 && from.startsWith(typed)) return to;
    }
  }
  return null;
}

/** "Gqeberha" → "Port Elizabeth (Gqeberha)". Works on the first part of a longer label too ("Gqeberha, Eastern Cape"). */
export function familiar(name: string): string {
  if (!name) return name;
  const [head, ...rest] = name.split(",");
  const near = head.match(/^near (.+?)( \(\d+ km\))?$/);
  const from = head.match(/^(\d+ km from )(.+)$/);
  const town = (near ? near[1] : from ? from[2] : head).trim();
  const old = RENAMED[town];
  if (!old || town.includes("(")) return ownNames(name);
  const shown = `${old} (${town})`;
  return ownNames([near ? `near ${shown}${near[2] ?? ""}` : from ? `${from[1]}${shown}` : shown, ...rest].join(","));
}

/** The current official name for a familiar old one ("port elizabeth" → "Gqeberha"), for searching. */
export function newNameFor(q: string): string | null {
  return FAMILIAR_TO_NEW[q.trim().toLowerCase()] ?? null;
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
