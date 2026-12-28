"use client";

import { useState } from "react";
import { connectForm } from "@/app/accountActions";
import { useWork } from "@/lib/useWork";
import { askConfirm } from "./Confirm";
import { Problem } from "./Fields";
import Icon from "./Icon";
import { Busy } from "./Spinner";

const STEPS = [
  "Open the form in Google Forms. Tap the three dots at the top right, then Apps Script.",
  "Delete everything in the window that opens, and paste the script.",
  "Tap the save icon. Then choose \"connect\" next to Debug, and tap Run.",
  "Google asks for permission. Choose your account. If Google says it hasn't verified the app, tap Advanced and go on: it is your own script. Then allow it.",
];

/** The script that sends the form's answers to the app. Its key is shown only now, so it is made and copied here by the admin. */
export default function ConnectForm({ again }: { again: boolean }) {
  const [script, setScript] = useState<string | null>(null);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const make = async () => {
    if (again && !(await askConfirm({ title: "Connect the form", question: "Make a new script?", note: "The script that is currently in the form stops working until you replace it.", yes: "Make the script" }))) return;
    work(async () => { setError(null); const r = await connectForm(); if ("error" in r) setError(r.error); else setScript(r.script); });
  };
  const copy = async () => { try { await navigator.clipboard.writeText(script!); setCopied("yes"); } catch { setCopied("no"); } };
  if (!script) return (
    <>
      <p className="leading-snug">A small script in the form sends every sign-up to this app. It can only reach this one form.</p>
      <Problem>{error}</Problem>
      <button type="button" className="btn w-full" disabled={pending} onClick={make}>{pending ? <Busy>One moment</Busy> : "Make the script"}</button>
    </>
  );
  return (
    <>
      <button type="button" className="btn w-full" onClick={copy}><Icon name={copied === "yes" ? "check" : "copy"} size={20} />{copied === "yes" ? "Copied" : "Copy the script"}</button>
      {copied === "no" && <textarea readOnly value={script} rows={8} aria-label="The script" className="input font-mono !text-[13px]" onFocus={(e) => e.target.select()} />}
      <ol className="space-y-3">{STEPS.map((s, i) => <li key={i} className="flex gap-3 leading-snug"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-ink text-[15px] font-bold text-white">{i + 1}</span><span>{s}</span></li>)}</ol>
      <p className="text-[15px] leading-snug text-muted">You see the script only now, because it holds the key to your Sign-ups. Don&apos;t send it to anyone. When it has run, the sign-ups appear under Sign-ups.</p>
    </>
  );
}
