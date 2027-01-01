"use client";

import { useEffect, useRef, useState } from "react";
import type { LocalTip, TipInput } from "@/lib/tipStore";
import { FUEL_LABEL, NO_FUEL_DAYS, TIP_TYPES, tipDay, tipTime, type FuelStatus } from "@/lib/tips";
import { fmtDay } from "@/lib/dates";
import { mapsLink } from "@/lib/geo";
import { OTHER_APPS } from "@/lib/nav";
import { shrinkPhoto } from "@/lib/photo";
import { askConfirm } from "./Confirm";
import Icon from "./Icon";
import Option from "./Option";
import PickArea from "./PickArea";
import PlacePicker, { useTodos } from "./PlacePicker";
import { ScreenHead } from "./Screen";
import { Busy } from "./Spinner";
import type { TipDraft } from "./TipHost";
import { useUnits } from "./UnitsProvider";

type Station = { lat: number; lon: number; name: string; m: number };
const FUEL: { s: FuelStatus; sub: string }[] = [
  { s: "good", sub: "The app prefers it from now on" },
  { s: "nofuel", sub: `Left out of your trips for ${NO_FUEL_DAYS} days` },
  { s: "closed", sub: "Left out of your trips until you say it's open again" },
  { s: "open", sub: "The app may use it again" },
];

/**
 * A tip's details, over the whole screen. It is part of every page rather than a page of its own, so it also opens
 * without signal.
 */
export default function TipForm({ start, waiting, close, save, admin = false }: {
  start: TipDraft; waiting?: LocalTip; close: () => void;
  /** An admin edits a tip that waits for the check: nothing to delete or open again. */
  admin?: boolean;
  /** Gives back what went wrong, if the form has to stay open. */
  save: (t: TipInput, done: string) => Promise<string | void>;
}) {
  const u = useUnits();
  const [t, setT] = useState<TipDraft>(start);
  const [, onTodo] = useTodos();
  const [picking, setPicking] = useState(start.lat == null);
  const [photo, setPhoto] = useState<string | null | undefined>(waiting?.photo);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<false | "save" | "open" | "delete">(false);
  const file = useRef<HTMLInputElement>(null);
  const set = (p: Partial<TipDraft>) => { setT((o) => ({ ...o, ...p })); setError(null); };

  // Where the stations are looked up: the spot itself, not the station chosen from the list.
  const [spot, setSpot] = useState(start.lat != null ? { lat: start.lat, lon: start.lon! } : null);
  const [stations, setStations] = useState<Station[] | null>(null);
  const [lookup, setLookup] = useState<"idle" | "busy" | "failed">("idle");
  const fixed = !!start.station; // about a station the app already knows

  useEffect(() => {
    if (!spot || t.place) return;
    let live = true;
    fetch(`/api/tips/near?lat=${spot.lat}&lon=${spot.lon}`, { signal: AbortSignal.timeout(30_000) }).then((r) => r.json())
      .then((j: { place?: string }) => { if (live && j.place) setT((o) => ({ ...o, place: o.place || j.place! })); }).catch(() => {});
    return () => { live = false; };
  }, [spot, t.place]);

  const wantStations = t.type === "fuel" && !fixed && !!spot;
  useEffect(() => {
    if (!wantStations || !spot) return;
    let live = true;
    setLookup("busy"); setStations(null);
    fetch(`/api/tips/near?fuel=1&lat=${spot.lat}&lon=${spot.lon}&m=${start.source === "gps" ? 3000 : 6000}`, { signal: AbortSignal.timeout(60_000) })
      .then(async (r) => { if (!r.ok) throw new Error(); return (await r.json()) as { stations: Station[] }; })
      .then(({ stations: list }) => {
        if (!live) return;
        setStations(list); setLookup("idle");
        // Right at a station: that is the one.
        const first = list[0];
        if (first && first.m <= 300) setT((o) => (o.station ? o : { ...o, lat: first.lat, lon: first.lon, radius_m: 150, station: true }));
      })
      .catch(() => { if (live) setLookup("failed"); });
    return () => { live = false; };
  }, [wantStations, spot, start.source]);

  // One thing per screen, so that nothing sits below the edge (Jesse, Dec 29). "Which Refueling Point?" only when there is something to choose from.
  type Step = "about" | "found" | "which" | "note";
  const steps: Step[] = ["about", ...(t.type === "fuel" ? ["found" as const] : []), ...(wantStations && (lookup === "busy" || stations?.length) ? ["which" as const] : []), "note"];
  const [at, setAt] = useState<Step>("about");
  const step = steps.includes(at) ? at : "note"; // the list of stations came back empty while it was open
  const box = useRef<HTMLDivElement>(null);
  const go = (s: Step) => { setError(null); setAt(s); box.current?.scrollTo(0, 0); };

  const title = admin ? "Edit tip" : start.isNew || !start.type ? "Add a tip" : "Tip";
  const editing = !!start.type && !start.isNew && !admin;
  const changed = JSON.stringify([t.type, t.fuel_status, t.note, t.lat, t.lon]) !== JSON.stringify([start.type, start.fuel_status, start.note, start.lat, start.lon]) || photo !== waiting?.photo;
  const leave = async () => { if (!changed || (await askConfirm({ question: "Leave without saving?", note: "What you filled in here is lost.", yes: "Leave", no: "Stay" }))) close(); };

  const input = (more: Partial<TipInput> = {}): TipInput => ({
    client_id: t.client_id, lat: t.lat!, lon: t.lon!, accuracy_m: t.accuracy_m, source: t.source, place: t.place, type: t.type, fuel_status: t.type === "fuel" ? t.fuel_status : null,
    note: t.note.trim(), spotted_at: t.spotted_at, radius_m: t.type === "fuel" ? t.radius_m : 300, station: t.station, photo, ...more,
  });
  /** What a screen still needs before the next one. */
  const missing: Record<Step, string | false | null | undefined> = {
    about: !t.type && "Choose what the tip is about.",
    found: t.type === "fuel" && !t.fuel_status && "Choose what you found there.",
    which: t.type === "fuel" && !fixed && !t.station && !!stations?.length && !t.noStation && "Choose which Refueling Point you mean.",
    note: null,
  };
  const next = () => { if (missing[step]) setError(missing[step]); else go(steps[steps.indexOf(step) + 1]); };
  const submit = async () => {
    const open = steps.find((s) => missing[s]); // the list of stations can come in after its screen was passed
    if (open) { go(open); return setError(missing[open] || null); }
    if (t.type === "other" && !t.note.trim() && !photo && !start.has_photo) return setError("Write what other riders should know.");
    setSaving("save");
    const out = t.type === "fuel" && (t.fuel_status === "closed" || t.fuel_status === "nofuel");
    const failed = await save(input(), out ? "Tip saved. Your trips won't stop there for fuel." : "Tip saved. You see it on days that pass this spot.");
    if (failed) { setError(failed); setSaving(false); }
  };
  const reopen = async () => {
    setSaving("open");
    const { newId } = await import("@/lib/tipStore");
    await save(input({ client_id: newId(), type: "fuel", fuel_status: "open", note: "", photo: undefined, source: "place", spotted_at: new Date().toISOString() }), "Saved as open again. Your trips may use it for fuel.");
  };
  const remove = async () => {
    if (!(await askConfirm({ question: "Delete this tip?", note: "This can't be undone.", danger: true }))) return;
    setSaving("delete");
    await save(input({ deleted: true, photo: null }), "Tip deleted.");
  };

  const src = photo ?? (photo === undefined && start.has_photo ? `/api/tips/${start.id}/photo` : null);
  const when = [fmtDay(tipDay(t)).replace(",", ""), start.source === "gps" ? tipTime(t) : ""].filter(Boolean).join(", ");
  const where = t.place ? u.say(t.place[0].toUpperCase() + t.place.slice(1)) : t.source === "gps" ? "Where you tapped" : "The spot you chose";
  return (
    <div ref={box} role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[1600] overflow-y-auto overscroll-contain bg-paper">
      <ScreenHead title={title} sub={when} onBack={picking ? (t.lat != null ? () => setPicking(false) : leave) : step === "about" ? leave : () => go(steps[steps.indexOf(step) - 1])}
        right={!start.isNew && !admin && !picking && <button type="button" aria-label="Delete this tip" className="min-h-12 shrink-0 px-3 font-semibold text-alert" disabled={!!saving} onClick={remove}>{saving === "delete" ? <Busy>Deleting</Busy> : "Delete"}</button>} />
      <main className="mx-auto max-w-xl space-y-4 px-5 pt-1.5 pb-6">
        {picking ? (
          <section className="space-y-2">
            <h2 className="h2">Where is it?</h2>
            <PickArea places={[t.lat != null ? { lat: t.lat, lon: t.lon! } : null]}><PlacePicker label="A town, a place name or a spot on the map" value={null} onTodo={(x) => onTodo("place", x)} onChange={(p) => {
              if (!p) return;
              set({ lat: p.lat, lon: p.lon, place: p.name, source: "place", accuracy_m: null, station: false, noStation: false, radius_m: 300 });
              setSpot({ lat: p.lat, lon: p.lon }); setPicking(false);
            }} /></PickArea>
            {t.lat != null && <button type="button" className="lnk" onClick={() => setPicking(false)}>Keep the place it had</button>}
          </section>
        ) : step === "about" ? (
          <>
          <section className="flex items-center gap-3 rounded-[14px] bg-[#f4f4f3] px-3.5 py-2.5">
            <Icon name="tip" />
            {OTHER_APPS ? <a href={mapsLink({ lat: t.lat!, lon: t.lon! })} target="_blank" rel="noreferrer" className="min-w-0 flex-1 leading-snug font-semibold break-words">{where}</a> : <span className="min-w-0 flex-1 leading-snug font-semibold break-words">{where}</span>}
            {!fixed && <button type="button" className="lnk shrink-0" onClick={() => setPicking(true)}>Change</button>}
          </section>
        {editing && !!start.fuel_status && ["closed", "nofuel"].includes(start.fuel_status) && (
          <button type="button" className="btn-ghost w-full" disabled={!!saving} onClick={reopen}>{saving === "open" ? <Busy>Saving</Busy> : start.fuel_status === "closed" ? "It is open again" : "There is fuel again"}</button>
        )}
        <section>
          <h2 className="h2 mb-2">What is it about?</h2>
          <div className="grid grid-cols-2 gap-2">
            {TIP_TYPES.map((x) => (
              <button key={x.type} type="button" aria-pressed={t.type === x.type} onClick={() => set({ type: x.type })}
                className={`flex min-h-14 items-center gap-2.5 rounded-[14px] border-2 px-3 text-left leading-tight font-semibold ${t.type === x.type ? "border-sea bg-sand" : "border-line"}`}>
                <Icon name={x.icon} />{x.label}
              </button>
            ))}
          </div>
        </section>
          </>
        ) : step === "found" ? (
          <section className="space-y-2.5">
            <h2 className="h2">What did you find?</h2>
            {FUEL.map((f) => <Option key={f.s} on={t.fuel_status === f.s} pick={() => set({ fuel_status: f.s })} title={FUEL_LABEL[f.s]} sub={f.sub} />)}
          </section>
        ) : step === "which" ? (
          <section>
            <h2 className="h2 mb-2">Which Refueling Point?</h2>
            {lookup === "busy" && <p className="py-2"><Busy>Looking for the ones nearby</Busy></p>}
            {!!stations?.length && (
              <div role="radiogroup" aria-label="Which Refueling Point?">
                {stations.map((s) => {
                  const on = !!t.station && t.lat === s.lat && t.lon === s.lon;
                  return <StationRow key={`${s.lat},${s.lon}`} on={on} title={s.name} sub={u.near(s.m)} pick={() => set({ lat: s.lat, lon: s.lon, radius_m: 150, station: true, noStation: false })} />;
                })}
                <StationRow on={!!t.noStation} title="Not in this list" sub="The tip goes with the spot itself" pick={() => set({ lat: spot!.lat, lon: spot!.lon, radius_m: 150, station: true, noStation: true })} />
              </div>
            )}
          </section>
        ) : (
          <>
          {wantStations && <div className="empty:hidden">
            {lookup === "failed" && <p className="leading-snug text-muted">The ones nearby couldn&apos;t be looked up. You can save the tip anyway: it goes with the closest one to {t.source === "gps" ? "where you tapped" : "the spot you chose"}.</p>}
            {stations?.length === 0 && <p className="leading-snug text-muted">The map doesn&apos;t know one here. The tip goes with the spot itself.</p>}
          </div>}
        <section>
          <label className="h2 mb-2 block" htmlFor="tip-note">What should riders know?</label>
          <textarea id="tip-note" className="input min-h-28" maxLength={2000} value={t.note} onChange={(e) => set({ note: e.target.value })} placeholder={t.type === "food" ? "Great coffee, opens at 7" : t.type === "road" ? `Potholes for the next ${u.d(20)}` : t.type === "scenic" ? `Follows the river for about ${u.d(15)}` : "A few words are enough"} />
          {src && (
            <div className="mt-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="Your photo" className="max-h-56 w-full rounded-[14px] bg-line object-cover" />
              <button type="button" className="lnk" onClick={() => setPhoto(null)}>Remove the photo</button>
            </div>
          )}
          {!src && (
            <button type="button" className="lnk gap-2" disabled={photoBusy} onClick={() => file.current?.click()}>{photoBusy ? <Busy>Getting the photo ready</Busy> : <><Icon name="camera" />Add a photo</>}</button>
          )}
          <input ref={file} type="file" accept="image/*" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = "";
            if (!f) return;
            setPhotoBusy(true); setError(null);
            try { setPhoto(await shrinkPhoto(f)); } catch { setError("This photo can't be opened. Try another one."); }
            setPhotoBusy(false);
          }} />
        </section>
          </>
        )}

        {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
        {!picking && (step === "note"
          ? <button type="button" className="btn w-full" disabled={!!saving || photoBusy} onClick={submit}>{saving === "save" ? <Busy>Saving</Busy> : "Save tip"}</button>
          : <button type="button" className="btn w-full" disabled={!!saving} onClick={next}>Next</button>)}
      </main>
    </div>
  );
}

function StationRow({ on, title, sub, pick }: { on: boolean; title: string; sub: string; pick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} className="row" onClick={pick}>
      <span aria-hidden className={`flex size-[22px] shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-sea" : "border-[#8a8d90]"}`}>{on && <span className="size-2.5 rounded-full bg-sea" />}</span>
      <span className="min-w-0 flex-1"><span className="block leading-snug font-semibold break-words">{title}</span><span className="block text-[15px] text-muted">{sub}</span></span>
    </button>
  );
}
