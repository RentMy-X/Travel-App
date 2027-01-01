"use client";

import { useEffect, useState } from "react";
import { Busy } from "@/components/Spinner";

const KEY = "reloaded", AGAIN = 60_000;

/**
 * A screen that broke. After an update of the app, a page that was open can ask for a part that is gone, such as a map: the page is then
 * loaded again by itself, once (Jesse, Jan 1). Anything else, or the same again right away, is for the rider to try again.
 */
export default function ScreenError({ error }: { error: Error }) {
  const [asks, setAsks] = useState(false);
  useEffect(() => {
    if (error.name === "ChunkLoadError") {
      try {
        if (Date.now() - (Number(sessionStorage.getItem(KEY)) || 0) > AGAIN) { sessionStorage.setItem(KEY, String(Date.now())); location.reload(); return; }
      } catch { /* private mode: can't tell whether this is the first time */ }
    }
    setAsks(true);
  }, [error]);
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-4 px-5 text-center text-[17px]">
      {asks ? <><p className="font-semibold">This screen couldn&apos;t be opened.</p><button type="button" className="btn w-full" onClick={() => location.reload()}>Try again</button></> : <p role="status" className="font-semibold"><Busy>One moment…</Busy></p>}
    </div>
  );
}
