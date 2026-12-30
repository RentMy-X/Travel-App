import { notFound } from "next/navigation";
import ActiveGraphs from "@/components/ActiveGraphs";
import { Screen, ScreenHead } from "@/components/Screen";
import { activeStats } from "@/lib/active";
import { today } from "@/lib/dates";
import { activeCounts, admin } from "@/lib/riders";

/** How many riders use the app, over time (Jesse, Dec 30). Totals only, no names. */
export default async function ActiveRiders() {
  if (!(await admin())) notFound();
  return (
    <>
      <ScreenHead back="/admin" title="Active riders" sub="Riders who opened the app that day" />
      <Screen><ActiveGraphs {...activeStats(await activeCounts(), today())} /></Screen>
    </>
  );
}
