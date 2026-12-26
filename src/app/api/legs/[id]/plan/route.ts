import { NextResponse } from "next/server";
import { planLegFuel } from "@/app/actions";
import { owns } from "@/lib/own";

// A plain request, not a server action: server actions run one at a time, so a slow fuel plan
// would hold up every other button in the app until it finished.
export const maxDuration = 300;

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("legs", id))) return Response.json({ error: "That day no longer exists. Reload the page." }, { status: 404 });
  try {
    return NextResponse.json(await planLegFuel(+id));
  } catch (e) {
    return NextResponse.json({ error: `Could not plan fuel stops: ${(e as Error).message}.` });
  }
}
