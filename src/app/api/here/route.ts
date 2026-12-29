import { me } from "@/lib/riders";

export const dynamic = "force-dynamic";

/** Roughly where the rider's internet connection is (Vercel), for opening a map when the phone doesn't say where it is. */
export async function GET(req: Request) {
  await me();
  const lat = Number(req.headers.get("x-vercel-ip-latitude")), lon = Number(req.headers.get("x-vercel-ip-longitude"));
  return Response.json({ at: lat && lon ? [lat, lon] : null });
}
