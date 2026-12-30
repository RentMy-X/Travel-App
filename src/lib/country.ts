import list from "@/data/countries.json";
import places from "@/data/places.json";

/**
 * Which country a rider lives in, from what they typed in the sign-up form ("Jhb", "KZN", "Hanoi, Vietnam"). Worked out here, so that
 * no answer goes to another company. Null when it isn't clear: an admin then chooses. Data: scripts/countries/build.mjs.
 */
export type Country = { code: string; name: string; continent: string };
const RAW = list as unknown as [string, string, string, string[]][];
export const COUNTRIES: Country[] = RAW.map(([code, name, continent]) => ({ code, name, continent }));
const BY_CODE = new Map(COUNTRIES.map((c) => [c.code, c]));
export const country = (code: string | null | undefined) => BY_CODE.get(code ?? "") ?? null;
export const CONTINENTS = ["Africa", "Asia", "Europe", "North America", "South America", "Oceania"];

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim();
/** Other names for a country, and regions that say which country it is. */
const ALSO: Record<string, string> = {
  ZA: "suid afrika|republic of south africa|gauteng|limpopo|mpumalanga|kwazulu natal|kwa zulu natal|kwazulu|natal|kzn|eastern cape|western cape|northern cape|southern cape|oos kaap|wes kaap|noord kaap|free state|freestate|vrystaat|north west province|northwest province|noordwes|garden route|east rand|west rand|vaal triangle|transvaal|jhb|joburg|jo burg|jozi|pta|cpt|kaapstad|bloem|gqeberha|mbombela",
  SZ: "swaziland", CI: "cote d ivoire", CD: "drc|congo kinshasa|democratic republic of congo", CZ: "czech republic", MM: "burma", TR: "turkiye", AE: "dubai|abu dhabi|emirates",
  GB: "england|scotland|wales|northern ireland|great britain|britain", NL: "holland|nederland", DE: "deutschland|bavaria", CH: "schweiz|suisse", AT: "osterreich", BE: "belgie", ES: "espana", IT: "italia", MZ: "mocambique",
  US: "united states of america|america|alabama|alaska|arizona|arkansas|california|colorado|connecticut|florida|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|south carolina|south dakota|tennessee|texas|utah|vermont|west virginia|wisconsin|wyoming",
  CA: "ontario|quebec|british columbia|alberta|manitoba|saskatchewan|nova scotia|new brunswick", AU: "new south wales|queensland|south australia|western australia|tasmania",
};
/** Short codes: only in capitals, or as an answer of their own ("us" is also a word). */
const SHORT: Record<string, string> = { SA: "ZA", RSA: "ZA", ZA: "ZA", UK: "GB", USA: "US", US: "US", UAE: "AE", NZ: "NZ" };
const NAMES: [string, string][] = [...COUNTRIES.map((c): [string, string] => [plain(c.name.replace(/\(.*/, "")), c.code]), ...Object.entries(ALSO).flatMap(([c, all]) => all.split("|").map((n): [string, string] => [n, c]))]
  .sort((a, b) => b[0].length - a[0].length);
/** Words in a sentence that are also cities. */
const WORDS = new Set(["nice", "split", "mobile", "reading", "orange", "bath", "most", "same", "male", "man", "best", "central", "san", "the", "bar", "van", "home", "north", "south", "east", "west", "town", "city", "base", "area", "springs"]);

type Towns = Map<string, { big: Set<string>; small: Set<string> }>;
let towns: Towns | null = null;
function load(): Towns {
  const out: Towns = new Map();
  for (const [code, sizes] of Object.entries(places as unknown as Record<string, [string, string]>)) for (const [i, names] of sizes.entries()) for (const n of names.split("|")) {
    let t = out.get(n);
    if (!t) out.set(n, (t = { big: new Set(), small: new Set() }));
    t[i ? "small" : "big"].add(code);
  }
  return out;
}

/** The country of a phone number in the form that waNumber() gives: digits with the country code. Null for +1 and +7, which several countries share. */
export function phoneCountry(digits: string | null): string | null {
  for (let n = 4; digits && n > 0; n--) { const hit = RAW.find((c) => c[3].includes(digits.slice(0, n))); if (hit) return hit[0]; }
  return null;
}

/** The countries that are named, with the longest names first, so that "New South Wales" isn't Wales. */
function named(text: string, phone: string | null): Set<string> {
  let rest = ` ${plain(text)} `;
  const found = new Set<string>();
  for (const [n, code] of NAMES) {
    if (!rest.includes(` ${n} `)) continue;
    if (n === "florida" && phone === "ZA") continue; // a part of Roodepoort
    if (n === "georgia" && phone !== "GE" && rest.trim() !== "georgia") { rest = rest.replaceAll(` ${n} `, " | "); found.add("US"); continue; }
    rest = rest.replaceAll(` ${n} `, " | "); found.add(code);
  }
  for (const m of text.replace(/\b([A-Z])\.\s?(?=[A-Z]\b)/g, "$1").matchAll(/\b[A-Z]{2,3}\b/g)) if (SHORT[m[0]]) found.add(SHORT[m[0]]);
  const own = SHORT[plain(text).replace(/ /g, "").toUpperCase()];
  if (own) found.add(own);
  return found;
}

/**
 * First a country or region that is named, then a town, then the country code of the WhatsApp number. `local`: the number was typed
 * without a country code and only taken for a South African one, so a town known in another country leaves it open.
 */
export function countryOf(answer: string | null | undefined, digits: string | null, local = false): string | null {
  const text = (answer ?? "").slice(0, 300), phone = phoneCountry(digits);
  const said = named(text, phone);
  if (said.size) return said.size === 1 ? [...said][0] : null;
  towns ??= load();
  // "Hamilton, Bloemfontein": the last part says most.
  let elsewhere = false;
  for (const part of text.split(/[,;/\n()]|\s-\s/).map(plain).filter(Boolean).reverse()) {
    const words = part.split(" "), hits = [];
    for (let n = Math.min(4, words.length); n > 0; n--) for (let i = 0; i + n <= words.length; i++) {
      const w = words.slice(i, i + n).join(" "), t = towns.get(w);
      if (t && (n === words.length || !WORDS.has(w))) hits.push({ t, whole: n === words.length });
    }
    if (phone && hits.some(({ t }) => t.big.has(phone) || t.small.has(phone))) return phone;
    const big = hits.find(({ t }) => t.big.size)?.t.big;
    if (big) return big.size === 1 ? [...big][0] : null;
    const only = hits.find((h) => h.whole)?.t.small;
    if (!phone && only?.size === 1) return [...only][0];
    if (only) elsewhere = true;
  }
  return local && elsewhere ? null : phone;
}

export type Group = { name: string; n: number; pct: string; countries: { name: string; n: number }[] };
export type Where = { total: number; groups: Group[]; unknown: { n: number; pct: string } | null; none: string[] };
/** Continents with the most riders first, and their countries under them. */
export function whereStats(all: { country: string | null; n: number }[]): Where {
  const total = all.reduce((x, r) => x + r.n, 0), pct = (n: number) => (n / total < 0.005 ? "<1%" : `${Math.round((n / total) * 100)}%`);
  const by = new Map<string, Map<string, number>>();
  let lost = 0;
  for (const r of all) {
    const c = country(r.country);
    if (!r.n) continue;
    if (!c) { lost += r.n; continue; }
    const m = by.get(c.continent) ?? new Map<string, number>();
    by.set(c.continent, m.set(c.name, (m.get(c.name) ?? 0) + r.n));
  }
  const groups = [...by].map(([name, m]) => {
    const countries = [...m].map(([x, n]) => ({ name: x, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)), n = countries.reduce((x, c) => x + c.n, 0);
    return { name, n, pct: pct(n), countries };
  }).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  return { total, groups, unknown: lost ? { n: lost, pct: pct(lost) } : null, none: CONTINENTS.filter((c) => !by.has(c)) };
}
