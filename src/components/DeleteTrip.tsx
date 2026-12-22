"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { removeTrip } from "@/app/actions";
import { Busy } from "./Spinner";

/** Small red Delete link on a trip card. Asks first, naming the trip and its dates (two trips can share a name). */
export default function DeleteTrip({ id, name, dates }: { id: number; name: string; dates: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" className="text-xs text-alert underline" disabled={busy}
      onClick={async () => {
        if (!window.confirm(`Delete this trip?\n\n${name}\n${dates}\n\nIts days, routes, packing list and notes are deleted too. This can't be undone.`)) return;
        setBusy(true);
        try { await removeTrip(id); } finally { setBusy(false); router.refresh(); }
      }}>
      {busy ? <Busy>Deleting…</Busy> : "Delete"}
    </button>
  );
}
