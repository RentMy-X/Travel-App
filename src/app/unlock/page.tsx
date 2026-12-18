"use client";

import { useActionState } from "react";
import { unlock } from "../actions";

export default function Unlock() {
  const [error, action, pending] = useActionState(unlock, null);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-6">
      <div className="text-center text-5xl">📍</div>
      <h1 className="h1 text-center">Trips</h1>
      <form action={action} className="space-y-3">
        <label className="label" htmlFor="code">Passcode</label>
        <input id="code" name="code" type="password" inputMode="text" autoComplete="current-password" className="input" autoFocus />
        {error && <p className="text-sm text-alert">{error}</p>}
        <button className="btn w-full" disabled={pending}>Open</button>
        <p className="muted text-center">You only need this once on each device.</p>
      </form>
    </main>
  );
}
