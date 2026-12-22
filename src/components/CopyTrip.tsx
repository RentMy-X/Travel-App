"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { copyTrip } from "@/app/actions";
import { Busy } from "./Spinner";

/** Makes a separate copy of a trip ("Copy of …") and opens it, e.g. to try another bike. */
export default function CopyTrip({ id, name }: { id: number; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex flex-col items-end">
      <button type="button" className="btn-ghost btn-small" disabled={busy}
        onClick={async () => {
          if (!window.confirm(`Make a copy of "${name}"? The copy is separate: changes to one don't touch the other.`)) return;
          setBusy(true); setError(null);
          try {
            const r = await copyTrip(id);
            if (r.id) router.push(`/trips/${r.id}`); else { setError(r.error ?? "Copy failed."); setBusy(false); }
          } catch (e) {
            setError(`Copy failed: ${(e as Error).message}`); setBusy(false);
          }
        }}>
        {busy ? <Busy>Copying…</Busy> : "Copy"}
      </button>
      {error && <span className="text-xs text-alert">{error}</span>}
    </span>
  );
}
