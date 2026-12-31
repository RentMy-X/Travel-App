"use client";

import { useRef, useState } from "react";
import { importList, type ImportCheck, type ImportList } from "@/app/actions";
import { Tick } from "./AddForm";
import { Problem } from "./Fields";
import Icon from "./Icon";
import { RowBody } from "./Screen";
import { Busy } from "./Spinner";
import { useStepHead } from "./Steps";
import { saveFile } from "@/lib/saveFile";
import { useWork } from "@/lib/useWork";

/** What phones and computers call Excel and CSV files; some know a CSV file only as text. */
const ACCEPT = ".xlsx,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/comma-separated-values,text/tab-separated-values,application/csv,application/vnd.ms-excel,text/plain";
const items = (n: number) => `${n} item${n === 1 ? "" : "s"}`;
const Chevron = () => <Icon name="next" size={18} className="text-[#8a8d90] transition group-open:rotate-90" />;

/**
 * Change many items at once (Jesse, Dec 31): the packing list as an Excel file, and back. `children` is the list itself; after an import the
 * screen shows what will change instead, and nothing is saved before the rider says so.
 */
export default function ListFile({ admin, children }: { admin: boolean; children: React.ReactNode }) {
  const [check, setCheck] = useState<ImportCheck | null>(null);
  const [remove, setRemove] = useState<string[]>([]);
  const [error, setError] = useState(""), [done, setDone] = useState("");
  const [saving, save] = useWork(), [reading, read] = useWork();
  const [exporting, work] = useWork();
  const file = useRef<File | null>(null), input = useRef<HTMLInputElement>(null);
  const show = (c: ImportCheck | null) => { setError(c?.error ?? ""); setCheck(c?.error ? null : c); setRemove([]); if (!c?.error) window.scrollTo(0, 0); };
  const busy = saving || reading || exporting;
  useStepHead(check ? { title: check.problems ? "The file needs a fix" : "Check the changes", sub: "Nothing is saved yet", onBack: () => { if (!busy) show(null); } } : {});

  const send = async (more: [string, string][] = []) => {
    const form = new FormData();
    form.set("file", file.current!);
    for (const [k, v] of more) form.append(k, v);
    try { return await importList(form); } catch { return { error: "The file could not be sent. Check your connection and try again." }; }
  };
  const choose = (f: File | undefined) => {
    if (!f) return;
    setDone("");
    read(async () => {
      if (f.size > 900_000) return show({ error: "This file is too big for a packing list. Choose the file you exported and changed." });
      // Read at once: the browser can't send a file any more that was saved again in the meantime.
      try { file.current = new File([await f.arrayBuffer()], f.name); } catch { return show({ error: "The file could not be opened. Close it in Excel and choose it again." }); }
      show(await send());
    });
  };
  const store = () => save(async () => {
    const r = await send([["sig", check!.sig!], ...remove.map((k): [string, string] => ["remove", k])]);
    if (r.error) return setError(r.error);
    if (!r.saved) return show(r);
    const n = (f: (l: ImportList) => number) => check!.lists!.reduce((s, l) => s + f(l), 0);
    const said = [[n((l) => l.changed.length), "changed"], [n((l) => l.added.length), "added"], [remove.length, "taken off"]].filter(([c]) => c).map(([c, w]) => `${c} ${w}`).join(", ");
    show(null); setDone(`Saved: ${said}`);
  });
  const picker = <input ref={input} type="file" accept={ACCEPT} className="hidden" aria-label="The changed list" onChange={(e) => { const f = e.target.files?.[0]; choose(f); e.target.value = ""; }} />;
  const again = <button type="button" className="btn w-full" disabled={busy} onClick={() => input.current?.click()}>{reading ? <Busy>Reading the file…</Busy> : "Choose the file again"}</button>;

  if (check?.problems) return (
    <div className="space-y-4">
      {picker}
      <p className="leading-snug">Correct this in the file, save it, and choose it again.</p>
      <ul>{check.problems.map((p, i) => <li key={i} className="border-t border-line py-2.5 leading-snug"><b className="block text-[15px]">Row {p.row}</b>{p.text}</li>)}</ul>
      {!!check.more && <p className="text-muted">And {check.more} more.</p>}
      {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
      {again}
      <button type="button" className="lnk w-full justify-center" disabled={busy} onClick={() => show(null)}>Cancel, change nothing</button>
    </div>
  );

  if (check) {
    const lists = check.lists ?? [], changes = lists.some((l) => l.changed.length + l.added.length > 0), extra = [["heading", check.newHeadings], ["activity", check.newActivities]] as const;
    return (
      <div className="space-y-3">
        {check.again && <p role="status" className="rounded-2xl bg-sun-light px-4 py-3 leading-snug">Your list changed in the meantime. Look at the changes again before you save.</p>}
        {!lists.length && <p className="leading-snug">The file is the same as your list, so there is nothing to change.</p>}
        {lists.map((l) => <OneList key={l.name} l={l} remove={remove} setRemove={setRemove} />)}
        {extra.map(([what, l]) => l?.length ? <p key={what} className="rounded-2xl bg-sun-light px-4 py-3 text-[15px] leading-snug"><b>New {l.length === 1 ? what : what === "heading" ? "headings" : "activities"}: {l.join(", ")}.</b> Is that a typing mistake? Then cancel and correct it in the file.</p> : null)}
        {!!check.leftOut && <p className="text-[15px] leading-snug text-muted">{items(check.leftOut)} in the file {check.leftOut === 1 ? "is" : "are"} not for your list, and left out.</p>}
        {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
        {lists.length > 0 && <button type="button" className="btn w-full" disabled={busy || (!changes && !remove.length)} onClick={store}>{saving ? <Busy>Saving…</Busy> : "Save these changes"}</button>}
        <button type="button" className="lnk w-full justify-center" disabled={busy} onClick={() => show(null)}>{lists.length ? "Cancel, change nothing" : "Back to your list"}</button>
      </div>
    );
  }

  return (
    <>
      {done && <p role="status" className="flex items-center gap-2 rounded-2xl bg-sun-light px-4 py-3 font-semibold"><Icon name="check" size={20} />{done}</p>}
      {children}
      <details className="group !-mt-0">
        <summary className="row cursor-pointer list-none"><RowBody title="Change many at once" sub="Export, edit in a spreadsheet, import" right={<Chevron />} /></summary>
        <div className="-mx-1 rounded-2xl bg-[#fff3ea] px-4 py-3.5">
          {picker}
          <button type="button" className="btn-ghost w-full bg-paper" disabled={busy} onClick={() => work(async () => { setError(""); try { await saveFile("/settings/packing/file", "spreadsheetml", "Packing list.xlsx"); } catch { setError("The file could not be made. Check your connection and try again."); } })}>
            {exporting ? <Busy>Making the file…</Busy> : <span className="inline-flex items-center gap-2"><Icon name="pdf" size={20} />Export</span>}</button>
          <p className="mt-1 mb-3 text-[15px] leading-snug text-muted">{admin ? "My list and the Default list, clothing included" : "Your whole list, clothing included"}</p>
          <button type="button" className="btn-ghost w-full bg-paper" disabled={busy} onClick={() => input.current?.click()}>
            {reading ? <Busy>Reading the file…</Busy> : <span className="inline-flex items-center gap-2"><Icon name="send" size={20} />Import</span>}</button>
          <p className="mt-1 text-[15px] leading-snug text-muted">You first see what will change</p>
          <Problem>{error}</Problem>
        </div>
      </details>
    </>
  );
}

/** What changes on one list, clearly marked with which one it is (Jesse, Dec 31). */
function OneList({ l, remove, setRemove }: { l: ImportList; remove: string[]; setRemove: (f: (r: string[]) => string[]) => void }) {
  const def = l.name === "default", n = l.missing.length, verb = def ? "remove" : "take off";
  const tick = (keys: string[], on: boolean) => setRemove((r) => [...r.filter((k) => !keys.includes(k)), ...(on ? keys : [])]);
  const stays = def ? "Tick to remove it. Otherwise it stays." : "Tick to take it off your list. Otherwise it stays.";
  const part = (title: string, sub: string, open: boolean, inside: React.ReactNode) => (
    <details className="group border-t border-line" open={open}>
      <summary className="flex min-h-[46px] cursor-pointer list-none items-center gap-3 py-1.5"><RowBody title={title} sub={<span className="line-clamp-1 group-open:hidden">{sub}</span>} right={<Chevron />} /></summary>
      <div className="pb-1.5 pl-3.5">{inside}</div>
    </details>
  );
  return (
    <section aria-label={def ? "Default list" : "My list"} className="rounded-2xl border border-line px-3.5 pt-3">
      <h2 className="mb-2.5 flex items-center gap-2.5"><span className={`rounded-full px-3 py-0.5 text-sm font-bold ${def ? "bg-ink text-white" : "bg-[#ffe4d1] text-[#9a3412]"}`}>{def ? "Default list" : "My list"}</span>{def && <span className="text-[15px] font-normal text-muted">Admin, for new riders only</span>}</h2>
      {l.changed.length > 0 && part(`${l.changed.length} changed`, l.changed.map((c) => c.name).join(", "), l.changed.length < 5, l.changed.map((c, i) => (
        <div key={i} className="border-t border-line py-1.5 leading-snug"><b className="font-semibold">{c.name}</b>{c.lines.map((x) => <p key={x.label} className="text-[15px] text-muted">{x.label}: {x.from} <span className="text-ink">→ <b>{x.to}</b></span></p>)}</div>
      )))}
      {l.added.length > 0 && part(`${l.added.length} new`, l.added.map((a) => a.name).join(", "), false, l.added.map((a, i) => (
        <div key={i} className="border-t border-line py-1.5 leading-snug"><b className="font-semibold">{a.name}</b><p className="text-[15px] text-muted">{a.about}</p></div>
      )))}
      {n === 1 && <div className="border-t border-line"><Tick checked={remove.includes(l.missing[0].key)} onChange={(v) => tick([l.missing[0].key], v)} title={`1 is not in the file: ${l.missing[0].name}`} sub={stays} /></div>}
      {n > 1 && part(`${n} are not in the file`, "They stay, unless you tick them", false, <>
        <p className="text-[15px] leading-snug text-muted">They stay, unless you tick them to {verb}.</p>
        <Tick checked={l.missing.every((m) => remove.includes(m.key))} onChange={(v) => tick(l.missing.map((m) => m.key), v)} title={`All ${n}`} />
        <div className="border-t border-line">{l.missing.map((m) => <Tick key={m.key} checked={remove.includes(m.key)} onChange={(v) => tick([m.key], v)} title={m.name} />)}</div>
      </>)}
    </section>
  );
}
