import { stationsAround } from "./fuel";
import { reverseTown } from "./geo";
import type { TipInput } from "./tipStore";
import { SCENIC_RADIUS, TIP_TYPES } from "./tips";

const num = (v: unknown, max: number): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max;
const MAX_PHOTO = 3_000_000;

/** What a phone sent about a tip, checked and ready for the table, or what is wrong with it. */
export async function readTip(t: Partial<TipInput>) {
  if (!num(t.lat, 90) || !num(t.lon, 180)) return { error: "This tip has no place." };
  const type = t.type ?? null;
  if (type && !TIP_TYPES.some((x) => x.type === type)) return { error: "Choose what the tip is about." };
  const fuel = type === "fuel" ? t.fuel_status ?? null : null;
  if (type === "fuel" && !["closed", "nofuel", "open", "good"].includes(fuel ?? "")) return { error: "Choose what you found at the fuel stop." };
  const spotted = Number.isFinite(Date.parse(t.spotted_at ?? "")) ? new Date(Math.min(Date.parse(t.spotted_at!), Date.now())) : new Date();
  const photo = typeof t.photo === "string" ? Buffer.from(t.photo.replace(/^data:image\/jpeg;base64,/, ""), "base64") : null;
  if (photo && (photo.length > MAX_PHOTO || photo[0] !== 0xff || photo[1] !== 0xd8)) return { error: "The photo can't be used." };

  let { lat, lon } = t as { lat: number; lon: number };
  let radius = t.radius_m && num(t.radius_m, 5000) ? Math.round(Math.max(50, t.radius_m)) : 300;
  // Details that were filled in without signal: the rider couldn't pick the station, so take the one they stood at.
  if (type === "fuel" && t.source === "gps" && !t.station) {
    try {
      const s = (await stationsAround(lat, lon, 500))[0];
      if (s) { lat = s.lat; lon = s.lon; radius = 150; }
    } catch (e) { console.error("Station lookup for a tip failed", e); }
  }
  let place = t.place?.trim().slice(0, 200) || null;
  if (!place) { try { place = (await reverseTown(lat, lon)) || null; } catch { /* shown without a town */ } }
  if (type && type !== "fuel") radius = type === "scenic" ? SCENIC_RADIUS : 300;
  return {
    lat, lon, radius, place, type, kind: type === "scenic" ? "view" : type, fuel, spotted, photo, accuracy: num(t.accuracy_m, 1e6) ? Math.round(t.accuracy_m) : null,
    source: t.source === "place" ? "place" : "gps", note: (t.note ?? "").trim().slice(0, 2000),
  };
}
