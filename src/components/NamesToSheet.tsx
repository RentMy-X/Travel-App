"use client";

import { useState } from "react";
import Icon from "./Icon";

const HEAD = ["New name", "Old name", "Name on the map", "Latitude", "Longitude", "Last changed"];
const html = (v: string | number) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** A copy of the list for Google Sheets, to look at. It goes by way of the clipboard, so the app needs no access to anybody's Google account. */
export default function NamesToSheet({ rows }: { rows: (string | number)[][] }) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const all = [HEAD, ...rows], text = all.map((r) => r.join("\t")).join("\n");
  const copy = async () => {
    const table = `<table>${all.map((r) => `<tr>${r.map((c) => `<td>${html(c)}</td>`).join("")}</tr>`).join("")}</table>`;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }), "text/html": new Blob([table], { type: "text/html" }) })]);
      setCopied("yes");
    } catch {
      try { await navigator.clipboard.writeText(text); setCopied("yes"); } catch { setCopied("no"); }
    }
  };
  return (
    <section className="space-y-3">
      <h2 className="h2">View in Google Sheets</h2>
      <p className="text-[15px] leading-snug text-muted">Best on a laptop or tablet, because the sheet is wide. It is a copy to look at: change names here in the app.</p>
      <button type="button" className="btn-ghost w-full !border-[#b9bcbe]" onClick={copy}><Icon name={copied === "yes" ? "check" : "copy"} size={20} />{copied === "yes" ? "List copied" : "Copy the list"}</button>
      {copied === "yes" && (
        <>
          <p role="status" className="leading-snug">Open a new sheet, tap the first cell and paste.</p>
          <a href="https://sheets.new" target="_blank" rel="noreferrer" className="btn w-full">Open a new Google Sheet</a>
        </>
      )}
      {copied === "no" && <><p role="alert" className="leading-snug">This browser didn&apos;t let the app copy. Select the list below and copy it yourself.</p><pre className="max-h-60 overflow-auto rounded-xl border border-line p-3 text-[13px] select-all">{text}</pre></>}
    </section>
  );
}
