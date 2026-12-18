import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

// Database check. Also handy as a keep-alive ping.
export async function GET() {
  try {
    const [r] = await sql<{ trips: number }[]>`select count(*)::int as trips from travel.trips`;
    return NextResponse.json({ ok: true, trips: r.trips });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
