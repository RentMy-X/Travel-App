"use client";

import { Busy } from "./Spinner";

import type { Fixed } from "@/lib/fixedDays";
import { useChange } from "./Refused";
import { makeRestDay } from "@/app/actions";
import { days, type LaterStay } from "@/lib/tripSteps";
import { RowBody } from "./Screen";

/** Turn this riding day into a rest day; asks whether later days move back or which later stop gives up a night. */
export default function MakeRest({ legId, here, destination, laterStays, undated, firstDay, fixed = null, canStart = false, onClose }: {
  legId: number; here: string; destination: string; laterStays: LaterStay[]; undated: boolean; firstDay: boolean; fixed?: Fixed | null; canStart?: boolean; onClose: () => void;
}) {
  const { pending, run, note } = useChange(onClose);
  // `sure`: the button itself says that fixed days move.
  const save = (how: "push" | "later" | "start", sure = false, stay: number | null = null) => run((anyway) => makeRestDay(legId, how, anyway, stay), sure);
  const early = !!fixed && canStart; // a place on fixed days comes after this: then the extra day goes before it

  return (
    <div className="space-y-3">
      <p className="leading-snug">
        {firstDay
          ? `This is the first day, so the trip would start a day later from ${here}.`
          : `You stay an extra night in ${here} (no riding, or local riding only) and ride to ${destination} the next day.`}{" "}
        What happens to the rest of the trip?
      </p>
      {fixed && <p className="muted">{fixed.place} is fixed on {fixed.days}.</p>}
      {early && <button type="button" className="btn w-full" disabled={pending} onClick={() => save("start")}>{pending ? <Busy>Saving…</Busy> : "Leave home a day earlier"}</button>}
      <button type="button" className={fixed ? "btn-ghost w-full" : "btn w-full"} disabled={pending} onClick={() => save("push", true)}>{pending && !early ? <Busy>Saving…</Busy> : fixed ? `Move ${fixed.place} to ${fixed.later}` : "Move later days back a day"}</button>
      {/* Without dates there is no day of leaving to move, so on day 1 there is nothing to keep. */}
      {!(firstDay && undated) && (laterStays.length ? (
        <section className="pt-3">
          <h2 className="h2">{undated ? "Or keep the trip as long as it is" : "Or keep the end date"}</h2>
          <p className="mt-1 mb-2 leading-snug text-muted">Choose the stop that gives up a night. The days before it move a day later.</p>
          {laterStays.map((s) => (
            <button key={s.id} type="button" className="row disabled:opacity-60" disabled={pending} onClick={() => save("later", false, s.id)}>
              <RowBody icon="bed" title={`One night less in ${s.name}`} sub={`${s.day}, ${days(s.nights - 1, "night")} left there`} />
            </button>
          ))}
        </section>
      ) : (
        <p className="muted">Keeping the end date isn&apos;t possible: there aren&apos;t any spare nights to take away.</p>
      ))}
      {note}
    </div>
  );
}
