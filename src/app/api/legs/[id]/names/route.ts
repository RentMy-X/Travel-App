import { NextResponse } from "next/server";
import { repairStopNames } from "@/app/actions";
import { owns } from "@/lib/own";

export const maxDuration = 120;

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("legs", id))) return Response.json({ error: "That day no longer exists. Reload the page." }, { status: 404 });
  try { await repairStopNames(+id); } catch { /* names stay as they are; tried again next visit */ }
  return NextResponse.json({});
}
