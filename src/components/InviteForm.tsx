"use client";

import { useState } from "react";
import { invite, remove } from "@/app/accountActions";
import { mailto } from "@/lib/mailto";
import { OFFER_FULL, OFFER_RULE } from "@/lib/offer";
import { useWork } from "@/lib/useWork";
import { askConfirm } from "./Confirm";
import { Field, Problem } from "./Fields";
import Icon from "./Icon";
import { Busy } from "./Spinner";

/** A link that lets somebody in, to send on: by email when `email` is given, else with WhatsApp. It is shown only now: the app itself keeps no readable copy. */
export function LinkReady({ name, url, kind, offer = true, phone = "", email = null }: { name: string; url: string; kind: "invite" | "reset"; offer?: boolean; phone?: string; email?: string | null }) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const text = kind === "invite"
    ? `Hi ${name}, you're invited to join the beta testing group for my motorcycle trip planning app.\n\n${offer ? OFFER_RULE : OFFER_FULL}\n\nOpen this link within 7 days to create your own account: ${url}\n\nAfter that, you can log in whenever you like and plan as many trips as you want.`
    : `Hi ${name}, open this link within 24 hours to choose a new password for the motorcycle trip planning app: ${url}\n\nAfter that, you can log in as usual. Your trips stay as they are.`;
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied("yes"); } catch { setCopied("no"); } };
  return (
    <>
      <section role="status" className="rounded-2xl bg-sand p-4">
        <h2 className="text-[17px] font-bold">{name}&apos;s link is ready</h2>
        <p className="mt-1 text-[15px] leading-snug">It works once, for {kind === "invite" ? "7 days" : "24 hours"}. Send it only to {name}: whoever opens it first gets the login. You see the link only now. If it gets lost, make a new one.</p>
        {!offer && <p className="mt-1 text-[15px] leading-snug"><b>Group 2.</b> The message says that the 6 free months are full.</p>}
      </section>
      {email
        ? <a href={mailto(email, "Your invitation to test my motorcycle trip planner", text)} className="btn w-full"><Icon name="send" size={20} />Send by email</a>
        : <a href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="btn w-full"><Icon name="nav" size={20} />Send with WhatsApp</a>}
      <button type="button" className="btn-ghost w-full !border-[#b9bcbe] !text-[17px]" onClick={copy}><Icon name={copied === "yes" ? "check" : "copy"} size={20} />{copied === "yes" ? "Copied" : "Copy the link"}</button>
      {copied === "no" && <p className="rounded-xl border border-line p-3 text-[15px] break-all select-all">{url}</p>}
    </>
  );
}

/** `countries`: only when the free months are full for one of the two groups, and it matters where the rider lives. */
export default function InviteForm({ countries }: { countries: [string, string][] | null }) {
  const [name, setName] = useState(""), [country, setCountry] = useState("");
  const [made, setMade] = useState<{ id: number; url: string; name: string; offer: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  if (!made) {
    return (
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault(); setError(null);
        work(async () => { const r = await invite(name, country || null); if ("error" in r) setError(r.error); else setMade({ ...r, name: name.trim() }); });
      }}>
        <Field label="Name" sub="So you know whose link it is" value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        {countries && (
          <label className="block"><span className="mb-1.5 block font-semibold">Where do they live?</span>
            <select className="input !border-[#b9bcbe]" required value={country} onChange={(e) => setCountry(e.target.value)}><option value="">Choose a country</option>{countries.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
          </label>
        )}
        <Problem>{error}</Problem>
        <button className="btn w-full" disabled={pending}>{pending ? <Busy>One moment</Busy> : "Make the link"}</button>
      </form>
    );
  }
  return (
    <>
      <LinkReady name={made.name} url={made.url} kind="invite" offer={made.offer} />
      <p className="text-[15px] leading-snug text-muted">{made.name} chooses an email address and password, adds a bike and can take the tour. {made.name} is not an admin.</p>
      <button type="button" className="lnk w-full justify-center" disabled={pending} onClick={async () => {
        if (await askConfirm({ title: made.name, question: "Cancel this invitation?", note: "The link stops working.", yes: "Cancel it", no: "Keep it", danger: true })) work(() => remove(made.id));
      }}>Cancel this invitation</button>
    </>
  );
}
