"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { FileError, saveFile } from "@/lib/saveFile";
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
      await saveFile(`/api/legs/${legId}/gpx${part ? `?part=${part}` : ""}`, "gpx", "route.gpx");
      setState("done");
    } catch (e) {
      setError(e instanceof FileError ? e.message : "The route could not be saved. Check your connection and try again.");
      setState("idle");
    }
  }, [legId, part]);
  return { state, error, save };
}

/** The whole day. `auto`: the rider just tapped the button for it, so it is saved at once; not again when they come back to this screen. */
export function SaveDay({ legId, auto, children }: { legId: number; auto: boolean; children: React.ReactNode }) {
  const { state, error, save } = useRouteFile(legId);
  const begun = useRef(false);
  useEffect(() => {
    if (!auto || begun.current) return;
    begun.current = true;
    const q = new URLSearchParams(window.location.search); q.delete("save"); // where "back" goes stays
    window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`);
    void save();
  }, [auto, save]);
  return (
    <>
      <div role="status" className="empty:hidden">
        {state === "busy" && <p className="rounded-xl bg-[#f4f4f3] px-3.5 py-3 text-[17px] font-semibold"><Busy>Generating the GPX file…</Busy></p>}
        {state === "done" && <p className="flex items-center gap-2.5 rounded-xl bg-[#dcfce7] px-3.5 py-3 text-[17px] font-semibold text-[#14532d]"><Icon name="check" />The GPX file is saved on your phone</p>}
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

/** The button on the day's screen and on today's ride. It shows at once that the file is on its way (Jesse, Dec 27); the next screen goes on from there. */
export function RouteFileButton({ href, main, className }: { href: string; main: boolean; className?: string }) {
  return <Link href={href} className={className ?? (main ? "btn w-full" : "btn-ghost w-full !border-[#b9bcbe] text-[18px]")}><SendLabel /></Link>;
}
function SendLabel() {
  return useLinkStatus().pending ? <Busy>Generating the GPX file…</Busy> : <><Icon name="send" /><span className="text-balance">Generate GPX file for upload to your navigation app</span></>;
}
