"use client";

import { usePathname } from "next/navigation";
import { useRouter } from "@/lib/useGo";
import { useCallback, useEffect, useRef, useState } from "react";
import { lastMoved, lastPlace, motion, notePosition, startMotion, STOPPED, stopMotion, useMotion } from "@/lib/motion";
import { isDoor } from "@/lib/paths";
import { haversineKm } from "@/lib/geo";
import { keepTip, loadOpenTips, loadWaiting, newId, sendTips, tappedBefore, useOpenSpots, useWaitingTips, waitingTip, type TipInput } from "@/lib/tipStore";
import { tipTime } from "@/lib/tips";
import Icon from "./Icon";
import { nudge } from "./Nudge";
import { Busy } from "./Spinner";
import TipForm from "./TipForm";
import TipSpots from "./TipSpots";

/** What the form starts with. No place yet: the rider chooses one. */
export type TipDraft = Omit<TipInput, "lat" | "lon"> & { lat: number | null; lon: number | null; has_photo?: boolean; id?: number; noStation?: boolean; isNew?: boolean };
export const emptyTip = (more: Partial<TipDraft> = {}): TipDraft => ({
  client_id: newId(), lat: null, lon: null, accuracy_m: null, source: "place", place: null, type: null, fuel_status: null, note: "", radius_m: 300, spotted_at: new Date().toISOString(), isNew: true, ...more,
});

let openForm: ((t: TipDraft) => void) | null = null;
/** Open the tip screen from anywhere: a new tip, or one that is there already. */
export const openTip = (t: TipDraft) => openForm?.(t);

let openList: (() => void) | null = null;
/** Open the list of spots that still need their details. */
export const openSpotList = () => openList?.();

let saveSpot: (() => void) | null = null;
/** The one tap: save where the rider is now. The button inside a trip is part of the bar at the bottom (TripBar). */
export const tipHere = () => saveSpot?.();

type Sheet = { step: "finding" } | { step: "saved"; tip: TipInput; riding: boolean; again: boolean } | { step: "nowhere"; why: string } | { step: "done"; text: string; bad?: boolean };

const position = () => new Promise<GeolocationPosition>((ok, no) => {
  if (!navigator.geolocation) return no(new Error("none"));
  navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 });
});

/** "Later" on the question about the saved spots: not again until the rider has moved on, or the next day. */
const LATER = "tips-later";
type Later = { at: number; lat?: number; lon?: number };
function putOff(newest: number): boolean {
  try {
    const l = JSON.parse(localStorage.getItem(LATER) ?? "null") as Later | null;
    if (!l) return false;
    const here = lastPlace();
    const elsewhere = l.lat != null && here ? haversineKm([l.lat, l.lon!], [here.lat, here.lon]) > 1 : false;
    return newest <= l.at && lastMoved() <= l.at && !elsewhere && Date.now() - l.at < 12 * 3600_000;
  } catch { return false; }
}

/** Where the floating button shows. Inside a trip it would cover the rows, so there it sits in the bar (TripBar). */
const SHOW = ["/", "/tips", "/offline"];

/** "Add a tip" (Jesse, Dec 25): one tap saves the spot; the details can come now, at the next stop or in the evening. Mounted once in the layout. */
export default function TipHost() {
  const path = usePathname(), router = useRouter();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [form, setForm] = useState<TipDraft | null>(null);
  const waiting = useWaitingTips();
  const asked = useRef(0);
  const spots = useOpenSpots(), moving = useMotion();
  const [list, setList] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    openForm = (t) => { setSheet(null); setAsk(false); setForm(t); };
    openList = () => { setSheet(null); setAsk(false); setSaid(null); setList(true); };
    return () => { openForm = null; openList = null; };
  }, []);

  // GPS runs only while the app is on the screen and there is something to ask about.
  const any = spots.length > 0 && !isDoor(path);
  useEffect(() => {
    if (!any) return;
    const run = () => { if (document.visibilityState === "visible") void startMotion(); else { stopMotion(); setAsk(false); } };
    run();
    document.addEventListener("visibilitychange", run);
    return () => { document.removeEventListener("visibilitychange", run); stopMotion(); };
  }, [any]);

  // Ask once the rider stands still for 10 minutes and the newest spot is that old too. Never over something they are busy with.
  const newest = spots.length ? Math.max(...spots.map((s) => Date.parse(s.spotted_at))) : 0;
  const free = any && !sheet && !form && !list && path !== "/trips/new" && (moving === "still" || moving === "unknown");
  useEffect(() => {
    if (!free) { setAsk(false); return; }
    const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");
    const look = () => { if (!typing() && Date.now() - Math.max(newest, lastMoved()) >= STOPPED && !putOff(newest)) setAsk(true); };
    look();
    const t = setInterval(look, 5000);
    return () => clearInterval(t);
  }, [free, newest]);
  const later = () => {
    const here = lastPlace();
    try { localStorage.setItem(LATER, JSON.stringify({ at: Date.now(), lat: here?.lat, lon: here?.lon } satisfies Later)); } catch { /* asked again next time */ }
    setAsk(false);
  };

  const send = useCallback(async () => {
    if (await sendTips()) { router.refresh(); nudge(); }
  }, [router]);
  useEffect(() => {
    if (isDoor(path)) return;
    void loadWaiting().then(send).then(loadOpenTips);
    const again = () => { if (document.visibilityState === "visible") void send(); };
    const back = () => { if (document.visibilityState === "visible") void send().then(loadOpenTips); };
    window.addEventListener("online", back);
    document.addEventListener("visibilitychange", back);
    // The phone doesn't always say when the signal is back.
    const t = setInterval(again, 60_000);
    return () => { window.removeEventListener("online", back); document.removeEventListener("visibilitychange", back); clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDoor(path), send]);
  // The "no signal" screen (public/sw.js), so the button also works when the app is opened without signal.
  useEffect(() => {
    if (isDoor(path) || !("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready).then((r) => r.active?.postMessage("refresh")).catch(() => {});
  }, [isDoor(path)]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!sheet || sheet.step === "finding" || sheet.step === "nowhere") return;
    const t = setTimeout(() => setSheet(null), sheet.step === "done" ? 6000 : sheet.step === "saved" && sheet.riding ? 8000 : 30000);
    return () => clearTimeout(t);
  }, [sheet]);

  const tap = async () => {
    const turn = ++asked.current;
    const at = new Date().toISOString();
    setSheet({ step: "finding" });
    try {
      const { coords } = await position();
      if (turn !== asked.current) return;
      const riding = notePosition(coords) || motion() === "moving";
      const spot = { lat: +coords.latitude.toFixed(6), lon: +coords.longitude.toFixed(6), spotted_at: at };
      const old = tappedBefore(spot);
      if (old) { setSheet({ step: "saved", tip: old, riding, again: true }); return; }
      const tip: TipInput = {
        client_id: newId(), ...spot, accuracy_m: Math.round(coords.accuracy), source: "gps",
        place: null, type: null, fuel_status: null, note: "", radius_m: 300,
      };
      await keepTip(tip);
      setSheet({ step: "saved", tip, riding, again: false });
      void send();
    } catch (e) {
      if (turn !== asked.current) return;
      const denied = (e as GeolocationPositionError)?.code === 1;
      setSheet({ step: "nowhere", why: denied ? "The app may not use your location. Allow it in your phone's settings, or choose the place yourself." : "Your phone can't find where you are right now. Try again, or choose the place yourself." });
    }
  };
  useEffect(() => { saveSpot = tap; return () => { saveSpot = null; }; });
  const drop = (t: TipInput) => { void keepTip({ ...t, photo: null, deleted: true }).then(send); setSheet(null); };

  const visible = SHOW.includes(path) && !form && !sheet && !list && !ask;
  return (
    <>
      {visible && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(96px+env(safe-area-inset-bottom))] z-[1000]">
          <div className="mx-auto flex max-w-xl justify-end px-4">
            <button type="button" onClick={tap} className="pointer-events-auto flex min-h-[52px] items-center gap-2 rounded-full bg-ink py-2 pr-5 pl-4 text-base font-bold text-white shadow-lg ring-2 ring-white active:opacity-80">
              <Icon name="tip" size={24} className="text-[#facc15]" />Add a tip
            </button>
          </div>
        </div>
      )}
      {sheet && !form && (
        <div className="fixed inset-x-0 bottom-0 z-[1500] px-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          <div role="status" className="mx-auto max-w-xl rounded-[20px] bg-ink p-5 text-white shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                {sheet.step === "finding" && <p className="text-xl font-bold"><Busy>Saving this spot</Busy></p>}
                {sheet.step === "saved" && <><p className="text-xl font-bold">{sheet.again ? "This spot is saved already" : "Spot saved"}, {tipTime(sheet.tip)}</p><p className="mt-0.5 leading-snug text-white/80">{sheet.riding ? "The app asks for the details once you have stopped for a while." : "Add the details now, or leave it: the app asks again later, once you have stopped for a while."}</p></>}
                {sheet.step === "nowhere" && <><p className="text-xl font-bold">Spot not saved</p><p className="mt-0.5 leading-snug text-white/80">{sheet.why}</p></>}
                {sheet.step === "done" && <p className={`text-lg leading-snug font-bold ${sheet.bad ? "text-[#facc15]" : ""}`}>{sheet.text}</p>}
              </div>
              <button type="button" aria-label="Close" className="-mt-2 -mr-2 flex size-12 shrink-0 items-center justify-center" onClick={() => { asked.current++; setSheet(null); }}><Icon name="close" size={24} /></button>
            </div>
            {sheet.step === "saved" && sheet.riding && <button type="button" className="min-h-12 text-white/80" onClick={() => drop(sheet.tip)}>Don&apos;t keep it</button>}
            {sheet.step === "saved" && !sheet.riding && (
              <>
                <button type="button" className="mt-4 flex min-h-14 w-full items-center justify-center rounded-[14px] bg-[#facc15] text-[19px] font-bold text-ink" onClick={() => openTip(sheet.tip)}>Add the details now</button>
                <div className="mt-1 flex flex-wrap justify-between gap-x-5">
                  <button type="button" className="min-h-12 font-semibold" onClick={() => { drop(sheet.tip); openTip(emptyTip()); }}>It&apos;s about another place</button>
                  <button type="button" className="min-h-12 text-white/80" onClick={() => drop(sheet.tip)}>Don&apos;t keep it</button>
                </div>
              </>
            )}
            {sheet.step === "nowhere" && (
              <>
                <button type="button" className="mt-4 flex min-h-14 w-full items-center justify-center rounded-[14px] bg-[#facc15] text-[19px] font-bold text-ink" onClick={() => openTip(emptyTip())}>Choose the place</button>
                <button type="button" className="mt-1 min-h-12 w-full font-semibold" onClick={tap}>Try again</button>
              </>
            )}
          </div>
        </div>
      )}
      {ask && (
        <div className="fixed inset-x-0 bottom-0 z-[1500] px-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          <div role="dialog" aria-label="Saved spots" className="mx-auto max-w-xl rounded-[20px] bg-ink p-5 text-white shadow-2xl">
            <p className="text-xl font-bold">{spots.length === 1 ? "1 spot needs details" : `${spots.length} spots need details`}</p>
            <p className="mt-0.5 leading-snug text-white/80">Not sure why you saved {spots.length === 1 ? "it" : "one"}? The app shows where it was, when, and what is close by.</p>
            <button type="button" className="mt-4 flex min-h-14 w-full items-center justify-center rounded-[14px] bg-[#facc15] text-[19px] font-bold text-ink" onClick={openSpotList}>{spots.length === 1 ? "Look at it" : "Go through them"}</button>
            <button type="button" className="mt-1 min-h-12 w-full font-semibold" onClick={later}>Later</button>
          </div>
        </div>
      )}
      {list && <TipSpots spots={spots} said={said} close={() => setList(false)}
        forget={async (t) => {
          await keepTip({ ...t, photo: null, deleted: true });
          setSaid("Spot deleted.");
          if (spots.length <= 1) { setList(false); setSheet({ step: "done", text: "Spot deleted." }); }
          void send();
        }} />}
      {form && <TipForm key={form.client_id} start={form} waiting={waiting.find((w) => w.client_id === form.client_id)}
        close={() => setForm(null)}
        save={async (t, text) => {
          const { kept } = await keepTip(t);
          setForm(null);
          await send();
          const left = waitingTip(t.client_id), failed = left?.failed;
          const bad = !!failed || (!!left && !kept);
          // Working through the list: straight on to the next one.
          const more = spots.some((s) => s.client_id !== t.client_id);
          if (list && more && !bad) { setSaid(t.deleted ? "Tip deleted." : left ? "Saved on your phone." : "Tip saved."); return; }
          setList(false);
          setSheet({ step: "done", bad, text: failed ?? (!left ? text : kept ? "Saved on your phone. It sends itself when there is signal." : "No signal, and your phone can't keep the tip. Leave the app open until there is signal.") });
        }} />}
    </>
  );
}
