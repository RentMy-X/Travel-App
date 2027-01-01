import { notFound } from "next/navigation";
import { Screen, ScreenHead } from "@/components/Screen";
import WhereLive from "@/components/WhereLive";
import { isAdmin } from "@/lib/admin";
import { fmtDay } from "@/lib/dates";
import { listPeople, pageVisits, whereRidersLive } from "@/lib/signups";

/** Riders per continent and country (Jesse, Dec 30). */
export default async function WhereRidersLive() {
  if (!(await isAdmin())) notFound();
  const w = await whereRidersLive(), people = await listPeople(), visits = await pageVisits();
  if (!w || !people) notFound(); // not in the database yet: db/0035_countries.sql
  // One rider to look at: straight to that one. None: only deleted sign-ups, where there is nothing left to choose from.
  const to = (list: typeof people, of: string) => { const x = list.filter((p) => !p.country); return !x.length ? null : x.length === 1 ? `/admin/where/${x[0].who}` : `/admin/where/unknown?of=${of}`; };
  return (
    <>
      <ScreenHead back="/admin" title="Where riders live" sub="From the sign-up form and page" />
      <Screen><WhereLive {...w} visits={visits?.where ?? null} since={visits?.since ? fmtDay(visits.since) : null} fix={{ joined: to(people.filter((p) => p.joined), "joined"), signedUp: to(people.filter((p) => p.signedUp), "signed-up") }} /></Screen>
    </>
  );
}
