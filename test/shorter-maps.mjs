// Loaded into the app by test/shorter.mjs: answers from the map services with the roads of test/shorter-roads.json (from OSRM, © OpenStreetMap contributors), no network.
import { readFileSync } from "node:fs";
const ROADS = JSON.parse(readFileSync(new URL("./shorter-roads.json", import.meta.url), "utf8")), real = globalThis.fetch;
/** By the latitude of the start: the usual road, the clearly shorter one, and what the second map service says. */
const DAYS = [[-33.369, "ceres_tar", "ceres_gravel"], [-29.1183, "bloem_n1", "bloem_short"], [-33.59, "oudts_tar", "oudts_tar", "oudts_pass"], [34.4208, "monterey_101", "monterey_coast"]];
ROADS.monterey_101.km += 20; // the real ones differ by 10 km, too little for the question
const pairs = (r) => Array.from({ length: r.line.length / 2 }, (_, i) => [r.line[2 * i + 1], r.line[2 * i]]);
const TOWNS = [["Koffiefontein", -29.409, 25.005], ["Hanover", -31.067, 24.44], ["Colesberg", -30.72, 25.1], ["Matjiesfontein", -33.231, 20.581], ["Sutherland", -32.393, 20.662], ["Philipstown", -30.436, 24.474]];
globalThis.fetch = async (url, init) => {
  const u = new URL(String(url instanceof Request ? url.url : url));
  if (/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) return real(url, init);
  await new Promise((r) => setTimeout(r, 150));
  if (u.pathname === "/v1/routing") {
    const lat = +u.searchParams.get("waypoints").split(",")[0], day = DAYS.find((d) => Math.abs(d[0] - lat) < 0.01), r = day && ROADS[day[u.searchParams.get("type") === "short" ? 2 : 1]];
    if (r) return Response.json({ features: [{ geometry: { type: "MultiLineString", coordinates: [pairs(r)] }, properties: { distance: r.km * 1000, time: r.min * 60, legs: [] } }] });
  }
  if (u.hostname === "router.project-osrm.org") {
    const lat = +u.pathname.split("/driving/")[1].split(";")[0].split(",")[1], day = DAYS.find((d) => Math.abs(d[0] - lat) < 0.01), r = day?.[3] && ROADS[day[3]];
    if (r) return Response.json({ code: "Ok", routes: [{ distance: r.km * 1000, duration: r.min * 60, geometry: { coordinates: pairs(r) }, legs: [] }] });
  }
  if (u.pathname === "/v2/places") {
    const f = u.searchParams.get("filter"), fuel = u.searchParams.get("categories").includes("fuel"), n = f.split(":")[1].split(",").map(Number);
    const hit = TOWNS.filter(([, lat, lon]) => (f.startsWith("rect") ? (lat <= Math.max(n[1], n[3]) && lat >= Math.min(n[1], n[3]) && lon >= Math.min(n[0], n[2]) && lon <= Math.max(n[0], n[2])) : Math.hypot(lat - n[1], lon - n[0]) * 100 < n[2] / 1000));
    return Response.json({ features: hit.map(([name, lat, lon]) => ({ properties: { name: fuel ? "Fuel" : name, lat, lon, categories: [fuel ? "service.vehicle.fuel" : "populated_place.town"] } })) });
  }
  return new Response("not in this test", { status: 503 });
};
