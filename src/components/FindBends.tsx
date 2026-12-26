"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** A plan made before the twisty parts were stored: looks them up once, then shows them in the day's list. */
export default function FindBends({ legId }: { legId: number }) {
  const router = useRouter();
  useEffect(() => {
    let on = true;
    fetch(`/api/legs/${legId}/twisty`, { method: "POST" }).then((r) => r.json()).then((j: { at?: unknown[] }) => { if (on && j.at?.length) router.refresh(); }).catch(() => {});
    return () => { on = false; };
  }, [legId, router]);
  return null;
}
