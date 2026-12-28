// Kilometres and miles, °C and °F: what a rider types always comes back as they typed it, and nothing changes for a rider in km.
import assert from "node:assert/strict";
import { METRIC, readUnits, unitsFor, unitsKey } from "../src/lib/units.ts";

const km = unitsFor(METRIC), mi = unitsFor({ dist: "mi", temp: "F" });
for (let n = 0; n <= 2000; n++) {
  assert.equal(mi.n(mi.toKm(n)), n); // miles typed, saved in km, shown again
  assert.equal(mi.typed(mi.n(n), n), n); // a field left alone keeps its km
  assert.equal(km.typed(n, 5), n);
  assert.equal(km.d(n), `${n} km`);
}
for (let f = -40; f <= 130; f++) assert.equal(mi.deg(mi.toC(f)), f);

assert.equal(mi.d(380), "236 miles");
assert.equal(mi.d(2), "1 mile");
assert.equal(mi.d(2000, true), "1,243 miles");
assert.equal(km.d(1234, true), "1,234 km");
assert.equal(mi.temps(14, 27), "57–81°F");
assert.equal(km.temps(14, 27), "14–27°");
assert.equal(km.temps(14, 27, "–", true), "14–27 °C");
assert.equal(mi.gap(451, 450), "less than 1 mile");
assert.equal(km.gap(451, 450), "1 km");
assert.equal(mi.part(0, 1), "Right from the start, to 1 mile");
assert.equal(mi.part(32, 33), "From 20 to 21 miles");
assert.equal(km.part(97, 251), "From 97 to 251 km");

const said = [
  ["22 km from Parys", "14 miles from Parys"],
  ["12 km north of Montagu", "7 miles north of Montagu"],
  ["310 km since last fill-up: beyond the 280 km range. Carry extra fuel.", "193 miles since last fill-up: beyond the 174 miles range. Carry extra fuel."],
  ["about 12,345 km, or 30 riding days of up to 400 km or 6 hours", "about 7,671 miles, or 30 riding days of up to 249 miles or 6 hours"],
  ["from 400 to 300 km", "from 249 to 186 miles"],
  ["about 45 km/h", "about 28 mph"],
  ["Near Laingsburg", "Near Laingsburg"],
];
for (const [a, b] of said) { assert.equal(mi.say(a), b); assert.equal(km.say(a), a); }

assert.deepEqual(readUnits(unitsKey({ dist: "mi", temp: "F" })), { dist: "mi", temp: "F" });
for (const odd of [undefined, null, "", "x y", "km"]) assert.deepEqual(readUnits(odd), METRIC);
console.log("units: all fine");
