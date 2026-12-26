"use client";

import { useState } from "react";
import type { Changed } from "@/app/actions";
import { useWork } from "@/lib/useWork";

/**
 * Saves a change to the days. When it would move a place on fixed days, nothing is saved yet: `note` then shows why, with a
 * button to do it anyway. The app never moves fixed days without asking (Jesse, Dec 26).
 */
export function useChange(done?: () => void) {
  const [pending, start] = useWork();
  const [error, setError] = useState<{ text: string; again?: () => void } | null>(null);
  const run = (change: (anyway: boolean) => Promise<Changed>, anyway = false) => start(async () => {
    setError(null);
    try {
      const r = await change(anyway);
      if (r.error) setError({ text: r.error, again: r.fixed ? () => run(change, true) : undefined });
      else done?.();
    } catch {
      setError({ text: "That didn't go through. Reload the page and try again." });
    }
  });
  const note = error && !pending && (
    <div role="alert" className="space-y-2">
      <p className="font-semibold text-alert">{error.text}</p>
      {error.again && <button type="button" className="btn-ghost w-full" onClick={error.again}>Do it anyway</button>}
    </div>
  );
  return { pending, run, note };
}
