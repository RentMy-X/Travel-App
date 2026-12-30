"use client";

import { going } from "@/lib/working";
import { useEffect, useRef, useState } from "react";
import { tourDone } from "@/app/accountActions";
import BikeIcon from "./BikeIcon";
import Icon, { type IconName } from "./Icon";
import { RowBody } from "./Screen";
import { useUnits } from "./UnitsProvider";
import type { Units } from "@/lib/units";

type Bike = { name: string; icon: string; color: string; day: number; refuel: number };
const STOPS = [
  { title: "Start here", text: "Tell the app where you want to go. It suggests towns to sleep in and finds the fuel stops for your bike." },
  { title: "Your trip, day by day", text: "Tap a day for its map and fuel stops. On the day itself the app opens on that ride, with your next fuel stop and a Send to Beeline button." },
  { title: "Pass on a tip", text: "Closed Refueling Point, good coffee, bad road? One tap saves the spot. Add the details later, when you are standing still." },
  { title: "Leave nothing behind", text: "Tick what you have packed and add your own items. Things with a bell come back as a reminder on the morning you leave." },
  { title: "Make it yours", text: "Change your bike or add another one here. This tour is here too, if you want to see it again." },
];
const TRIP = "Lesotho border loop";
const DAYS = [["Day 1", "Linden - Clarens", "320 km, 1 fuel stop"], ["Day 2", "Rest / local riding in Clarens", ""], ["Day 3", "Clarens - Ladybrand", "165 km, 1 fuel stop"], ["Day 4", "Ladybrand - Linden", "390 km, 2 fuel stops"]];
const PACK: [string, boolean][] = [["ID", true], ["Driver's licence", true], ["Wallet & bank cards", true], ["Cash", false], ["Phone charger", false]];
/** What a stop is about: lifted out of the dimmed screen with a yellow ring. */
const LIT = "relative z-[2] rounded-2xl bg-white shadow-[0_0_0_4px_#facc15]";

const Head = ({ title, sub }: { title: string; sub?: string }) => (
  <div className="px-5 pt-4 pb-2.5"><p className="text-[30px] leading-tight font-bold tracking-tight">{title}</p>{sub && <p className="text-[15px] leading-snug text-muted">{sub}</p>}</div>
);
const Tab = ({ icon, label, on }: { icon: IconName; label: string; on?: boolean }) => (
  <span className={`flex flex-auto flex-col items-center gap-0.5 pt-2.5 pb-3 text-[13px] font-semibold whitespace-nowrap ${on ? "text-sea-dark" : "text-muted"}`}><Icon name={icon} size={24} />{label}</span>
);
const MainBar = ({ on, lit }: { on: "trips" | "settings"; lit?: boolean }) => (
  <div className="mt-auto flex items-end border-t border-line bg-white px-4">
    <div className="flex min-w-0 flex-1"><Tab icon="map" label="My Trips" on={on === "trips"} /></div>
    <span className={`-mt-6 flex flex-col items-center gap-1 px-2.5 pt-2 pb-2.5 ${lit ? LIT : ""}`}><span className="flex size-16 items-center justify-center rounded-full bg-sea text-white"><Icon name="plus" size={30} width={2.6} /></span><span className="text-sm font-bold text-sea-dark">Plan a Trip</span></span>
    <div className="flex min-w-0 flex-1"><Tab icon="gear" label="My Settings" on={on === "settings"} /></div>
  </div>
);
const TripTabs = ({ on, lit }: { on: "Route" | "Packing"; lit?: boolean }) => (
  <div className="mt-auto flex border-t border-line bg-white px-1.5">
    <div className="flex min-w-0 flex-1"><Tab icon="map" label="My Trips" /><Tab icon="route" label="Route" on={on === "Route"} /></div>
    <span className={`-mt-3.5 flex flex-none flex-col items-center gap-0.5 pt-1 pb-2 text-[13px] font-semibold text-muted ${lit ? LIT : ""}`}><span className="flex size-[50px] items-center justify-center rounded-full bg-ink text-[#facc15]"><Icon name="tip" size={26} /></span>Tip</span>
    <div className="flex min-w-0 flex-1"><Tab icon="bag" label="Packing" on={on === "Packing"} /><Tab icon="info" label="Trip Settings" /></div>
  </div>
);
const Days = ({ u }: { u: Units }) => <div className="px-5">{DAYS.map(([d, t, s]) => <div key={d} className="row"><b className="w-[52px] shrink-0">{d}</b><RowBody title={t} sub={u.say(s)} /></div>)}</div>;

function Picture({ stop, bike, items, u }: { u: Units; stop: number; bike: Bike; items: number }) {
  const example = "Example trip, 15 – 18 May 2027";
  if (stop === 0) return <><Head title="My Trips" /><p className="px-5 pt-1.5 text-muted">No trips planned yet. Tap Plan a Trip below to start one.</p><MainBar on="trips" lit /></>;
  if (stop === 1) return <><Head title={TRIP} sub={example} /><div className={`my-1.5 ${LIT}`}><Days u={u} /></div><TripTabs on="Route" /></>;
  if (stop === 2) return <><Head title={TRIP} sub={example} /><Days u={u} /><TripTabs on="Route" lit /></>;
  if (stop === 3) {
    return (
      <>
        <Head title="Packing list" sub={TRIP} />
        <div className={`my-1.5 px-5 pb-1.5 ${LIT}`}>
          {PACK.map(([name, bell]) => <div key={name} className="flex min-h-[50px] items-center gap-3.5 border-t border-line text-[17px] font-medium first:border-0"><span className="size-6 rounded-[5px] border-2 border-[#8a8d90]" /><span className="flex-1">{name}</span>{bell && <Icon name="bell" size={20} className="text-sea-dark" />}</div>)}
        </div>
        <TripTabs on="Packing" />
      </>
    );
  }
  return (
    <>
      <Head title="My Settings" />
      <div className={`px-5 pb-1 ${LIT}`}>
        <div className="row !border-0"><RowBody icon={<BikeIcon kind={bike.icon} color={bike.color} className="h-8 w-[52px] shrink-0" />} title={bike.name} sub={`${u.d(bike.day)} a day, fuel every ${u.d(bike.refuel)}`} /></div>
        <p className="lnk">Add a motorcycle</p>
      </div>
      <div className="px-5 pt-2.5"><div className="row"><RowBody title="Packing list" sub={`${items} items`} /></div><div className="row"><RowBody title="Clothing amounts" /></div><div className="row"><RowBody title="Welcome Tour" sub="See it again" /></div></div>
      <MainBar on="settings" />
    </>
  );
}

export default function Tour({ bike, items }: { bike: Bike; items: number }) {
  const u = useUnits();
  const [stop, setStop] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => { card.current?.focus({ preventScroll: true }); }, [stop]);
  // My Trips opens afresh, so that nothing drawn before the tour is left on the screen.
  const end = () => { going("/"); void tourDone().catch(() => {}).finally(() => { location.replace("/"); }); };
  const last = stop === STOPS.length - 1;
  // Beside what is lit: above the bar at the bottom, or under a list at the top.
  const low = stop === 0 || stop === 2 || stop === 4;
  return (
    <main className="fixed inset-0 z-[1100] bg-paper">
      <div className="relative mx-auto flex h-full max-w-xl flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]">
        <div className="contents" aria-hidden inert><Picture stop={stop} bike={bike} items={items} u={u} /></div>
        <div aria-hidden className="absolute inset-0 z-[1] bg-ink/60" />
        <div ref={card} tabIndex={-1} role="dialog" aria-label={`Welcome Tour, stop ${stop + 1} of ${STOPS.length}`}
          className={`absolute inset-x-4 z-[3] rounded-[20px] bg-white p-[18px] shadow-[0_10px_30px_rgba(0,0,0,.35)] outline-none ${low ? "bottom-[calc(130px+env(safe-area-inset-bottom))]" : "bottom-[max(96px,calc(100dvh-620px))]"}`}>
          <div aria-hidden className="mb-2.5 flex gap-1.5">{STOPS.map((s, k) => <span key={s.title} className={`size-2 rounded-full ${k === stop ? "bg-sea" : "bg-[#d4d4d4]"}`} />)}</div>
          <h1 className="text-[22px] leading-tight font-bold">{STOPS[stop].title}</h1>
          <p className="mt-1 mb-3.5 leading-snug">{STOPS[stop].text}</p>
          <div className="flex items-center justify-between">
            {last ? <span /> : <button type="button" className="lnk" onClick={end}>Stop the tour</button>}
            <button type="button" className="btn !min-h-12 min-w-32" onClick={() => (last ? end() : setStop(stop + 1))}>{last ? "Done" : "Next"}</button>
          </div>
        </div>
      </div>
    </main>
  );
}
