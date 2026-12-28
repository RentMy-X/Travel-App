import ActionButton from "@/components/ActionButton";
import { allowStation } from "@/app/actions";
import { sql } from "@/lib/db";
import { stopName } from "@/lib/tripSteps";
import { me } from "@/lib/riders";
import { units } from "@/lib/myUnits";

export default async function Skipped() {
  const u = await units();
  const skipped = await sql<{ id: number; label: string; skipped_at: string }[]>`select id, label, skipped_at::date::text as skipped_at from travel.skipped_stations where rider_id = ${await me()} order by skipped_at desc`;
  if (!skipped.length) return <p>None. Choose &quot;Don&apos;t use this one&quot; on a fuel stop, and that Refueling Point is never suggested again.</p>;
  return (
    <>
      <p className="muted">These are never suggested on any trip.</p>
      <ul>
        {skipped.map((k) => (
          <li key={k.id} className="flex items-center justify-between gap-4 border-t border-line py-1.5">
            <span className="leading-snug"><span className="font-semibold">{stopName(k.label, u)}</span><span className="muted block">Skipped {k.skipped_at}</span></span>
            <ActionButton action={allowStation.bind(null, k.id)} className="lnk shrink-0">Allow again</ActionButton>
          </li>
        ))}
      </ul>
    </>
  );
}
