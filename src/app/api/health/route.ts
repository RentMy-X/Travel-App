import { NextResponse } from "next/server";
import postgres from "postgres";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

// Database check. Also handy as a keep-alive ping.
export async function GET() {
  try {
    const [r] = await sql<{ trips: number }[]>`select count(*)::int as trips from travel.trips`;
    return NextResponse.json({ ok: true, trips: r.trips });
  } catch (e) {
    // Diagnose the pooler host: Supabase projects live on aws-0 or aws-1 pooler clusters.
    const url = process.env.DATABASE_URL ?? "";
    const hosts: Record<string, string> = {};
    for (const n of ["aws-0", "aws-1"]) {
      const alt = url.replace(/aws-\d-/, `${n}-`);
      const c = postgres(alt, { prepare: false, max: 1, connect_timeout: 8 });
      try {
        await c`select 1`;
        hosts[n] = "ok";
      } catch (err) {
        hosts[n] = (err as Error).message;
      } finally {
        await c.end({ timeout: 1 });
      }
    }
    return NextResponse.json({ ok: false, error: (e as Error).message, hosts }, { status: 500 });
  }
}
