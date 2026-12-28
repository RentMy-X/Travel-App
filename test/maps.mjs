// Loaded into the app for a test (NODE_OPTIONS=--import): a map service that always answers. Roads are straight lines with a fixed detour, every
// known town has fuel, beds and food, and nothing leaves this computer. MAPS=address: another imitation of Geoapify answers instead.
import { readFileSync } from "node:fs";
const real = globalThis.fetch, KNOWN = JSON.parse(readFileSync(`${process.cwd()}/src/data/known-towns.json`, "utf8"));
const TOWNS = [...KNOWN.map(([name, lat, lon]) => ({ name, lat, lon })), ...JSON.parse(readFileSync(`${process.cwd()}/src/data/scenic-roads.json`, "utf8")).flatMap((r) => r.towns.map(([name, lat, lon]) => ({ name, lat, lon })))];
const km = (a, b) => Math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180));
const DETOUR = 1.2;
const json = (o) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json" } });
function answer(u) {
  const q = u.searchParams;
  if (u.pathname === "/v1/routing") {
    const p = q.get("waypoints").split("|").map((x) => x.split(",").map(Number));
    // Riding straight on is possible only through the towns in between; a longer way round gets longer by itself.
    const legs = p.slice(1).map((b, i) => { const a = p[i], n = Math.max(2, Math.ceil(km(a, b))); return Array.from({ length: n + 1 }, (_, k) => [a[1] + ((b[1] - a[1]) * k) / n, a[0] + ((b[0] - a[0]) * k) / n]); });
    const long = p.slice(1).reduce((s, b, i) => s + km(p[i], b), 0) * DETOUR;
    return json({ features: [{ geometry: { type: "MultiLineString", coordinates: legs }, properties: { distance: long * 1000, time: (long / 80) * 3600, legs: legs.map(() => ({ steps: [] })) } }] });
  }
  if (u.pathname === "/v2/places") {
    const [kind, area] = q.get("filter").split(":"), n = area.split(",").map(Number), limit = Number(q.get("limit"));
    const inside = (t) => (kind === "rect" ? t.lon >= Math.min(n[0], n[2]) && t.lon <= Math.max(n[0], n[2]) && t.lat >= Math.min(n[1], n[3]) && t.lat <= Math.max(n[1], n[3]) : km([t.lat, t.lon], [n[1], n[0]]) * 1000 <= n[2]);
    const cat = q.get("categories").split(",")[0], found = TOWNS.filter(inside), list = cat.startsWith("populated_place") || cat.includes("fuel") ? found : found.flatMap((t) => Array(5).fill(t));
    return json({ features: list.slice(0, limit).map((t) => ({ properties: { ...t, categories: [cat.startsWith("populated_place") ? "populated_place.town" : cat], datasource: { raw: {} } } })) });
  }
  if (u.pathname === "/v1/geocode/reverse") {
    const at = [Number(q.get("lat")), Number(q.get("lon"))], t = TOWNS.reduce((a, b) => (km(at, [b.lat, b.lon]) < km(at, [a.lat, a.lon]) ? b : a));
    return json({ results: [{ town: t.name, lat: t.lat, lon: t.lon }] });
  }
  return json({ features: [], results: [] });
}
globalThis.fetch = (input, init) => {
  const u = new URL(String(input?.url ?? input));
  if (u.hostname === "localhost" || u.hostname === "127.0.0.1") return real(input, init);
  if (u.hostname === "api.geoapify.com") return process.env.MAPS ? real(process.env.MAPS + u.pathname + u.search, init) : Promise.resolve(answer(u));
  return Promise.reject(new Error(`No ${u.hostname} in a test`));
};
