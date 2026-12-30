"use client";

import { useState } from "react";
import Icon from "./Icon";

/** A rider's email address, for an admin: tap it to write an email, or copy it. */
export default function RiderEmail({ email }: { email: string }) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const copy = async () => { try { await navigator.clipboard.writeText(email); setCopied("yes"); } catch { setCopied("no"); } };
  return (
    <span className="flex flex-wrap items-center gap-x-2">
      <a href={`mailto:${email}`} className="min-w-0 py-2.5 font-semibold break-all text-sea-dark underline">{email}</a>
      <button type="button" aria-label="Copy the email address" onClick={copy} className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl px-2 font-semibold text-sea-dark active:bg-sand"><Icon name="copy" size={20} />{copied === "yes" ? "Copied" : "Copy"}</button>
      {copied === "no" && <span role="status">Copying didn&apos;t work. Hold your finger on the address instead.</span>}
    </span>
  );
}
