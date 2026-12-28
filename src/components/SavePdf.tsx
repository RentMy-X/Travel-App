"use client";

import { useState } from "react";
import { saveFile } from "@/lib/saveFile";
import { Problem } from "./Fields";
import Icon from "./Icon";
import { RowBody } from "./Screen";
import Spinner from "./Spinner";

/** The trip summary as a PDF. Making it takes a while, mostly for the maps. */
export default function SavePdf({ tripId }: { tripId: number }) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setState("busy"); setError(null);
    try { await saveFile(`/trips/${tripId}/pdf`, "pdf", "trip.pdf"); setState("done"); } catch { setError("The summary could not be made. Check your connection and try again in a minute."); setState("idle"); }
  };
  return (
    <>
      <button type="button" className="row" disabled={state === "busy"} onClick={save}>
        <RowBody title="Download trip summary" sub={<span role="status">{state === "busy" ? "Generating the PDF…" : state === "done" ? "PDF, saved on your phone" : "PDF"}</span>} right={state === "busy" ? <Spinner className="!size-6 text-sea" /> : <Icon name="pdf" />} />
      </button>
      <Problem>{error}</Problem>
    </>
  );
}
