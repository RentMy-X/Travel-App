import { NextResponse } from "next/server";
import { repairStopNames } from "@/app/actions";

export const maxDuration = 120;

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try { await repairStopNames(+id); } catch { /* names stay as they are; tried again next visit */ }
  return NextResponse.json({});
}
