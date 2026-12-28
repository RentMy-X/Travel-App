"use client";

import dynamic from "next/dynamic";
import { MapLoading } from "./Spinner";
import { useEffect, useState } from "react";
import type { Around } from "@/lib/spotAround";
import type { OpenSpot } from "@/lib/tipStore";
import { addDays, fmtDay, today } from "@/lib/dates";
import { tipDay, tipTime } from "@/lib/tips";
import { askConfirm } from "./Confirm";
import Icon from "./Icon";
import { ScreenHead } from "./Screen";
import { Busy } from "./Spinner";
import { openTip } from "./TipHost";
import { useUnits } from "./UnitsProvider";
import type { Units } from "@/lib/units";

const SpotMap = dynamic(() => import("./SpotMap"), { ssr: false, loading: () => <MapLoading className="h-48 rounded-[14px]" /> });

const day = (t: OpenSpot) => { const d = tipDay(t); return d === today() ? "Today" : d === addDays(today(), -1) ? "Yesterday" : fmtDay(d).replace(",", ""); };
const cap = (s: string) => s && s[0].toUpperCase() + s.slice(1);
const far = (m: number, u: Units) => (m < 50 ? "right here" : u.choice.dist === "mi" ? u.near(m) : m < 950 ? `${Math.round(m / 50) * 50} m away` : "1 km away");

/**
 * The spots saved with one tap that still need their details (Jesse, Dec 25: there can be several, and the rider may
 * have forgotten why). One is open at a time, with what helps to remember it; the rest can wait.
 */
export default function TipSpots({ spots, said, close, forget }: { spots: OpenSpot[]; said: string | null; close: () => void; forget: (t: OpenSpot) => Promise<void> }) {
  const u = useUnits();
  const [pick, setPick] = useState<string | null>(null);
  const [around, setAround] = useState<Record<string, Around | "failed">>({});
  const now = spots.find((s) => s.client_id === pick) ?? spots[0];
  const id = now?.client_id, lat = now?.lat, lon = now?.lon;
  const known = !!id && !!around[id];

  useEffect(() => { if (!spots.length) close(); }, [spots.length, close]);
  useEffect(() => {
    if (!id || known) return;
    let live = true;
    fetch(`/api/tips/near?around=1&lat=${lat}&lon=${lon}`, { signal: AbortSignal.timeout(40_000) })
      .then(async (r) => { if (!r.ok) throw new Error(); return (await r.json()) as Around; })
      .then((a) => { if (live) setAround((o) => ({ ...o, [id]: a })); })
      .catch(() => { if (live) setAround((o) => ({ ...o, [id]: "failed" })); });
    return () => { live = false; };
  }, [id, lat, lon, known]);

  const remove = async (t: OpenSpot) => {
    if (await askConfirm({ question: "Delete this spot?", note: `Saved ${day(t).toLowerCase()} at ${tipTime(t)}. This can't be undone.`, yes: "Delete", no: "Keep it", danger: true })) await forget(t);
  };

  if (!now) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Saved spots" className="fixed inset-0 z-[1550] overflow-y-auto overscroll-contain bg-paper">
      <ScreenHead title={spots.length === 1 ? "1 spot needs details" : `${spots.length} spots need details`} onBack={close} sub={said && <span role="status">{said}</span>} />
      <main className="mx-auto max-w-xl px-5 pt-1.5 pb-10">
        {spots.map((t) => {
          const a = around[t.client_id];
          const town = (a && a !== "failed" && a.town) || t.place?.split(",")[0] || "";
          if (t.client_id !== id) return (
            <button key={t.client_id} type="button" className="row" aria-expanded={false} onClick={() => setPick(t.client_id)}>
              <Icon name="tip" className="text-muted" />
              <span className="min-w-0 flex-1"><span className="block text-[17px] leading-snug font-semibold">{day(t)} at {tipTime(t)}</span>{town && <span className="block text-[15px] leading-snug text-muted">{cap(u.say(town))}</span>}</span>
              <Icon name="next" size={18} className="rotate-90 text-[#8a8d90]" />
            </button>
          );
          return (
            <section key={t.client_id} className="mb-4 space-y-3 rounded-[18px] bg-sand p-[18px]">
              <div>
                <h2 className="text-2xl leading-tight font-bold">{day(t)} at {tipTime(t)}</h2>
                {town && <p className="mt-0.5 text-[17px] leading-snug">{cap(u.say(town))}</p>}
              </div>
              <SpotMap lat={t.lat} lon={t.lon} />
              {!a && <p><Busy>Looking what is close by</Busy></p>}
              {a === "failed" && <p className="leading-snug text-muted">What is close by couldn&apos;t be looked up. It needs signal.</p>}
              {a && a !== "failed" && (a.things.length ? (
                <ul aria-label="Close by" className="space-y-1">
                  {a.things.map((x) => <li key={`${x.kind}${x.name}`} className="flex gap-3 leading-snug"><span className="min-w-0 flex-1 break-words"><span className="font-semibold">{x.name || "Refueling Point"}</span>{x.name && <span className="text-muted">, {x.kind.toLowerCase()}</span>}</span><span className="shrink-0 text-muted">{far(x.m, u)}</span></li>)}
                </ul>
              ) : <p className="leading-snug text-muted">The map shows nothing within {u.choice.dist === "mi" ? "0.6 miles" : "1 km"}.</p>)}
              <div>
                <button type="button" className="btn w-full" onClick={() => openTip({ ...t })}>Add details</button>
                <button type="button" className="mt-1 min-h-12 w-full font-semibold text-alert" onClick={() => remove(t)}>I don&apos;t remember</button>
              </div>
            </section>
          );
        })}
        <button type="button" className="btn-ghost mt-4 w-full" onClick={close}>{spots.length === 1 ? "Leave it for later" : "Leave the rest for later"}</button>
      </main>
    </div>
  );
}
