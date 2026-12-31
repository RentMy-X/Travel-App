import Header from "@/components/Header";
import PlanTrip from "@/components/PlanTrip";
import Wizard from "@/components/Wizard";
import { sql } from "@/lib/db";
import { fixSavedNames } from "@/lib/savedNames";
import { allModesOn, dayLimits, defaultBikeId, options, vehicles } from "@/lib/trips";
import type { Place } from "@/lib/types";
import { rider as loggedIn } from "@/lib/riders";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function NewTrip() {
  // Queries run one after another: parallel queries on one pooled connection can stall Supabase's pooler.
  const { id: rider, welcome } = await loggedIn();
  if (welcome === "beta" || welcome === "bike") redirect("/welcome"); // a first bike is needed to plan with
  await fixSavedNames();
  const kinds = await options("kind");
  const activities = await options("activity");
  const accommodation = await options("accommodation");
  // The default bike comes first: a new trip starts with the first one.
  const def = await defaultBikeId(), all = await vehicles();
  const vs = [...all.filter((v) => String(v.id) === def), ...all.filter((v) => String(v.id) !== def)];
  const allModes = await allModesOn();
  const recentRows = await sql<{ p: Place }[]>`
      select p from (
        select distinct on (p->>'name') p, max_id from (
          select from_place as p, max(id) as max_id from travel.legs where rider_id = ${rider} group by from_place
          union all select to_place, max(id) from travel.legs where rider_id = ${rider} group by to_place
        ) x order by p->>'name', max_id desc
      ) y order by max_id desc limit 6`;
  const [home] = await sql<{ p: Place }[]>`select from_place as p from travel.legs where rider_id = ${rider} and seq = 0 order by id desc limit 1`;
  // The three-step screen is for motorcycle trips. Air, car and mixed trips (a setting) keep the longer steps.
  if (!allModes) {
    const bikes = vs.filter((v) => v.active && v.kind === "motorcycle");
    const limitOf = await dayLimits();
    return (
      <PlanTrip bikes={bikes} recent={recentRows.map((r) => r.p)} home={home?.p ?? null}
        maxHours={limitOf({ vehicle_id: null }).maxHours} dayKm={Object.fromEntries(bikes.map((b) => [String(b.id), limitOf({ vehicle_id: b.id }).km]))} />
    );
  }
  return (
    <>
      <Header back="/" title="New trip" />
      <Wizard
        kinds={kinds}
        activities={activities}
        accommodation={accommodation}
        vehicles={vs.filter((v) => v.active)}
        recent={recentRows.map((r) => r.p)}
        home={home?.p ?? null}
        allModes={allModes}
      />
    </>
  );
}
