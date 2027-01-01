"use client";

import { useOptimistic, useRef, useTransition } from "react";
import { changeItem, type ItemRef } from "@/app/actions";
import { working } from "@/lib/working";
import BikeIcon, { VanIcon } from "./BikeIcon";

/**
 * Bike or vehicle for one item in the rider's own list, without opening it (Jesse, Jan 1). Orange is the current choice.
 * `fixed`: only packed with a support vehicle, so there is nothing to choose and only the vehicle shows.
 */
export default function SideToggle({ item, name, onBike, fixed }: { item: ItemRef; name: string; onBike: boolean; fixed?: boolean }) {
  const [bike, choose] = useOptimistic(onBike);
  const [, start] = useTransition();
  const busy = useRef(false); // not the transition's own flag: that can stay on after the work is saved (see useWork)
  const pick = (v: boolean) => {
    if (busy.current || v === bike) return;
    busy.current = true;
    start(async () => {
      choose(v);
      working(true);
      try { await changeItem(item, { onBike: v }); } finally { busy.current = false; working(false); }
    });
  };
  const side = (v: boolean, label: string) => (
    <button type="button" aria-label={`${name}: ${label}`} aria-pressed={bike === v} onClick={() => pick(v)}
      className={`flex h-11 w-[50px] items-center justify-center rounded-[10px] ${bike === v ? "bg-sea text-white" : "text-[#a3a6a9]"}`}>
      {v ? <BikeIcon kind="adventure" className="h-6 w-[38px]" /> : <VanIcon hole={bike === v ? "var(--color-sea)" : "#f1f1f0"} className="h-6 w-[38px]" />}
    </button>
  );
  if (fixed) return <span role="img" aria-label="Always in the vehicle" className="mr-0.5 flex h-11 w-[50px] shrink-0 items-center justify-center rounded-[10px] bg-sea text-white"><VanIcon hole="var(--color-sea)" className="h-6 w-[38px]" /></span>;
  return <span className="flex shrink-0 gap-0.5 rounded-xl bg-[#f1f1f0] p-0.5">{side(true, "on the bike")}{side(false, "in the vehicle")}</span>;
}
