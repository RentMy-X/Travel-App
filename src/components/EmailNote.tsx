"use client";

import { useState } from "react";
import { confirmMyEmail } from "@/app/accountActions";
import { EMAIL_NOTE } from "@/lib/emailNote";
import { useWork } from "@/lib/useWork";
import Door, { Sand } from "./Door";
import { EmailField, PasswordField, Problem } from "./Fields";
import { Busy } from "./Spinner";

/** Shown once to a rider who joined before the email address was also for keeping in touch. Another address needs the password: it is the login. */
export default function EmailNote({ email }: { email: string }) {
  const [pending, work] = useWork();
  const [typed, setTyped] = useState(email);
  const [error, setError] = useState<string | null>(null);
  const other = typed.trim().toLowerCase() !== email.toLowerCase();
  const send = (f: FormData) => work(async () => { setError(null); setError((await confirmMyEmail(typed, String(f.get("now") ?? ""))).error ?? null); });
  return (
    <Door title={EMAIL_NOTE.title}>
      <form className="flex flex-1 flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (!pending) send(new FormData(e.currentTarget)); }}>
        <p className="leading-snug">{EMAIL_NOTE.intro}</p>
        <Sand title={EMAIL_NOTE.promiseTitle}>{EMAIL_NOTE.promises.map((p) => <p key={p}>{p}</p>)}</Sand>
        <EmailField label="Is this address right?" value={typed} onChange={(e) => setTyped(e.target.value)} sub={other ? undefined : "If not, change it here."} />
        {other && <PasswordField label="Your password, to change your login" name="now" autoComplete="current-password" />}
        <div className="mt-auto space-y-3">
          <Problem>{error}</Problem>
          <button className="btn w-full" disabled={pending}>{pending ? <Busy>One moment</Busy> : EMAIL_NOTE.button}</button>
        </div>
      </form>
    </Door>
  );
}
