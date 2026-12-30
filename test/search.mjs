/*
 * The place search offers cities, never the middle of a province or state with the same name (Jesse, Dec 28: Siena).
 * The map services' answers are made up here, no network:  npm run test:search
 */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The app's own files as they are: "./names" and "@/data/x.json" the way Next finds them.
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith("@/") || (spec.startsWith(".") && ctx.parentURL?.includes("/src/"))) {
      const url = spec.startsWith("@/") ? new URL(`../src/${spec.slice(2)}`, import.meta.url) : new URL(spec, ctx.parentURL);
      for (const end of ["", ".ts", ".tsx"]) { const u = url.href + end; if (/\.\w+$/.test(u) && existsSync(fileURLToPath(u))) return { url: u, shortCircuit: true }; }
    }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    return url.endsWith(".json") ? { format: "module", source: `export default ${readFileSync(fileURLToPath(url), "utf8")}`, shortCircuit: true } : next(url, ctx);
  },
});

process.env.GEOAPIFY_API_KEY = "test";
let answer, asked;
globalThis.fetch = async (url) => { const u = new URL(url); asked.push(u); return Response.json(answer(u)); };
const { findPlaces } = await import("../src/lib/search.ts");
const HOME = [-26.14, 27.99];

/** `all`: the answer to the usual question, `city`: to the question for cities only. */
async function search(q, { near = [], all = [], city = [] } = {}, home = HOME) {
  asked = [];
  answer = (u) => ({ features: [], results: u.searchParams.get("type") === "city" ? city : u.searchParams.has("filter") ? near : all });
  return { places: await findPlaces(q, home), cityAsked: asked.filter((u) => u.searchParams.get("type") === "city") };
}
const tuscany = { state: "Tuscany", country: "Italy" };
const siena = { name: "Siena", city: "Siena", county: "Siena", ...tuscany, lat: 43.31882, lon: 11.33076, result_type: "city", formatted: "Siena, Tuscany, Italy" };
const province = { name: "Siena", county: "Siena", ...tuscany, lat: 43.17868, lon: 11.4535, result_type: "county", formatted: "Siena, Tuscany, Italy" };
const only = [{ name: "Siena, Tuscany, Italy", lat: siena.lat, lon: siena.lon }];

// Province first, city second: this is how the wrong Siena was picked. The city needs no extra question.
let r = await search("Siena", { all: [province, siena] });
assert.deepEqual(r.places, only); assert.equal(r.cityAsked.length, 0);
r = await search("Siena", { all: [siena, province] });
assert.deepEqual(r.places, only);
// Only the province: the city is asked for, once, near the province.
r = await search("Siena", { all: [province], city: [siena] });
assert.deepEqual(r.places, only); assert.equal(r.cityAsked.length, 1);
assert.equal(r.cityAsked[0].searchParams.get("bias"), "proximity:11.4535,43.17868");
r = await search("Siena", { near: [province], all: [province], city: [siena] }, [43.77, 11.25]);
assert.deepEqual(r.places, only); assert.equal(r.cityAsked.length, 1);
// A Siena elsewhere, or a hotel with the name, doesn't count as the city.
const far = { name: "Siena", state: "Alabama", country: "United States", lat: 33.1, lon: -87.5, result_type: "city" };
const hotel = { name: "Siena", ...tuscany, lat: 43.2, lon: 11.4, result_type: "amenity", category: "accommodation.hotel" };
r = await search("Siena", { all: [province, far, hotel], city: [siena] });
assert(r.places.some((p) => p.lat === siena.lat)); assert(!r.places.some((p) => p.lat === province.lat));
// A city that is a state of its own is still found.
const berlin = { name: "Berlin", state: "Berlin", country: "Germany", lat: 52.517, lon: 13.389, result_type: "state", formatted: "Berlin, Germany" };
r = await search("Berlin", { all: [berlin], city: [berlin] });
assert.deepEqual(r.places, [{ name: "Berlin, Germany", lat: 52.517, lon: 13.389 }]);
// Everything else as before: a suburb, and no extra question.
const linden = { name: "Linden", suburb: "Linden", city: "Johannesburg", state: "Gauteng", country: "South Africa", lat: -26.137, lon: 27.993, result_type: "suburb" };
r = await search("Linden", { near: [linden], all: [linden, { ...far, name: "Linden" }] });
assert.equal(r.places[0].name, "Linden, Johannesburg, Gauteng, South Africa"); assert.equal(r.places.length, 2); assert.equal(asked.length, 2);

// The backup service (Photon), when there is no Geoapify answer.
delete process.env.GEOAPIFY_API_KEY; asked = [];
const f = (type, lat, lon, osm_key, osm_value) => ({ geometry: { coordinates: [lon, lat] }, properties: { name: "Siena", ...tuscany, countrycode: "IT", type, osm_key, osm_value } });
answer = (u) => (u.host.includes("photon") ? { features: u.searchParams.has("osm_tag") && u.searchParams.get("osm_tag") !== "place" ? [] : [f("county", province.lat, province.lon, "place", "city"), f("county", province.lat, province.lon, "boundary", "administrative"), f("city", siena.lat, siena.lon, "place", "city")] } : []);
assert.deepEqual(await findPlaces("Siena", HOME), only);

// Our own places to stay (data/stays.json.gz, real data): guest farms the map service doesn't know (a rider, Dec 30). First without any answer from it.
process.env.GEOAPIFY_API_KEY = "test";
const WANDER = { name: "Wandersheim, Cottage, near Lüneburg, KwaZulu-Natal, South Africa", lat: -27.2774, lon: 30.5789 };
const names = async (q, a = {}, home) => (await search(q, a, home)).places.map((p) => p.name);
for (const q of ["Wandersheim", "wandersheim", "Wandersheim, KZN", "Wandersheim Luneburg", "Wandersheim cottages", "Wanderheim", "Wandershiem"]) assert.deepEqual((await search(q)).places[0], WANDER, q);
// The town after the comma decides between two with the same name.
assert.match((await names("Rose Cottage, Clarens"))[0], /Rose Cottage, .*Clarens, Free State/);
// Before something else that the map service makes of it, and only once when it does know the place.
const other = { name: "Wanderheim", country: "Germany", lat: 50, lon: 8, result_type: "city" };
assert.deepEqual((await names("Wandersheim", { all: [other] })).slice(0, 2), [WANDER.name, "Wanderheim, Germany"]);
const same = { name: "Wandersheim Cottages", country: "South Africa", lat: -27.277, lon: 30.579, result_type: "amenity", category: "accommodation.guest_house" };
assert.deepEqual(await names("Wandersheim", { all: [same] }), ["Wandersheim Cottages, Guest house, South Africa"]);
// A town is a town: not all its guest houses. Neither do words that fit every place to stay find one, nor a name outside Africa.
const clarens = { name: "Clarens", city: "Clarens", state: "Free State", country: "South Africa", lat: -28.515, lon: 28.42, result_type: "city" };
assert.deepEqual(await names("Clarens", { all: [clarens] }), ["Clarens, Free State, South Africa"]);
for (const q of ["guest house", "Hotel", "camp site", "Xqzzvw"]) assert.deepEqual(await names(q), [], q);
assert.deepEqual((await search("Siena", { all: [siena] })).places, only);
// Without the map service our own places are still found; without either, the error is told.
globalThis.fetch = async () => { throw new Error("no network"); };
assert.deepEqual((await findPlaces("Wandersheim", HOME))[0], WANDER);
await assert.rejects(findPlaces("Xqzzvw", HOME));
console.log("The place search is fine");
