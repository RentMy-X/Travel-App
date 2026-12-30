/*
 * Makes src/data/countries.json and src/data/places.json, for src/lib/country.ts. Run it again only to refresh them:
 *   npm i --no-save all-the-cities@3 countries-list@3 && node scripts/countries/build.mjs
 * Places come from GeoNames (geonames.org, CC BY 4.0) through all-the-cities; continents and dialling codes from countries-list (MIT).
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const load = createRequire(import.meta.url), cities = load("all-the-cities"), { countries } = load("countries-list");

const names = new Intl.DisplayNames(["en"], { type: "region" }), CONT = { AF: "Africa", AS: "Asia", EU: "Europe", NA: "North America", SA: "South America", OC: "Oceania" };
// Shared dialling codes: the country most people with that number live in. +1 (USA, Canada and others) and +7 say too little.
const MAIN = { 39: "IT", 44: "GB", 47: "NO", 61: "AU", 64: "NZ", 212: "MA", 262: "RE", 358: "FI", 500: "FK", 590: "GP", 599: "CW" }, NONE = ["1", "7"];
const NAME = { MM: "Myanmar", CG: "Congo (Brazzaville)", CD: "Congo (Kinshasa)", HK: "Hong Kong", MO: "Macao", PS: "Palestine", TR: "Turkey", CI: "Ivory Coast" };
countries.RU.continent = "EU"; // where most Russians live
const list = Object.entries(countries).filter(([c, x]) => CONT[x.continent] && !["AC", "TA", "BV", "HM"].includes(c)).map(([c, x]) => [c, NAME[c] ?? names.of(c), CONT[x.continent], x.phone.map(String).filter((p) => !NONE.includes(p) && (!MAIN[p] || MAIN[p] === c))]);
list.sort((a, b) => a[1].localeCompare(b[1], "en"));
writeFileSync("src/data/countries.json", `[\n${list.map((x) => JSON.stringify(x)).join(",\n")}\n]\n`);

const plain = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim();
const NEAR = new Set(["ZA", "NA", "BW", "LS", "SZ", "ZW", "MZ", "ZM", "MW"]), have = new Set(list.map((x) => x[0])), out = {};
for (const c of cities) {
  if (!have.has(c.country) || !(NEAR.has(c.country) || c.population >= 15000)) continue;
  const n = plain(c.name); if (n.length < 3) continue;
  const at = (out[c.country] ??= {}); at[n] = Math.max(at[n] ?? 0, c.population);
}
const pick = (m, big) => Object.keys(m).filter((n) => m[n] >= 1e5 === big).sort().join("|");
writeFileSync("src/data/places.json", `{\n${Object.keys(out).sort().map((c) => `${JSON.stringify(c)}:${JSON.stringify([pick(out[c], true), pick(out[c], false)])}`).join(",\n")}\n}\n`);
