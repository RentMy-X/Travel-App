"use client";

import { Busy } from "./Spinner";

import { useState } from "react";
import { useWork } from "@/lib/useWork";
import { makeRestDay } from "@/app/actions";

/** Turn this riding day into a rest day; asks whether later days move back or the destination stay gets a night shorter. */
export default function MakeRest({ legId, here, destination, spareNights, firstDay, onClose }: {
  legId: number; here: string; destination: string; spareNights: number; firstDay: boolean; onClose: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useWork();
  const save = (how: "push" | "keep") =>
    start(async () => {
      setError(null);
      try {
        const r = await makeRestDay(legId, how);
        if (r.error) setError(r.error);
        else onClose();
      } catch {
        setError("That didn't go through. Reload the page and try again.");
      }
    });

  return (
    <div className="space-y-2 rounded-xl bg-sand p-3 text-sm">
      <p className="font-medium">
        {firstDay
          ? `This is the first day, so the trip would start a day later from ${here}.`
          : `You stay an extra night in ${here} (no riding, or local riding only) and ride to ${destination} the next day.`}{" "}
        What happens to the rest of the trip?
      </p>
      <button type="button" className="btn w-full" disabled={pending} onClick={() => save("push")}>{pending ? <Busy>Saving…</Busy> : "Push later days back a day"}</button>
      {!firstDay && (spareNights >= 2 ? (
        <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save("keep")}>Keep the end date (one night less in {destination})</button>
      ) : (
        <p className="muted text-xs">Keeping the end date isn&apos;t possible: there&apos;s no spare night in {destination} to take off.</p>
      ))}
      {error && <p className="text-alert">{error}</p>}
    </div>
  );
}
