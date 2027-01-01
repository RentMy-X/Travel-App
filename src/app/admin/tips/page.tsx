import { notFound } from "next/navigation";
import { RowLink, Screen, ScreenHead } from "@/components/Screen";
import RoadCheck from "@/components/RoadCheck";
import type { TipCounts } from "@/components/TipBy";
import DisputeCheck from "@/components/DisputeCheck";
import TipCheck from "@/components/TipCheck";
import { daysBetween, fmtDay, today } from "@/lib/dates";
import { sql } from "@/lib/db";
import { renameText } from "@/lib/names";
import { admin, listRiders } from "@/lib/riders";
import { answerTotals, disputedTips, reasonText } from "@/lib/tipAnswers";
import { openTalks, unanswered } from "@/lib/tipQuestions";
import { tipDay, tipTitle, type Tip } from "@/lib/tips";
import { KIND } from "@/lib/tipsDb";

/** Finished tips of other riders that wait for a yes or no, with who added them and what became of their other tips (Jesse, Dec 30). /privacy tells riders so. */
export default async function TipsToCheck() {
  const me = await admin();
  if (!me) notFound();
  const tips = await sql<(Pick<Tip, "id" | "lat" | "lon" | "place" | "type" | "fuel_status" | "note" | "has_photo" | "client_id" | "radius_m" | "accuracy_m" | "source"> & { rider_id: string | null; spotted_at: Date; seen: string })[]>`
    select id, client_id, accuracy_m, source, rider_id, lat, lon, place, ${KIND()}, fuel_status, note, spotted_at, updated_at::text as seen, exists (select 1 from travel.tip_photos p where p.tip_id = t.id) as has_photo
    from travel.tips t where status = 'new' and type is not null and rider_id is distinct from ${me.id} order by spotted_at, id`;
  const roads = await sql<{ id: number; rider_id: string | null; surface: "tar" | "gravel"; line: [number, number][]; place: string; km: number; created_at: Date }[]>`
    select id::int as id, rider_id, surface, line, place, km, created_at from travel.road_fixes where status = 'new' and rider_id is distinct from ${me.id} order by created_at, id`;
  const talks = await openTalks(), asked = (t: { id: number }) => unanswered(talks?.get(Number(t.id)));
  const check = (t: (typeof tips)[number]) => (
    <TipCheck key={`${t.id}-${t.seen}`} tip={{ ...t, id: Number(t.id), spotted_at: t.spotted_at.toISOString() }} seen={t.seen} title={tipTitle(t)} {...from(t.rider_id)} talk={talks?.get(Number(t.id)) ?? []} ask={!!talks && !!t.rider_id} asked={asked(t)}
      sub={[t.place && renameText(t.place[0].toUpperCase() + t.place.slice(1).split(",").slice(0, 2).join(","), [t]), when(t.spotted_at)].filter(Boolean).join(", ")} />
  );
  const disputed = await disputedTips(), totals = await answerTotals();
  // Tips and answers about roads together, as on this screen. One that the rider deleted isn't there any more, so it can't count.
  const sums = await sql<(TipCounts & { rider_id: string })[]>`
    select rider_id, count(*)::int as total, (count(*) filter (where status = 'approved'))::int as approved, (count(*) filter (where status = 'rejected'))::int as declined, (count(*) filter (where status = 'new'))::int as waiting
    from (select rider_id, status from travel.tips where type is not null union all select rider_id, status from travel.road_fixes) x where rider_id is not null group by rider_id`;
  const names = new Map((tips.length || roads.length || disputed.length ? await listRiders() : []).map((r) => [r.id, r.name]));
  const from = (id: string | null) => ({ by: names.get(Number(id)) ?? "a rider who left", counts: sums.find((s) => s.rider_id === id) ?? { total: 1, approved: 0, declined: 0, waiting: 1 } });
  const when = (d: Date) => { const day = tipDay({ spotted_at: d.toISOString() }), n = daysBetween(day, today()); return n <= 0 ? "today" : n === 1 ? "yesterday" : n < 7 ? `${n} days ago` : fmtDay(day, { day: "numeric", month: "short", year: "numeric" }); };
  return (
    <>
      <ScreenHead back="/admin" title="Tips to check" sub="From other riders" />
      <Screen>
        {!tips.length && !roads.length && !disputed.length && <p>Nothing to check.</p>}
        {disputed.map((t) => (
          <DisputeCheck key={`d${t.id}-${t.seen}`} id={t.id} seen={t.seen} lat={t.lat} lon={t.lon} title={tipTitle(t)} note={t.note} photo={t.has_photo} {...from(t.rider_id)} totals={totals.get(t.id) ?? { agree: 0, total: t.disputes.length }}
            sub={[t.place && t.place[0].toUpperCase() + t.place.slice(1).split(",").slice(0, 2).join(","), when(new Date(t.spotted_at))].filter(Boolean).join(", ")}
            disputes={t.disputes.map((d) => ({ by: names.get(Number(d.rider_id)) ?? "a rider", when: when(new Date(d.at)), reason: reasonText(d.reason), note: d.note }))} />
        ))}
        {tips.filter((t) => !asked(t)).map(check)}
        {roads.map((r) => <RoadCheck key={`r${r.id}`} id={r.id} {...from(r.rider_id)} line={r.line} title={`${r.km} km of ${r.surface === "tar" ? "tar" : "gravel road"}`} sub={`On the way from ${renameText(r.place, r.line.map(([lat, lon]) => ({ lat, lon })))}, ${when(r.created_at)}`} />)}
        {tips.filter(asked).map(check)}
        {talks && <RowLink href="/admin/tips/questions" icon="tip" title="Questions and answers" sub="What was asked about tips, also earlier ones" />}
        <p className="text-[15px] leading-snug text-muted">Approve: all riders see it, a closed Refueling Point changes their fuel stops, and tar or gravel changes their days. Do not share: it stays with the rider who added it. Your own tips are approved at once.</p>
      </Screen>
    </>
  );
}
