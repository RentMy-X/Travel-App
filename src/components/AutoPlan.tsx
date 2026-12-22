"use client";

import { useEffect, useRef, useState } from "react";
import { planTripMissing } from "@/app/actions";
import { Busy } from "@/components/Spinner";

/** Plans the trip's unplanned days by itself when the Fuel tab opens, so no day waits for a tap. */
export default function AutoPlan({ tripId, count }: { tripId: number; count: number }) {
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (!count || started.current) return;
    started.current = true;
    setBusy(true);
    planTripMissing(tripId).catch(() => {}).finally(() => setBusy(false));
  }, [count, tripId]);
  if (!busy) return null;
  return <p className="muted text-sm"><Busy>Planning {count === 1 ? "1 day" : `${count} days`}…</Busy></p>;
}
