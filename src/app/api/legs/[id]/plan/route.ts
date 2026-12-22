import { NextResponse } from "next/server";
import { planLegFuel } from "@/app/actions";

// A plain request, not a server action: server actions run one at a time, so a slow fuel plan
// would hold up every other button in the app until it finished.
export const maxDuration = 300;

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    return NextResponse.json(await planLegFuel(+id));
  } catch (e) {
    return NextResponse.json({ error: `Could not plan fuel stops: ${(e as Error).message}.` });
  }
}
