"use client";

import { useState } from "react";
import { freshLink, inviteFromSignup, judgeSignup, removeSignup } from "@/app/accountActions";
import type { State } from "@/lib/signups";
import { useWork } from "@/lib/useWork";
import { askConfirm } from "./Confirm";
import { Problem } from "./Fields";
import { LinkReady } from "./InviteForm";
import { Busy } from "./Spinner";

export default function SignupAdmin({ id, name, state, rider, phone }: { id: number; name: string; state: State; rider: number | null; phone: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const first = name.split(/\s+/)[0];
  const link = (make: () => Promise<{ url: string } | { error: string }>) => work(async () => { setError(null); const r = await make(); if ("error" in r) setError(r.error); else setUrl(r.url); });
  const judge = (to: "waiting" | "declined") => work(async () => { setError((await judgeSignup(id, to)).error ?? null); });
  const again = async () => {
    if (rider && await askConfirm({ title: name, question: `Make a new invitation for ${first}?`, note: "The link you sent before stops working.", yes: "Make the link" })) link(() => freshLink(rider));
  };
  const remove = async () => {
    if (await askConfirm({ title: name, question: `Delete ${first}'s answers for good?`, note: `Also in the Google Form, within an hour.${rider ? " An invitation or login stays: you find it under Riders." : ""} This can't be undone.`, yes: "Delete", danger: true })) work(async () => { const r = await removeSignup(id); if (r?.error) setError(r.error); });
  };
  return (
    <>
      <Problem>{error}</Problem>
      {url && <LinkReady name={first} url={url} kind="invite" phone={phone ?? ""} />}
      {url && !phone && <p className="text-[15px] leading-snug text-muted">The number can&apos;t be used as it was typed, so you choose the chat in WhatsApp yourself.</p>}
      {!url && state !== "joined" && state !== "left" && (
        <section className="space-y-2.5">
          <button type="button" className="btn w-full" disabled={pending} onClick={() => (state === "invited" ? again() : link(() => inviteFromSignup(id)))}>{pending ? <Busy>One moment</Busy> : state === "invited" ? "Make a new invitation" : `Invite ${first}`}</button>
          {state !== "invited" && (
            <div className="flex gap-2.5">
              {state !== "waiting" && <button type="button" className="btn-ghost flex-1 !border-[#b9bcbe]" disabled={pending} onClick={() => judge("waiting")}>Put on hold</button>}
              {state !== "declined" && <button type="button" className="btn-ghost flex-1 !border-[#b9bcbe]" disabled={pending} onClick={() => judge("declined")}>Decline</button>}
            </div>
          )}
          <p className="text-[15px] leading-snug text-muted">{state === "invited" ? "The link you sent works once, for 7 days." : "Invite makes a personal link that you send with WhatsApp. Put on hold and Decline only change this list: the rider gets no message."}</p>
        </section>
      )}
      <button type="button" className="lnk w-full justify-center" disabled={pending} onClick={remove}>Delete {first}&apos;s answers</button>
    </>
  );
}
