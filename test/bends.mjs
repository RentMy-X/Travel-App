/*
 * Riding time on twisty road in the fast countries (Jesse, Dec 29): bends count at 30 km/h there too, but a day is never quicker than the map
 * service says, and never slowed twice for the same bends. No network, no database:  npm run test:bends
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith("@/") || (spec.startsWith(".") && ctx.parentURL?.includes("/src/"))) {
      const url = spec.startsWith("@/") ? new URL(`../src/${spec.slice(2)}`, import.meta.url) : new URL(spec, ctx.parentURL);
      for (const end of ["", ".ts", ".tsx"]) { const u = url.href + end; if (/\.\w+$/.test(u) && existsSync(fileURLToPath(u))) return { url: u, shortCircuit: true }; }
    }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    return url.endsWith(".json") && url.includes("/src/") ? { format: "module", source: `export default ${readFileSync(fileURLToPath(url), "utf8")}`, shortCircuit: true } : next(url, ctx);
  },
});
const { rideClock } = await import("../src/lib/hours.ts");
const { twistyCut } = await import("../src/lib/limits.ts");

const line = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
const USA = line([40, -100], [41, -98]), THAI = line([18.5, 98.6], [19, 98.2]), CAPE = line([-33, 21], [-32, 22]);
const hours = (l, more, level = "beginner") => rideClock({ line: l, route_km: 180, ...more }, level).total;
/** A road is counted in pieces of about 5 km, so where bends and gravel meet the time is a little off. */
const is = (x, y, what, off = 0.03) => assert(Math.abs(x - y) < off, `${what ?? ""} ${x} is not ${y}`);

is(hours(USA, { ride_min: 100 }), 2, "no bends: at most 90 km/h, as before");
is(hours(USA, { ride_min: 180 }), 3, "no bends: the map service's time, as before");
is(hours(USA, { ride_min: 100, twisty_km: 90 }), 1 + 3, "half of it twisty");
is(hours(USA, { ride_min: 100, twisty_km: 180 }), 6, "all of it twisty");
is(hours(USA, { ride_min: 300, twisty_km: 90 }), 5, "the map service already has the bends: not once more");
is(hours(USA, { ride_min: 100, twisty_km: 90, twisty_at: [[0, 90]] }), 4, "and where they are doesn't matter for the whole");
const c = rideClock({ line: USA, route_km: 180, ride_min: 100, twisty_km: 90, twisty_at: [[0, 90]] }, "beginner");
is(c.at(90), 3, "the twisty half", 0.1); assert(Math.abs(c.reach(0, 3) - 90) < 4, "how far in three hours");
is(hours(CAPE, { ride_min: 100, twisty_km: 60, twisty_at: [[0, 60]], surface: { v: 1, sig: "", told: [], unknown: [], gravel: [[0, 60, 60]] } }), 2 + 120 / 90, "twisty gravel counts once", 0.1);
is(hours(CAPE, { twisty_km: 60, twisty_at: [[0, 60]], surface: { v: 1, sig: "", told: [], unknown: [], gravel: [[60, 120, 60]] } }), 2 + 2 + 60 / 90, "bends, then gravel", 0.1);
is(hours(CAPE, { tar_kmh: 60, twisty_km: 30 }), 3, "our own road, slower than that by itself");
is(hours(THAI, { ride_min: 100, twisty_km: 90 }), 90 / 30 + 90 / 50, "slow countries as before");
// Never shorter than before, for any share of bends and any time of the map service.
for (let t = 0; t <= 180; t += 15) for (const m of [0, 90, 150, 240, 480]) {
  const h = hours(USA, { ride_min: m, twisty_km: t }), base = Math.max(m / 60, 2), least = (180 - t) / 90 + t / Math.min(30, 180 / base);
  is(h, Math.max(base, least), `${t} km twisty, ${m} min`);
}
// The lower km limit and the hours don't add up: for a bike of 450 km a day, the km that are left take no more than 6 hours.
for (let s = 0.05; s <= 1; s += 0.05) {
  const cut = twistyCut({ route_km: 1000, twisty_km: 1000 * s }), km = 450 * (1 - (cut?.off ?? 0));
  assert(km <= 6.25 * (1 / ((1 - s) / 90 + s / 30)) + 1, `${Math.round(s * 100)}% twisty: ${km} km`);
}
console.log("✓ bends in the fast countries");
