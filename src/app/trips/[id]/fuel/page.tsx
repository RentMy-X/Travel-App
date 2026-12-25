import { redirect } from "next/navigation";

/** Route planning moved into the trip's first screen and one screen per day; old links still work. */
export default async function Fuel({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/trips/${(await params).id}`);
}
