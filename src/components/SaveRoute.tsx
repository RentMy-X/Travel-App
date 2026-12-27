"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import { Problem } from "./Fields";
import { Busy } from "./Spinner";

/** Gets a day's route file and saves it on the phone. `done` once the phone has it. */
function useRouteFile(legId: number, part?: 1 | 2) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const save = useCallback(async () => {
    setState("busy"); setError(null);
    try {
      const r = await fetch(`/api/legs/${legId}/gpx${part ? `?part=${part}` : ""}`);
      if (!r.ok || !r.headers.get("content-type")?.includes("gpx")) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error);
      const name = /filename\*=UTF-8''([^;]+)/.exec(r.headers.get("content-disposition") ?? "")?.[1];
      const url = URL.createObjectURL(await r.blob()), a = document.createElement("a");
      a.href = url; a.download = name ? decodeURIComponent(name) : "route.gpx";
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setState("done");
    } catch (e) {
      // The browser's own words ("Failed to fetch") say nothing to a rider.
      setError(e instanceof Error && !(e instanceof TypeError) && e.message ? e.message : "The route could not be saved. Check your connection and try again.");
      setState("idle");
    }
  }, [legId, part]);
  return { state, error, save };
}

/** The whole day. `auto`: the rider just tapped "Send to Beeline", so it is saved at once; not again when they come back to this screen. */
export function SaveDay({ legId, auto, children }: { legId: number; auto: boolean; children: React.ReactNode }) {
  const { state, error, save } = useRouteFile(legId);
  const begun = useRef(false);
  useEffect(() => {
    if (!auto || begun.current) return;
    begun.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    void save();
  }, [auto, save]);
  return (
    <>
      <div role="status" className="empty:hidden">
        {state === "busy" && <p className="rounded-xl bg-[#f4f4f3] px-3.5 py-3 text-[17px] font-semibold"><Busy>Making the route file…</Busy></p>}
        {state === "done" && <p className="flex items-center gap-2.5 rounded-xl bg-[#dcfce7] px-3.5 py-3 text-[17px] font-semibold text-[#14532d]"><Icon name="check" />The route is saved on your phone</p>}
      </div>
      <Problem>{error}</Problem>
      {children}
      <button type="button" className="lnk" disabled={state === "busy"} onClick={save}>{state === "done" ? "Save the file again" : "Save the file"}</button>
    </>
  );
}

/** One half of the day, as a row. */
export function SavePart({ legId, part, sub }: { legId: number; part: 1 | 2; sub: string }) {
  const { state, error, save } = useRouteFile(legId, part);
  return (
    <>
      <div className="row">
        <Icon name="route" className="text-muted" />
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] leading-snug font-semibold">Part {part}</span>
          <span className="block text-[15px] leading-snug text-muted">{sub}{state === "done" ? ". Saved on your phone" : ""}</span>
        </span>
        <button type="button" className="lnk shrink-0" aria-label={`Save part ${part}`} disabled={state === "busy"} onClick={save}>{state === "busy" ? <Busy>Saving</Busy> : state === "done" ? "Save again" : "Save"}</button>
      </div>
      <Problem>{error}</Problem>
    </>
  );
}
