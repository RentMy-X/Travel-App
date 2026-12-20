"use client";

import { useState, useTransition } from "react";
import { rideOnRestDay } from "@/app/actions";

/** "Ride on this rest day" link: moves the next day's ride here and asks what to do with the night that frees up. */
export default function RestDay({ legId, day, next, freed, hasStay }: { legId: number; day: string; next: string; freed: number; hasStay: boolean }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const nights = `${freed} night${freed > 1 ? "s" : ""}`;

  const save = (how: "extra" | "earlier") =>
    start(async () => {
      setError(null);
      try {
        const r = await rideOnRestDay(legId, day, how);
        if (r.error) setError(r.error);
      } catch {
        setError("That didn't go through. Reload the page and try again.");
      }
    });

  if (!open)
    return <button type="button" className="text-sm text-sea underline" onClick={() => setOpen(true)}>No, I want to ride to {next} on this day</button>;
  return (
    <div className="mt-2 space-y-2 rounded-xl bg-sand p-3 text-sm">
      <p className="font-medium">You&apos;ll reach {next} {nights} early. What should happen?</p>
      {hasStay ? (
        <button type="button" className="btn w-full" disabled={pending} onClick={() => save("extra")}>{pending ? "Saving…" : `Stay ${nights} longer in ${next}`}</button>
      ) : (
        <p className="muted text-xs">There&apos;s no stay booked in {next}, so the extra night can&apos;t go there.</p>
      )}
      <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save("earlier")}>
        Move later days {freed > 1 ? `${freed} days` : "a day"} earlier
      </button>
      <button type="button" className="muted w-full text-xs underline" onClick={() => setOpen(false)}>Keep the rest day</button>
      {error && <p className="text-alert">{error}</p>}
    </div>
  );
}
