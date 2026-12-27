"use client";

import { Busy } from "./Spinner";

import type { Fixed } from "@/lib/fixedDays";
import { useChange } from "./Refused";
import { makeRestDay } from "@/app/actions";

/** Turn this riding day into a rest day; asks whether later days move back or the destination stay gets a night shorter. */
export default function MakeRest({ legId, here, destination, spareNights, spareLater, firstDay, fixed = null, canStart = false, onClose }: {
  legId: number; here: string; destination: string; spareNights: number; spareLater: boolean; firstDay: boolean; fixed?: Fixed | null; canStart?: boolean; onClose: () => void;
}) {
  const { pending, run, note } = useChange(onClose);
  // `sure`: the button itself says that fixed days move.
  const save = (how: "push" | "keep" | "start", sure = false) => run((anyway) => makeRestDay(legId, how, anyway), sure);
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
      {!firstDay && (spareNights >= 2 ? (
        <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save("keep")}>Keep the end date (one night less in {destination})</button>
      ) : (
        <p className="muted">Keeping the end date isn&apos;t possible: {spareLater ? "the next stop has no spare night to take away." : "there are no spare nights later on to take away."}</p>
      ))}
      {note}
    </div>
  );
}
