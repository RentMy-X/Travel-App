"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { nudge } from "./Nudge";

/** Plans made before the twisty parts were stored, or while city streets still counted (measureAgain in twisty.ts): measures them once, one after the other, then shows them. */
export default function FindBends({ legIds }: { legIds: number[] }) {
  const router = useRouter(), ids = legIds.join();
  useEffect(() => {
    if (!ids) return;
    let on = true;
    (async () => {
      let done = false;
      for (const id of ids.split(",")) {
        if (!on) return;
        done = (await fetch(`/api/legs/${id}/twisty`, { method: "POST" }).then((r) => r.json()).then((j: { done?: boolean }) => !!j.done).catch(() => false)) || done;
      }
      if (on && done) { router.refresh(); nudge(); }
    })();
    return () => { on = false; };
  }, [ids, router]);
  return null;
}
