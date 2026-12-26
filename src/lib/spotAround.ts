import { stationsAround } from "./fuel";
import { haversineKm, reverseTown } from "./geo";
import { cityOf } from "./cities";
import { geoapifyKey, gThingsAround, gTownsAround } from "./geoapify";

export type Around = { town: string; things: { name: string; kind: string; m: number }[] };

const SIDES = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
/** Which side of the town the spot is on. */
function side(town: { lat: number; lon: number }, lat: number, lon: number): string {
  const deg = (Math.atan2((lon - town.lon) * Math.cos((lat * Math.PI) / 180), lat - town.lat) * 180) / Math.PI;
  return SIDES[Math.round(((deg + 360) % 360) / 45) % 8];
}

/** What helps a rider remember why they saved a spot (Jesse, Dec 25): how far from which town, and what is within a kilometre. */
export async function spotAround(lat: number, lon: number): Promise<Around> {
  const far = (p: { lat: number; lon: number }) => haversineKm([lat, lon], [p.lat, p.lon]);
  let town = "";
  if (geoapifyKey()) {
    try {
      const t = (await gTownsAround(lat, lon, 60000)).sort((a, b) => far(a) * (a.big ? 0.6 : 1) - far(b) * (b.big ? 0.6 : 1))[0];
      if (t) {
        // In a suburb is in its city; beside one, the distance is from the middle of the city.
        const c = far(t) <= 2 ? t : cityOf(t) ?? t;
        town = far(c) <= 2 ? `In ${c.name}` : `${Math.round(far(c))} km ${side(c, lat, lon)} of ${c.name}`;
      }
    } catch (e) { console.error("Town lookup for a spot failed", e); }
  }
  if (!town) town = await reverseTown(lat, lon);

  let found: { name: string; kind: string; m: number }[] = [];
  try {
    found = geoapifyKey()
      ? (await gThingsAround(lat, lon, 1000)).map((x) => ({ name: x.name, kind: x.kind, m: Math.round(far(x) * 1000) }))
      : (await stationsAround(lat, lon, 1000)).map((s) => ({ name: s.name === "Refueling Point" ? "" : s.name, kind: "Fuel", m: Math.round(s.m) }));
  } catch (e) { console.error("Lookup around a spot failed", e); }
  const things: Around["things"] = [];
  // Without a name only a fuel station says something; the map can hold the same place twice.
  for (const x of found.sort((a, b) => a.m - b.m)) {
    if ((x.name || x.kind === "Fuel") && !things.some((t) => t.kind === x.kind && (t.name === x.name || !x.name))) things.push(x);
  }
  return { town, things: things.slice(0, 4) };
}
