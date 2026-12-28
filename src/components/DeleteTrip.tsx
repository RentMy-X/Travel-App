"use client";

import { useWork } from "@/lib/useWork";
import { removeTripFamily } from "@/app/actions";
import { Busy } from "./Spinner";
import { askConfirm } from "./Confirm";

/** Delete, in the menu of a trip card, or at the end of the trip's own screen (`inside`: goes to My Trips afterwards). Asks first, naming the trip and its dates (two trips can share a name). */
export default function DeleteTrip({ id, name, dates, versions = 1, inside = false }: { id: number; name: string; dates: string; versions?: number; inside?: boolean }) {
  const [busy, start] = useWork();
  return (
    <button type="button" className="lnk !text-alert" disabled={busy}
      onClick={async () => {
        if (!(await askConfirm({ title: name, sub: dates, question: "Delete this trip?", note: versions > 1 ? `${versions === 2 ? "Both" : `All ${versions}`} versions of it are deleted. This can't be undone.` : "This can't be undone.", danger: true }))) return;
        start(() => removeTripFamily(id, inside));
      }}>
      {busy ? <Busy>Deleting…</Busy> : "Delete this trip"}
    </button>
  );
}
