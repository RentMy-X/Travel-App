"use client";

import { useState } from "react";
import { saveFile } from "@/lib/saveFile";
import { Problem } from "./Fields";
import Icon from "./Icon";
import { RowBody } from "./Screen";
import Spinner from "./Spinner";

const KINDS = {
  /** The whole trip. Making it takes a while, mostly for the maps. */
  trip: { path: "pdf", title: "Download trip summary", sub: "PDF", done: "PDF, saved on your phone", file: "trip.pdf", failed: "The summary could not be made. Check your connection and try again in a minute." },
  /** Only the packing list, to print (Jesse, Dec 30). */
  packing: { path: "pack/pdf", title: "Print or save this list", sub: "PDF, with boxes to tick", done: "Saved on your phone. Open it to print.", file: "packing-list.pdf", failed: "The PDF could not be made. Check your connection and try again in a minute." },
};

/** A PDF of a trip that the app makes and saves on the phone. */
export default function SavePdf({ tripId, kind = "trip" }: { tripId: number; kind?: keyof typeof KINDS }) {
  const k = KINDS[kind];
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setState("busy"); setError(null);
    try { await saveFile(`/trips/${tripId}/${k.path}`, "pdf", k.file); setState("done"); } catch { setError(k.failed); setState("idle"); }
  };
  return (
    <>
      <button type="button" className="row" disabled={state === "busy"} onClick={save}>
        <RowBody title={k.title} sub={<span role="status">{state === "busy" ? "Generating the PDF…" : state === "done" ? k.done : k.sub}</span>} right={state === "busy" ? <Spinner className="!size-6 text-sea" /> : <Icon name="pdf" />} />
      </button>
      <Problem>{error}</Problem>
    </>
  );
}
