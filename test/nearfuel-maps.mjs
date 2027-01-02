// Loaded by test/nearfuel.mjs and into the app: made-up answers from the map services (REAL_ROADS: OSRM's own roads). Roads are straight, 15% longer, except the way up the West Coast, and to Saldanha: closer than Vredenburg in a straight line, further by road.
const real = globalThis.fetch;
export const WEST = [[-33.9249, 18.4241], [-33.8596, 18.5004], [-33.655, 18.4522], [-33.3757, 18.2637], [-33.1775, 18.1739], [-32.9811, 18.0886], [-32.9531, 17.9651], [-32.967, 17.887]];
/** [name, lat, lon] of the fuel. Ysterfontein is on the way, Saldanha and Vredenburg are not. */
export const FUEL = [["Shell", -33.3757, 18.2637], ["TotalEnergies", -33.0039, 17.9443], ["Astron Energy", -32.9273, 17.9816], ["Engen", -32.9076, 17.9957], ["Shell", -32.9069, 17.9981], ["BP", -32.9014, 17.9985], ["Engen", -32.092, 18.306]];
const TOWNS = [["Ysterfontein", -33.37, 18.26, "town"], ["Saldanha", -33.0117, 17.9442, "town"], ["Louwville", -32.917, 17.985, "town"], ["Vredenburg", -32.9067, 17.9902, "town"], ["Jacobsbaai", -32.967, 17.887, "village"]];
const SALDANHA = [FUEL[1][1], FUEL[1][2]];
export const maps = { closed: [], fail: false, ferry: false, asked: 0 };
const km = (a, b) => Math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 93);
const dense = (c) => c.slice(1).flatMap((b, i) => { const a = c[i], n = Math.max(1, Math.ceil(km(a, b) * 2)); return Array.from({ length: n }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }).concat([c[c.length - 1]]);
const hit = (list, lat, lon, m) => list.filter((x) => km([x[1], x[2]], [lat, lon]) * 1000 <= m);
globalThis.fetch = async (url, init) => {
  const u = String(url instanceof Request ? url.url : url);
  if (u.includes("router.project-osrm.org")) {
    maps.asked++;
    if (process.env.REAL_ROADS) return real(url, init);
    const p = u.split("/driving/")[1].split("?")[0].split(";").map((x) => x.split(",").map(Number).reverse());
    const west = p.length === 2 && km(p[0], WEST[0]) < 1 && km(p[1], WEST[7]) < 1, line = dense(west ? WEST : p), long = line.slice(1).reduce((t, x, i) => t + km(line[i], x), 0) * (west ? 1 : p.some((x) => km(x, SALDANHA) < 1) ? 2.15 : 1.15);
    const c = line.map(([a, b]) => [b, a]), short = !west && long < 30;
    return Response.json({ code: "Ok", routes: [{ distance: long * 1000, duration: (long / 72) * 3600, geometry: { coordinates: c }, legs: [{ steps: maps.ferry && short ? [{ mode: "ferry", distance: long * 1000, duration: 600, geometry: { coordinates: c } }] : [] }] }] });
  }
  if (/overpass/.test(u)) {
    if (maps.fail) return new Response("busy", { status: 504 });
    const q = new URLSearchParams(String(init.body)).get("data");
    const boxes = [...q.matchAll(/node\[amenity=fuel\]\(([^)]+)\)/g)].map((m) => m[1].split(",").map(Number)), at = [...q.matchAll(/around:(\d+),([-\d.]+),([-\d.]+)/g)].map((m) => m.slice(1).map(Number));
    return Response.json({ elements: boxes.length
      ? FUEL.filter((f) => !maps.closed.includes(f) && boxes.some(([s, w, n, e]) => f[1] >= s && f[1] <= n && f[2] >= w && f[2] <= e)).map(([brand, lat, lon]) => ({ lat, lon, tags: { amenity: "fuel", brand } }))
      : [...new Set(at.flatMap(([m, lat, lon]) => hit(TOWNS, lat, lon, m)))].map(([name, lat, lon, place]) => ({ lat, lon, tags: { name, place } })) });
  }
  if (/^https?:\/\/(localhost|127\.0\.0\.1)/.test(u)) return real(url, init);
  return new Response("not in this test", { status: 503 });
};
