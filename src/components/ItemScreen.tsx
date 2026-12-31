"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { appAmount, changeItem, type ItemChange, keepItem, packAnyway, renameItem, setItem, setOnDefault } from "@/app/actions";
import { AmountForm, LimitsForm, NameForm, TripsForm, WhenForm } from "./ItemForms";
import { Tick } from "./AddForm";
import AdminBox from "./AdminBox";
import Icon from "./Icon";
import MoreOptions from "./MoreOptions";
import { Busy } from "./Spinner";
import { useStepHead } from "./Steps";
import { useUnits } from "./UnitsProvider";
import type { ItemView } from "@/lib/itemView";
import { amountText, limitsText, UNCATEGORIZED, weatherText } from "@/lib/packing";
import type { TripItem } from "@/lib/types";
import { useWork } from "@/lib/useWork";
import { openFresh } from "@/lib/working";

type Form = "amount" | "when" | "limits" | "trips" | "name";
const TITLES: Record<Form, string> = { amount: "How many", when: "When to pack it", limits: "Least and most", trips: "Only on some trips", name: "Name and heading" };
/** What the item is on this trip. appQty: the amount that the app worked out for clothing. */
export type OnTrip = { id: number; support: boolean; group: boolean; undated: boolean; row: TripItem | null; appQty: number | null; why: string | null };

/**
 * One item on one screen, the same for everything that is packed (Jesse, Dec 30 and 31): what it is on this trip, and the rider's rule for every
 * trip. Without `trip` it is opened in My Settings. Each part of the rule opens its own question.
 */
export default function ItemScreen({ item, trip, categories, activities, notes, washing, back, onDefault, remove }: {
  item: ItemView; trip?: OnTrip; categories: string[]; activities: string[]; /** What removing an activity does. */ notes: Record<string, string>; /** Days between washing. */ washing: number;
  /** The list, open where this item is. */ back: string; /** For an admin: whether it is on the Default list. */ onDefault?: boolean; /** My Settings: the way to take it off. */ remove?: React.ReactNode;
}) {
  const u = useUnits();
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState("");
  const [pending, work] = useWork();
  const [, tick] = useTransition();
  const { ref, amount, when } = item, clothes = ref?.on === "clothes", row = trip?.row ?? null;
  const [now, patch] = useOptimistic({ important: row ? row.important : item.important, onBike: row ? row.location === "bike" : item.onBike, qty: Number(row?.qty ?? 0), shared: !!row?.shared, other: !!row?.other_carries, onDefault: !!onDefault },
    (s, p: Partial<{ important: boolean; onBike: boolean; qty: number; shared: boolean; other: boolean; onDefault: boolean }>) => ({ ...s, ...p }));
  const show = (f: Form | null) => { setError(""); setForm(f); window.scrollTo(0, 0); };
  useStepHead(form ? { title: TITLES[form], sub: item.name, onBack: () => { if (!pending) show(null); } } : { title: item.name, sub: `${ref?.on === "default" ? "Default list" : "Packing list"}, ${row?.category ?? item.category}` });
  const save = (c: ItemChange) => work(async () => {
    const r = ref ? await changeItem(ref, c, trip?.id) : await renameItem(row!.id, c.name ?? item.name, c.category ?? item.category);
    if (r.error) return setError(r.error);
    show(null);
  });
  /** A tap that is saved at once. */
  const quick = (p: Parameters<typeof patch>[0], fn: () => Promise<unknown>) => tick(async () => { patch(p); await fn(); });

  if (form) {
    const p = { item, pending, save, error, clear: () => setError("") };
    return form === "amount" ? <AmountForm {...p} washing={washing} /> : form === "limits" ? <LimitsForm {...p} /> : form === "trips" ? <TripsForm {...p} />
      : form === "name" ? <NameForm {...p} categories={categories} /> : <WhenForm {...p} activities={activities} notes={notes} />;
  }
  const line = (f: Form, label: string, value: string) => (
    <button key={label} type="button" className="flex min-h-[46px] short:min-h-[42px] w-full items-center gap-3 border-t border-line py-1.5 text-left" onClick={() => show(f)}>
      <span className="text-[17px] font-semibold">{label}</span><span className="min-w-0 flex-1 text-right leading-snug text-muted">{value}</span><Icon name="next" size={16} className="text-[#8a8d90]" />
    </button>
  );
  const own = when.activities.filter((a) => a !== UNCATEGORIZED);
  const only = item.trips && [item.trips.border && "Border crossings", item.trips.camping && "Camping", item.trips.support && "With a support vehicle"].filter(Boolean).join(", ");
  const sides = (
    <div className="flex gap-1 rounded-[13px] bg-[#f1f1f0] p-1">
      {([[true, "On the bike"], [false, "In the vehicle"]] as const).map(([bike, label]) => (
        <button key={label} type="button" aria-pressed={now.onBike === bike} className={`min-h-11 flex-1 rounded-[10px] font-semibold ${now.onBike === bike ? "bg-white" : "text-muted"}`}
          onClick={() => quick({ onBike: bike }, () => (ref && !(row && item.trips?.support) ? changeItem(ref, { onBike: bike }, trip?.id) : setItem(row!.id, { location: bike ? "bike" : "vehicle" })))}>{label}</button>
      ))}
    </div>
  );
  const manual = clothes && row?.qty_manual && trip?.appQty != null && trip.appQty !== now.qty;
  return (
    <div className="space-y-4 short:space-y-2.5" data-full>
      {trip && !row && (
        <section className="space-y-2.5 rounded-2xl bg-sun-light px-4 py-3.5">
          <p className="leading-snug"><b>Not on this trip.</b> {trip.undated && (clothes || when.cond !== "always") ? "What to wear follows the weather, so it appears once the trip has dates." : "Your rule below doesn't ask for it here. The app remembers it for other trips."}</p>
          <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => work(() => packAnyway(trip.id, ref!))}>{pending ? <Busy>Adding…</Busy> : "Put it on this trip anyway"}</button>
        </section>
      )}
      {trip && row && (
        <section>
          <h2 className="h2">On this trip</h2>
          <div className="mt-1 flex items-center gap-2">
            <p className="min-w-0 flex-1 text-[15px] leading-snug text-muted">
              {clothes ? manual ? <>You chose this. <button type="button" className="font-semibold text-sea-dark" disabled={pending} onClick={() => work(() => appAmount(row.id))}>{pending ? <Busy>Working…</Busy> : `Use the app's amount (${trip.appQty})`}</button></>
                : trip.appQty != null && trip.why ? `The app worked out ${trip.appQty}: ${trip.why[0].toLowerCase()}${trip.why.slice(1)}` : "The amount you chose" : "How many you take"}
            </p>
            <button type="button" aria-label="One less" disabled={now.qty <= 1} className="size-11 rounded-xl border border-line text-xl disabled:opacity-40" onClick={() => quick({ qty: now.qty - 1 }, () => setItem(row.id, { qty: now.qty - 1 }))}>−</button>
            <b className="w-8 text-center text-lg">{now.qty}</b>
            <button type="button" aria-label="One more" className="size-11 rounded-xl border border-line text-xl" onClick={() => quick({ qty: now.qty + 1 }, () => setItem(row.id, { qty: now.qty + 1 }))}>＋</button>
          </div>
          {trip.support && <div className="mt-2.5">{sides}</div>}
        </section>
      )}
      {ref ? (
        <section className="-mx-1 rounded-2xl bg-[#fff3ea] px-4 pt-3.5 pb-1 short:pt-2.5">
          <h2 className="h2">{ref.on === "default" ? "The rule for new riders" : "Your rule, for every trip"}</h2>
          <p className="mb-1.5 text-[15px] text-muted">{clothes ? "The app uses it to work out how many" : "The app uses it to choose what to pack"}</p>
          {line("amount", "How many", amountText(amount))}
          {line("when", "Weather", weatherText(when, u))}
          {line("when", "Activities", when.activities.includes(UNCATEGORIZED) ? `${UNCATEGORIZED}, choose again` : own.length ? own.join(", ") : "Any")}
          {clothes && amount.days_per_item != null && line("limits", "Least and most", limitsText(amount))}
          {item.trips && line("trips", "Trips", only || "All trips")}
        </section>
      ) : (
        <section className="space-y-2.5 rounded-2xl bg-[#fff3ea] px-4 py-3.5">
          <p className="leading-snug"><b>Only for this trip.</b> The app doesn&apos;t pack it on your next trips.</p>
          <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => work(async () => { const r = await keepItem(row!.id); if (r.error) setError(r.error); else openFresh(`/trips/${trip!.id}/pack/item/${r.at}`); })}>{pending ? <Busy>Saving…</Busy> : "Pack it on every trip"}</button>
        </section>
      )}
      {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
      <MoreOptions sub={trip?.group && row ? "Important, heading, share with the group" : "Important, name and heading"}>
        <Tick checked={now.important} title="Important Item" sub="Remind me on the morning of departure" onChange={(v) => quick({ important: v }, () => (ref ? changeItem(ref, { important: v }, trip?.id) : setItem(row!.id, { important: v })))} />
        {line("name", "Name and heading", item.category)}
        {!trip && !item.trips?.support && <div className="space-y-2 border-t border-line pt-2.5 pb-1.5"><p className="text-[17px] leading-snug font-semibold">When there is a support vehicle</p>{sides}</div>}
        {trip?.group && row && (
          <div className="border-t border-line pt-1.5">
            <Tick checked={now.shared} title="Shared with the group" sub="One of you carries it for everybody" onChange={(v) => quick({ shared: v, other: false }, () => setItem(row.id, { shared: v, other_carries: false }))} />
            {now.shared && (
              <fieldset className="pb-2">
                <legend className="text-[15px] text-muted">Who carries it?</legend>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {([[false, "I carry it"], [true, "Someone else does"]] as const).map(([other, label]) => <button key={label} type="button" aria-pressed={now.other === other} className={`chip ${now.other === other ? "chip-on" : ""}`}
                    onClick={() => quick({ other }, () => setItem(row.id, { other_carries: other, ...(other ? { packed: false } : {}) }))}>{label}</button>)}
                </div>
              </fieldset>
            )}
          </div>
        )}
        {onDefault != null && ref?.on === "own" && <AdminBox checked={now.onDefault} title="On the Default list" sub="Every new rider starts with it. What you change here is only for your own list." onChange={(v) => quick({ onDefault: v }, () => setOnDefault(ref.id, v))} />}
      </MoreOptions>
      <div className="space-y-1 text-center short:flex short:flex-row-reverse short:items-center short:gap-2 short:space-y-0 short:*:flex-1">
        <Link href={back} className="btn w-full">Done</Link>
        {row && trip ? <Link href={`/trips/${trip.id}/pack/off/${row.id}`} className="lnk">Take it off the list</Link> : remove}
      </div>
    </div>
  );
}
