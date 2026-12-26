import { NextResponse } from "next/server";
import { dbAnswers } from "@/lib/riders";

export const dynamic = "force-dynamic";

// Database check, open to everybody, so it says nothing about what is in it. Also handy as a keep-alive ping.
export async function GET() {
  try {
    await dbAnswers();
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("Health check failed", e);
    return NextResponse.json({ ok: false, error: "The database does not answer." }, { status: 500 });
  }
}
