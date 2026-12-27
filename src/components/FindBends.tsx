"use client";

import { useRouter } from "@/lib/useGo";
import { useEffect, useState } from "react";
import { Busy } from "./Spinner";
import { nudge } from "./Nudge";

/** Plans whose twisty road or gravel has to be looked up (roadAgain in roadsDb.ts): does it once, one after the other, then shows them. */
export default function FindBends({ legIds }: { legIds: number[] }) {
  const router = useRouter(), ids = legIds.join();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!ids) return;
    let on = true;
    setBusy(true);
    (async () => {
      let done = false;
      for (const id of ids.split(",")) {
        if (!on) return;
        done = (await fetch(`/api/legs/${id}/twisty`, { method: "POST" }).then((r) => r.json()).then((j: { done?: boolean }) => !!j.done).catch(() => false)) || done;
      }
      if (on) setBusy(false);
      if (on && done) { router.refresh(); nudge(); }
    })();
    return () => { on = false; };
  }, [ids, router]);
  return busy ? <p role="status" className="muted"><Busy>Checking the road for gravel and twisty parts…</Busy></p> : null;
}
