/* Where riders live (Jesse, Dec 30): the country from what they typed, and the counting. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
registerHooks({
  resolve: (s, c, next) => (s.startsWith("@/data/") ? { url: new URL(`../src/data/${s.slice(7)}`, import.meta.url).href, format: "x-json", shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (c.format === "x-json" ? { format: "module", source: `export default ${readFileSync(new URL(u), "utf8")}`, shortCircuit: true } : next(u, c)),
});
const { countryOf, phoneCountry, whereStats } = await import("../src/lib/country.ts");

const SA = "27821234567", NAM = "264811234567", VN = "84912345678", GB = "447912345678", US = "14155550123";
const bad = [];
for (const [answer, phone, want] of [
  // Riders' own words
  ["Jhb", SA, "ZA"], ["Hartbeespoort", SA, "ZA"], ["KZN", SA, "ZA"], ["Military base, limpopo", SA, "ZA"], ["Eswatini", SA, "SZ"], ["Hanoi, Vietnam", VN, "VN"], ["Hanoi, Vietnam", SA, "VN"], ["Zurich", SA, "CH"], ["Zürich, Switzerland", null, "CH"],
  ["Cape Town", null, "ZA"], ["Windhoek", SA, "NA"], ["Windhoek", NAM, "NA"], ["Swakopmund", null, "NA"], ["Linden", SA, "ZA"], ["Florida, Roodepoort", SA, "ZA"], ["Florida", SA, "ZA"], ["Florida", US, "US"], ["Sandton", SA, "ZA"], ["George", SA, "ZA"],
  ["Hamilton, Bloemfontein", SA, "ZA"], ["Worcester", SA, "ZA"], ["Worcester", GB, "GB"], ["Newcastle", SA, "ZA"], ["nice place near Sandton", SA, "ZA"], ["just us in the bush", SA, "ZA"], ["Pretoria East", SA, "ZA"], ["Hermanus, S.A.", SA, "ZA"], ["sa", null, "ZA"],
  ["Sydney, New South Wales", null, "AU"], ["Cardiff, Wales", null, "GB"], ["Atlanta, Georgia", US, "US"], ["Tbilisi, Georgia", "995555123456", "GE"], ["New Jersey", US, "US"], ["Santa Fe, New Mexico", null, "US"], ["Denver", US, "US"], ["Maputo", SA, "MZ"], ["Harare", null, "ZW"],
  // The number says it when the words don't, and not when they point elsewhere or to two countries
  ["", SA, "ZA"], [null, NAM, "NA"], ["On a farm", SA, "ZA"], ["On a farm", null, null], ["Namibia and South Africa", SA, null], ["", US, null], ["London", SA, null], ["London", GB, "GB"], [null, null, null],
]) { const got = countryOf(answer, phone); if (got !== want) bad.push(`${answer} (${phone}): ${got}, not ${want}`); }
assert.deepEqual(bad, []);
// A number without a country code is only probably South African.
assert.deepEqual([countryOf("Annecy", "27612345678", true), countryOf("Knysna", "27821234567", true), countryOf("Hartbeespoort", "27821234567", true)], [null, "ZA", "ZA"]);
assert.deepEqual([phoneCountry("447912345678"), phoneCountry("26876123456"), phoneCountry("74951234567"), phoneCountry(null)], ["GB", "SZ", null, null]);

const w = whereStats([{ country: "ZA", n: 20 }, { country: "NA", n: 1 }, { country: "VN", n: 1 }, { country: null, n: 1 }]);
assert.deepEqual([w.total, w.groups.map((g) => [g.name, g.n, g.pct, g.countries.map((c) => `${c.name} ${c.n}`).join()]), w.unknown, w.none],
  [23, [["Africa", 21, "91%", "South Africa 20,Namibia 1"], ["Asia", 1, "4%", "Vietnam 1"]], { n: 1, pct: "4%" }, ["Europe", "North America", "South America", "Oceania"]]);
assert.deepEqual([whereStats([]).total, whereStats([{ country: "ZA", n: 999 }, { country: "CH", n: 1 }]).groups[1].pct], [0, "<1%"]);
console.log("Where riders live: all right");
