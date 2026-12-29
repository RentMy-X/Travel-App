// Loaded into the app by test/sideroad.mjs: made-up answers from the map services (REAL_ROADS: OSRM's own roads). A road goes straight between the coast's corners, and up to Big Sur and back.
const real = globalThis.fetch;
const COAST = [[34.42, -119.7], [34.95, -120.43], [35.28, -120.66], [35.56, -121.08], [36.0, -121.5], [36.2248, -121.7584], [36.27, -121.81], [36.6, -121.89]], TURN = 5;
const km = (a, b) => Math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 89.8);
const dense = (c) => c.slice(1).flatMap((b, i) => { const a = c[i], n = Math.max(1, Math.ceil(km(a, b) * 5)); return Array.from({ length: n }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }).concat([c[c.length - 1]]);
globalThis.fetch = async (url, init) => {
  const u = String(url instanceof Request ? url.url : url);
  if (u.includes("router.project-osrm.org")) {
    if (process.env.REAL_ROADS) return real(url, init);
    await new Promise((r) => setTimeout(r, 700));
    const inland = u.split("/driving/")[1].split("?")[0].split(";").map((p) => p.split(",").map(Number)).some(([lon, lat]) => Math.abs(lat - 36.15) < 0.01 && Math.abs(lon + 121.56) < 0.01);
    const line = dense(inland ? [...COAST.slice(0, TURN + 1), [36.15, -121.56], ...COAST.slice(TURN)] : COAST), up = inland ? 2 * km(COAST[TURN], [36.15, -121.56]) : 0;
    const all = line.slice(1).reduce((t, p, i) => t + km(line[i], p), 0);
    return Response.json({ code: "Ok", routes: [{ distance: all * 1000, duration: ((all - up) / 72 + up / 8) * 3600, geometry: { coordinates: line.map(([a, b]) => [b, a]) }, legs: [] }] });
  }
  if (/overpass/.test(u)) return Response.json({ elements: [{ type: "node", id: 1, lat: 35.28, lon: -120.66, tags: { amenity: "fuel", brand: "Shell", "addr:city": "San Luis Obispo" } }, { type: "node", id: 2, lat: 36.6, lon: -121.89, tags: { amenity: "fuel", brand: "Shell", "addr:city": "Monterey" } }] });
  if (/^https?:\/\/(localhost|127\.0\.0\.1)/.test(u)) return real(url, init);
  return new Response("not in this test", { status: 503 });
};
