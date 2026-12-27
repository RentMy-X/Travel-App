"use client";

import { useState } from "react";
import { changeMyLogin, deleteMyAccount, leave } from "@/app/accountActions";
import { clearPhone } from "@/lib/phone";
import { notSent, sendTips } from "@/lib/tipStore";
import { useWork } from "@/lib/useWork";
import { askConfirm } from "./Confirm";
import { EmailField, NewPassword, PasswordField, Problem } from "./Fields";
import { RowBody } from "./Screen";
import { Busy } from "./Spinner";

type Open = "email" | "password" | "delete" | null;

/** Everything about your own login: change it, log out, or delete the account. */
export default function AccountRows({ email, children }: { email: string; children: React.ReactNode }) {
  const [open, setOpen] = useState<Open>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, work] = useWork();
  const show = (o: Open) => { setOpen(o); setError(null); setDone(null); };
  const change = <b className="font-semibold text-sea-dark">Change</b>;

  const save = (f: FormData) => work(async () => {
    const v = (n: string) => String(f.get(n) ?? "");
    const r = await changeMyLogin(v("now"), open === "email" ? { email: v("email") } : { password: v("password") });
    if (r.error) { setError(r.error); return; }
    show(null);
    setDone(open === "email" ? "Your email address is changed." : "Your password is changed. Other phones have to log in again.");
  });
  const form = (what: "email" | "password") => open === what && (
    <form className="space-y-4 pb-5" onSubmit={(e) => { e.preventDefault(); save(new FormData(e.currentTarget)); }}>
      {what === "email" ? <EmailField label="New email address" autoFocus /> : <input type="hidden" name="username" autoComplete="username" value={email} readOnly />}
      <PasswordField label={what === "email" ? "Your password" : "Your current password"} name="now" autoComplete="current-password" />
      {what === "password" && <NewPassword label="New password" />}
      <Problem>{error}</Problem>
      <button className="btn w-full" disabled={pending}>{pending ? <Busy>Saving</Busy> : "Save"}</button>
      <button type="button" className="lnk w-full justify-center" onClick={() => show(null)}>Cancel</button>
    </form>
  );

  const out = (everywhere: boolean) => work(async () => {
    setError(null);
    // What still waits on this phone goes first; logging out takes everything off it.
    await sendTips().catch(() => 0);
    const n = notSent();
    if (!(await askConfirm(n
      ? { title: "Not everything is sent", question: `${n === 1 ? "1 tip is" : `${n} tips are`} still on this phone and will be lost. Log out anyway?`, note: "Tips are sent when there is signal.", yes: "Log out", danger: true }
      : { question: everywhere ? "Log out on every phone?" : "Log out on this phone?", note: "Your trips stay in the app. A trip you are still filling in on this phone is cleared.", yes: "Log out" }))) return;
    try { await leave(everywhere); } catch { setError("The app can't be reached, so you are still logged in. Try again when there is signal."); return; }
    await clearPhone();
    location.replace("/login");
  });

  return (
    <>
      {done && <p role="status" className="rounded-xl bg-sand px-3.5 py-2.5 font-semibold">{done}</p>}
      <section>
        <button type="button" className="row" onClick={() => show(open === "email" ? null : "email")}><RowBody title="Email address" sub={email} right={change} /></button>
        {form("email")}
        <button type="button" className="row" onClick={() => show(open === "password" ? null : "password")}><RowBody title="Password" right={change} /></button>
        {form("password")}
        <button type="button" className="row" disabled={pending} onClick={() => out(false)}><RowBody title="Log out" sub="On this phone" /></button>
        <button type="button" className="row" disabled={pending} onClick={() => out(true)}><RowBody title="Log out everywhere" sub="If you lost a phone" /></button>
        {!open && <Problem>{error}</Problem>}
      </section>
      {children}
      {open !== "delete" ? <button type="button" className="lnk" onClick={() => show("delete")}>Delete my account and all my trips</button> : (
        <form className="space-y-4 rounded-2xl border border-line p-4" onSubmit={(e) => {
          e.preventDefault();
          const now = String(new FormData(e.currentTarget).get("now") ?? "");
          work(async () => {
            if (!(await askConfirm({ title: "Delete your account", question: "Delete your login, trips, bikes, lists and tips for good?", note: "This can't be undone. Tips that are shared already stay, without your name.", yes: "Delete everything", danger: true }))) return;
            const r = await deleteMyAccount(now);
            if (r.error) { setError(r.error); return; }
            await clearPhone();
            location.replace("/login");
          });
        }}>
          <h2 className="h2">Delete my account and all my trips</h2>
          <p className="text-[15px] leading-snug text-muted">Your login, trips, bikes, lists and tips are deleted for good. Tips that are shared already stay, without your name.</p>
          <PasswordField label="Your password" name="now" autoComplete="current-password" />
          <Problem>{error}</Problem>
          <button className="btn w-full !bg-alert" disabled={pending}>{pending ? <Busy>One moment</Busy> : "Delete my account"}</button>
          <button type="button" className="lnk w-full justify-center" onClick={() => show(null)}>Cancel</button>
        </form>
      )}
    </>
  );
}
