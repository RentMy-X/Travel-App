"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "@/lib/useGo";
import { working } from "@/lib/working";
import { nudge } from "@/components/Nudge";

/**
 * Like useTransition, but the busy flag is a plain state that always ends when the work ends.
 * An async transition that wraps a server action can stay pending after the work is saved
 * (seen in Next 15 production builds), which left spinners turning until a reload.
 * After the work, the page is refreshed so it always shows the saved result.
 */
export function useWork(): [boolean, (fn: () => unknown) => void] {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const start = useCallback((fn: () => unknown) => {
    if (running.current) return;
    running.current = true;
    setPending(true);
    working(true);
    Promise.resolve()
      .then(fn)
      .catch((e) => console.error(e))
      .finally(() => {
        running.current = false;
        setPending(false);
        working(false);
        router.refresh();
        nudge();
      });
  }, [router]);
  return [pending, start];
}
