"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { removeTrip } from "@/app/actions";
import { Busy } from "./Spinner";
import { askConfirm } from "./Confirm";

/** Small red Delete link on a trip card. Asks first, naming the trip and its dates (two trips can share a name). */
export default function DeleteTrip({ id, name, dates }: { id: number; name: string; dates: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" className="text-xs text-alert underline" disabled={busy}
      onClick={async () => {
        if (!(await askConfirm({ title: name, sub: dates, question: "Delete this trip?", note: "This can't be undone.", danger: true }))) return;
        setBusy(true);
        try { await removeTrip(id); } finally { setBusy(false); router.refresh(); }
      }}>
      {busy ? <Busy>Deleting…</Busy> : "Delete"}
    </button>
  );
}
