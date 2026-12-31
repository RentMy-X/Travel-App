"use client";

import { useState } from "react";
import { betaOut as moveOut, block, freshLink, makeAdmin, remove } from "@/app/accountActions";
import { useWork } from "@/lib/useWork";
import { askConfirm, type ConfirmOptions } from "./Confirm";
import { Problem } from "./Fields";
import { LinkReady } from "./InviteForm";
import { RowBody } from "./Screen";
import { Busy } from "./Spinner";

export default function RiderAdmin({ id, name, joined, blocked, betaOut, isAdmin }: { id: number; name: string; joined: boolean; blocked: boolean; betaOut: boolean; isAdmin: boolean }) {
  const [link, setLink] = useState<{ offer: boolean; url: string; kind: "invite" | "reset" } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const ask = async (o: ConfirmOptions, run: () => Promise<{ error?: string } | void>) => {
    if (await askConfirm({ title: name, ...o })) work(async () => { setError(null); const r = await run(); if (r?.error) setError(r.error); });
  };
  const newLink = () => ask(joined
    ? { question: `Make a new link for ${name}?`, note: `${name} chooses a new password with it. The old password works until then.`, yes: "Make the link" }
    : { question: `Make a new invitation for ${name}?`, note: "The link you sent before stops working.", yes: "Make the link" },
  async () => { const r = await freshLink(id); if ("error" in r) return r; setLink(r); });
  return (
    <>
      <Problem>{error}</Problem>
      {link && <LinkReady name={name} {...link} />}
      <section>
        {!blocked && <button type="button" className="row" disabled={pending} onClick={newLink}><RowBody icon="nav" title={joined ? "New link for a forgotten password" : "New invitation link"} sub={joined ? "Works once, for 24 hours. Trips stay as they are." : "Works once, for 7 days."} /></button>}
        {joined && !isAdmin && (betaOut
          ? <button type="button" className="row" disabled={pending} onClick={() => ask({ question: `Put ${name} back in the beta test?`, note: "Counts as a tester again. What they did for the test before is still there.", yes: "Put back" }, () => moveOut(id, false))}><RowBody icon="flag" title="Put back in the beta test" sub="Counts as a tester again. The login stays as it is." /></button>
          : <button type="button" className="row" disabled={pending} onClick={() => ask({ question: `Remove ${name} from the beta test?`, note: "Can still log in and use the app. The app sends no message, and you can put them back.", yes: "Remove", danger: true }, () => moveOut(id, true))}><RowBody icon="flag" title="Remove from the beta test" sub="Can still log in and use the app. You can put them back." /></button>)}
        {joined && (blocked
          ? <button type="button" className="row" disabled={pending} onClick={() => ask({ question: `Let ${name} in again?`, yes: "Yes" }, () => block(id, false))}><RowBody icon="user" title={`Unblock ${name}`} sub="Can log in again. Everything is still there." /></button>
          : <button type="button" className="row" disabled={pending} onClick={() => ask({ question: `Block ${name}?`, note: "Logged out at once on every phone. Everything is kept, and you can undo it.", yes: "Block", danger: true }, () => block(id, true))}><RowBody icon="user" title={`Block ${name}`} sub="Can no longer log in. Everything is kept, and you can undo it." /></button>)}
        {joined && !blocked && (
          <button type="button" className="row" disabled={pending} onClick={() => ask(isAdmin ? { question: `Is ${name} no longer an admin?`, yes: "No longer an admin" } : { question: `Make ${name} an admin?`, note: "Admins can invite, block and remove riders, check tips and change the Default list.", yes: "Make an admin" }, () => makeAdmin(id, !isAdmin))}>
            <RowBody icon="check" title={isAdmin ? `${name} is an admin` : `Make ${name} an admin`} sub={isAdmin ? "Tap to change this" : "Can invite riders, check tips and change the Default list"} />
          </button>
        )}
      </section>
      <p className="text-[15px] leading-snug text-muted">You see no trips or bikes of a rider here.</p>
      <section className="!mt-10 rounded-2xl border border-line p-4">
        <h2 className="text-[17px] font-bold">{joined ? `Delete ${name}'s account` : "Cancel this invitation"}</h2>
        <p className="mt-1 mb-2.5 text-[15px] leading-snug text-muted">{joined ? "Deletes the login, trips, bikes and lists for good. Approved tips stay, without a name. The app asks you to confirm." : "The link stops working."}</p>
        <button type="button" className="btn-ghost w-full !border-[#b9bcbe]" disabled={pending} onClick={() => ask(joined
          ? { question: `Delete ${name}'s login, trips, bikes and lists for good?`, note: "This can't be undone. To stop the login only, block the rider instead.", yes: "Delete everything", danger: true }
          : { question: "Cancel this invitation?", note: "The link stops working.", yes: "Cancel it", no: "Keep it", danger: true }, () => remove(id))}>{pending ? <Busy>One moment</Busy> : joined ? "Delete everything" : "Cancel this invitation"}</button>
      </section>
    </>
  );
}
