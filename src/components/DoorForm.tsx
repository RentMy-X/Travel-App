"use client";

import { useState } from "react";
import { join, login, spareKey, type Entered } from "@/app/accountActions";
import { EMAIL_JOIN } from "@/lib/emailNote";
import { enter } from "@/lib/phone";
import { EmailField, Field, NewPassword, PasswordField, Problem } from "./Fields";
import { Busy } from "./Spinner";

type Way = { on: "login" } | { on: "join"; token: string } | { on: "reset"; token: string; email: string | null } | { on: "owner"; first: boolean; known: boolean };

/** The forms that let a rider in: log in, an invitation, a new password, and Jesse's spare key. */
export default function DoorForm({ way, button, children }: { way: Way; button: string; children?: React.ReactNode }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (f: FormData) => {
    const v = (n: string) => String(f.get(n) ?? "");
    setBusy(true); setError(null);
    try {
      const r: Entered = way.on === "login" ? await login(v("email"), v("password"))
        : way.on === "owner" ? await spareKey(v("code"), v("email"), v("password"))
        : await join(way.token, way.on === "join" ? v("email") : null, v("password"));
      if ("rider" in r) { await enter(r.rider, way.on === "join" ? "/welcome" : "/", way.on === "join"); return; }
      setError(r.error);
    } catch {
      setError("The app can't be reached. Check your signal and try again.");
    }
    setBusy(false);
  };
  return (
    <form className={`flex flex-col gap-5 ${way.on === "login" ? "" : "flex-1"}`} onSubmit={(e) => { e.preventDefault(); if (!busy) void send(new FormData(e.currentTarget)); }}>
      {way.on === "owner" && !way.known && <Field label="Passcode" name="code" type="password" autoComplete="off" required />}
      {way.on === "reset" ? way.email && <input type="hidden" name="username" autoComplete="username" value={way.email} readOnly />
        : <EmailField label={way.on === "owner" ? "Your email address" : "Email address"} sub={way.on === "join" ? EMAIL_JOIN : undefined} />}
      {way.on === "login" ? <PasswordField autoComplete="current-password" /> : <NewPassword {...(way.on === "join" ? { sub: undefined } : {})} label={way.on === "join" ? "Password, at least 10 characters" : way.on === "reset" ? "New password" : "Choose a password"} />}
      {children}
      <div className={way.on === "login" ? "space-y-3" : "mt-auto space-y-3"}>
        <Problem>{error}</Problem>
        <button className="btn w-full" disabled={busy}>{busy ? <Busy>One moment</Busy> : button}</button>
      </div>
    </form>
  );
}
