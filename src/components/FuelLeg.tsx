"use client";

import FuelStopActions from "./FuelStopActions";
import { NavigateDay, NavigateTo } from "./Navigate";
import HeadWind from "./HeadWind";
import { dayPoints } from "@/lib/nav";
import { Busy } from "./Spinner";

import { useEffect, useState } from "react";
import { useWork } from "@/lib/useWork";
import dynamic from "next/dynamic";
import Link from "next/link";
import PlacePicker from "./PlacePicker";
import OvernightStop from "./OvernightStop";
import BalanceDays, { type Balance } from "./BalanceDays";
import ChangeEnd, { type LaterEnd } from "./ChangeEnd";
import MakeRest from "./MakeRest";
import { acceptOverLimit, setFerryChoice, setFerryTime, setLegVehicle, setLegVia, setRouteChoice, setTwisty } from "@/app/actions";
import type { DayLimit } from "@/lib/trips";
import { ferryName } from "@/lib/ferry";
import { planLeg, repairNames, useLegBusy } from "@/lib/planClient";
import { useRouter } from "next/navigation";
import { ACCEPT_OVER_KM, ON_ROUTE_M, limitState } from "@/lib/limits";
import { tripDay } from "@/lib/dates";
import type { Leg, Place, Vehicle } from "@/lib/types";

const RouteMap = dynamic(() => import("./RouteMap"), { ssr: false, loading: () => <div className="h-64 rounded-xl bg-line" /> });

export default function FuelLeg({ leg, vehicles, dayKm, limitBike, spareNights, accommodations, startDate, balance, later, firstDay, earlierStays, finalEnd, border, fullKm, twisty, ferryLimit }: {
  limitBike: { id: number; name: string } | null; earlierStays: { id: number; name: string; nights: number }[]; firstDay: boolean; finalEnd?: string; border?: string[]; fullKm?: number; twisty?: DayLimit["twisty"]; ferryLimit?: DayLimit["ferry"]; later: LaterEnd[]; balance?: Balance; startDate: string; leg: Leg; vehicles: Vehicle[]; dayKm: number; spareNights: number; accommodations: string[];
}) {
  const [pending, start] = useWork();
  const [error, setError] = useState<string | null>(null);
  const [editVia, setEditVia] = useState(false);
  const [overnight, setOvernight] = useState(false);
  const [changeEnd, setChangeEnd] = useState(false);
  const [rest, setRest] = useState(false);
  const [via, setVia] = useState<(Place | null)[]>(leg.via);
  const short = (n: string) => n.split(",")[0];
  const f = leg.fuel;
  const unnamed = !!f?.stops.some((s) => /^(Fuel station|Refueling Point) \(/.test(s.name));
  // Older plans may have stops without a town name: look them up quietly in the background.
  useEffect(() => {
    if (unnamed) repairNames(leg.id);
  }, [unnamed, leg.id]);

  const router = useRouter();
  const planning = useLegBusy(leg.id);
  const plan = async () => {
    setError(null);
    const r = await planLeg(leg.id);
    if (r.error) setError(`${r.error} Try again in a minute by tapping the ${f ? "Re-plan" : "Plan this day"} button above.`);
    router.refresh();
  };

  return (
    <section id={`leg-${leg.id}`} className="card scroll-mt-28 space-y-3">
      <div>
        <p className="font-semibold">{tripDay(startDate, leg.day)}: {short(leg.from_place.name)} → {short(leg.to_place.name)}{f ? ` · ${f.route_km} km` : ""}</p>
        {leg.via.length > 0 && <p className="muted">via {leg.via.map((v) => short(v.name)).join(", ")}</p>}
      </div>

      <div className="flex flex-wrap items-end gap-2">
        {leg.mode === "car" ? (
          <label className="min-w-0 flex-1">
            <span className="label">Vehicle</span>
            <select className="input" value={leg.vehicle_id ?? ""} onChange={(e) => start(() => setLegVehicle(leg.id, +e.target.value))}>
              <option value="" disabled>Choose…</option>
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </label>
        ) : (
          <span className="flex-1">{!leg.vehicle_id && <span className="text-sm text-alert">Choose the trip&apos;s bike on the Overview first.</span>}</span>
        )}
        <button type="button" className="btn" onClick={plan} disabled={pending || planning || !leg.vehicle_id}>
          {planning ? <Busy>Planning…</Busy> : f ? "Re-plan" : "Plan this day"}
        </button>
      </div>
      {!f && leg.fuel_error && !error && !planning && (
        <p className="text-sm text-alert">Automatic planning failed: {leg.fuel_error.replace(/^Could not plan fuel stops: /, "")} Tap Plan this day to try again.</p>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <button type="button" className="text-sm text-sea underline" onClick={() => setEditVia(!editVia)}>{editVia ? "Close via points" : "Edit via points"}</button>
        <button type="button" className="text-sm text-sea underline" onClick={() => setChangeEnd(!changeEnd)}>{changeEnd ? "Close" : "Change where this day ends"}</button>
        <button type="button" className="text-sm text-sea underline" onClick={() => setRest(!rest)}>{rest ? "Close" : "Turn this day into a rest day"}</button>
      </div>
      {rest && <MakeRest legId={leg.id} here={short(leg.from_place.name)} destination={short(leg.to_place.name)} spareNights={spareNights} firstDay={firstDay} onClose={() => setRest(false)} />}
      {changeEnd && <ChangeEnd legId={leg.id} later={later} finalEnd={finalEnd} onDone={() => setChangeEnd(false)} />}
      {editVia && (
        <div className="space-y-2 rounded-xl bg-sand p-3">
          {via.map((v, i) => (
            <PlacePicker key={i} label={`Via ${i + 1}`} value={v} onChange={(p) => setVia(via.map((x, j) => (j === i ? p : x)))}
              onRemove={() => setVia(via.filter((_, j) => j !== i))} />
          ))}
          <div className="flex gap-2">
            <button type="button" className="btn-ghost btn-small" onClick={() => setVia([...via, null])}>＋ Via point</button>
            <button type="button" className="btn btn-small" disabled={pending}
              onClick={() => start(async () => { await setLegVia(leg.id, via.filter((x): x is Place => !!x)); setEditVia(false); })}>Save</button>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-alert">{error}</p>}

      {f && (
        <>
          <p className="text-sm">
            <b>{f.route_km} km</b> with the {f.vehicle}: plan to refuel about every {f.refuel_km} km, never more than {f.max_km} km.
          </p>
          {f.ferry && (() => {
            const fe = f.ferry;
            const sail = fe.sail_min >= 60 ? `${Math.floor(fe.sail_min / 60)} h ${fe.sail_min % 60 ? `${fe.sail_min % 60} min` : ""}`.trim() : `${fe.sail_min} min`;
            const times = [["2h", "About 2 hours"], ["half", "Half the day"], ["most", "Most of the day or overnight"], ["unknown", "Don't know yet"]] as const;
            return (
              <div className={`space-y-2 rounded-lg p-3 text-sm ${fe.decided && (fe.chosen === "road" || (ferryLimit?.time && ferryLimit.time !== "unknown")) ? "bg-sand" : "border border-sun bg-sun-light"}`}>
                <p>⛴️ {fe.only ? "This day needs a ferry" : "This day can take a ferry"}{ferryName(fe.text) ? ` (${ferryName(fe.text)})` : ""}: about {fe.sea_km} km at sea, {sail} sailing plus waiting. With the ferry you ride {fe.ride_km} km{fe.road_km ? `; the road route without it is ${fe.road_km} km` : ""}.{" "}
                  {fe.only ? "There is no road route without a ferry." : fe.decided ? `You chose ${fe.chosen === "ferry" ? "the ferry" : "the road route"}.` : "The plan uses the road route until you choose."}</p>
                {!fe.only && (
                  <div className="flex flex-wrap gap-2">
                    {(["road", "ferry"] as const).filter((c) => !fe.decided || c !== fe.chosen).map((c) => (
                      <button key={c} type="button" className={!fe.decided && c === "road" ? "btn btn-small" : "btn-ghost btn-small"} disabled={pending}
                        onClick={() => start(async () => { const r = await setFerryChoice(leg.id, c); if (r?.error) setError(r.error); })}>
                        {c === "road" ? `${fe.decided ? "Switch to the" : "Keep the"} road route (${fe.road_km} km)` : `${fe.decided ? "Switch to the" : "Take the"} ferry (${fe.ride_km} km riding)`}
                      </button>
                    ))}
                  </div>
                )}
                {fe.chosen === "ferry" && ferryLimit && (
                  <div className="space-y-1">
                    <p className="font-medium">How much of the day will the ferry take, waiting included? Check the ferry times: the app can&apos;t look them up.</p>
                    <div className="flex flex-wrap gap-2">
                      {times.map(([k, label]) => (
                        <button key={k} type="button" className={`chip ${ferryLimit.time === k ? "chip-on" : ""}`} disabled={pending}
                          onClick={() => start(() => setFerryTime(leg.id, ferryLimit.time === k ? null : k))}>{label}</button>
                      ))}
                    </div>
                    {(ferryLimit.time === "2h" || ferryLimit.time === "half") && <p>The day&apos;s limit drops from {ferryLimit.beforeKm} to {Math.round(ferryLimit.beforeKm * (ferryLimit.time === "2h" ? 0.75 : 0.5))} km.</p>}
                    {ferryLimit.time === "most" && <p>Stop for the night at the harbour, before or after the crossing: use &quot;Change where this day ends&quot; or &quot;Add an overnight stop&quot;.</p>}
                    {(!ferryLimit.time || ferryLimit.time === "unknown") && <p className="text-sun">Check the ferry times. The limit stays at {ferryLimit.beforeKm} km until you answer.</p>}
                  </div>
                )}
              </div>
            );
          })()}
          {f.route_alt ? (
            <div className={`space-y-2 rounded-lg p-3 text-sm ${f.route_alt.decided ? "bg-sand" : "border border-sun bg-sun-light"}`}>
              <p>🧭 There are two ways to ride this day: the usual route of <b>{f.route_alt.long_km} km</b>, or a shorter route of <b>{f.route_alt.short_km} km</b> that may include gravel, off-roading or a smaller border post.{" "}
                {f.route_alt.decided ? `You chose the ${f.route_alt.chosen === "short" ? "shorter" : "longer"} route.` : "The plan uses the usual, longer route until you choose."}</p>
              <div className="flex flex-wrap gap-2">
                {(["long", "short"] as const).filter((c) => !f.route_alt!.decided || c !== f.route_alt!.chosen).map((c) => (
                  <button key={c} type="button" className={!f.route_alt!.decided && c === "long" ? "btn btn-small" : "btn-ghost btn-small"} disabled={pending}
                    onClick={() => start(async () => { const r = await setRouteChoice(leg.id, c); if (r?.error) setError(r.error); })}>
                    {c === "short" ? `${f.route_alt!.decided ? "Switch to the" : "Take the"} shorter route (${f.route_alt!.short_km} km)` : `${f.route_alt!.decided ? "Switch to the" : "Keep the"} usual route (${f.route_alt!.long_km} km)`}
                  </button>
                ))}
              </div>
              {f.route_alt.chosen === "short" && <p className="muted text-xs">Check the shorter route on Google Maps before you go.</p>}
            </div>
          ) : f.route_note && <p className="rounded-lg bg-sun-light p-2 text-sm">🧭 {f.route_note}</p>}
          {border && (
            <p className="rounded-lg bg-sand p-2 text-sm">🛂 Border crossing ({border.join(" → ")}): {fullKm ? `the limit drops from your normal ${fullKm} km to ${Math.max(50, fullKm - 100)} km` : `this day's limit is ${dayKm} km`}, for time at the border.</p>
          )}
          {twisty && !twisty.choice && (
            <div className="space-y-2 rounded-lg border border-sun bg-sun-light p-3 text-sm">
              <p>⛰️ This day has {twisty.level === "full" ? "a lot of" : "some"} twisty mountain road (about {Math.round(twisty.share * 100)}% of the {f.route_km} km), so it will be slower. Lower the limit from {twisty.beforeKm} to {twisty.suggestKm} km ({twisty.level === "full" ? "60" : "30"}% less)?</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-small" disabled={pending} onClick={() => start(() => setTwisty(leg.id, "accept"))}>Lower to {twisty.suggestKm} km</button>
                <button type="button" className="btn-ghost btn-small" disabled={pending} onClick={() => start(() => setTwisty(leg.id, "keep"))}>Keep {twisty.beforeKm} km</button>
              </div>
            </div>
          )}
          {twisty?.choice && (
            <p className="rounded-lg bg-sand p-2 text-sm">
              ⛰️ Twisty day: {twisty.choice === "accept" ? `limit lowered from ${twisty.beforeKm} to ${twisty.suggestKm} km.` : `you kept the ${twisty.beforeKm} km limit.`}{" "}
              <button type="button" className="text-sea underline" disabled={pending} onClick={() => start(() => setTwisty(leg.id, null))}>Change</button>
            </p>
          )}
          {balance && <BalanceDays b={balance} />}
          {limitState(leg, dayKm) === "accepted" && (
            <p className="rounded-lg bg-sand p-2 text-sm">
              ✓ Accepted for this day: {f.route_km} km, {f.route_km - dayKm} km over your {dayKm} km limit.{" "}
              <button type="button" className="text-sea underline" disabled={pending} onClick={() => start(() => acceptOverLimit(leg.id, false))}>Undo</button>
            </p>
          )}
          {["over", "far"].includes(limitState(leg, dayKm)) && (
            <div className="space-y-2 rounded-lg border border-alert p-3 text-alert">
              <p className="font-bold">This day is {f.route_km} km, over {limitBike ? `the ${limitBike.name}’s` : "your"} limit of {dayKm} km per day by {f.route_km - dayKm} km.</p>
              <div className="flex flex-wrap gap-2">
                <Link href={limitBike ? `/settings#vehicle-${limitBike.id}` : "/settings#day-limit"} className="btn-ghost btn-small">{limitBike ? `Change the ${limitBike.name} daily limit` : "Change the limit"}</Link>
                <button type="button" className="btn-ghost btn-small" onClick={() => setOvernight(!overnight)}>
                  {overnight ? "Close" : "Add an overnight stop"}
                </button>
                {limitState(leg, dayKm) === "over" && (
                  <button type="button" className="btn-ghost btn-small" disabled={pending} onClick={() => start(() => acceptOverLimit(leg.id, true))}>
                    Accept for this day only
                  </button>
                )}
              </div>
              {limitState(leg, dayKm) === "far" && (
                <p className="text-xs">More than {ACCEPT_OVER_KM} km over, so this day can&apos;t be accepted as it is.</p>
              )}
              {overnight && (
                <OvernightStop legId={leg.id} stops={f.stops} dayKm={dayKm} destination={short(leg.to_place.name)}
                  spareNights={spareNights} accommodations={accommodations} earlierStays={earlierStays} />
              )}
            </div>
          )}
          {!!f.start_used && <p className="rounded-lg bg-sand p-2 text-sm">⛽ No fuel at {short(leg.from_place.name)}: you leave with about {f.start_used} km already on this tank, so the first stop is planned for that.</p>}
          {f.dest_fuel === null && <p className="rounded-lg bg-sand p-2 text-sm">⛽ Fuel at {short(leg.to_place.name)} couldn&apos;t be checked (the map service didn&apos;t answer). Tap Re-plan later to check again.</p>}
          {f.dest_note && <p className="rounded-lg bg-sun-light p-2 text-sm text-sun">⛽ {f.dest_note}</p>}
          {f.warnings.map((w, i) => <p key={i} className="rounded-lg bg-sun-light p-2 text-sm text-sun">⚠️ {w}</p>)}
          {f.stops.length === 0 ? (
            <div className="flex items-center gap-2">
              <p className="flex-1 text-sm">No stop needed: the destination is within range.{" "}
                {f.start_used ? "" : "Start with a full tank. "}{f.dest_fuel === false || f.dest_fuel === null ? "" : `Refuel when you arrive at ${short(leg.to_place.name)}.`}</p>
              <NavigateTo place={leg.to_place} label={short(leg.to_place.name)} />
            </div>
          ) : (
            <ol className="divide-y divide-line text-sm">
              <li className="py-2"><span className="font-medium">0 km</span> · {f.start_used ? `Leave ${short(leg.from_place.name)} with about ${f.start_used} km already on this tank (no fuel there)` : `Start full at ${short(leg.from_place.name)}`}</li>
              {f.stops.map((s, i) => (
                <li key={i} className="flex items-center gap-2 py-2">
                  <span className="flex-1">
                    <span className="font-medium">{s.km} km</span> · ⛽ {s.name.split(" · ").pop()}
                    <span className="muted block">{s.gap_km} km since last fill-up{s.pinned ? " · your choice" : ""}</span>
                    {s.off_route && s.offset_m > ON_ROUTE_M && <span className="block font-medium text-sun">Off route: about {Math.max(1, Math.round((s.offset_m * 2) / 1000))} km detour (nothing on the route in range)</span>}
                    {s.warn && <span className="block text-sun">⚠️ beyond range</span>}
                    {s.for_next_day && <span className="block text-sun">Fill up here: no fuel found at {short(leg.to_place.name)}</span>}
                    <FuelStopActions legId={leg.id} index={i} stop={s} fromKm={i ? f.stops[i - 1].km : 0} />
                  </span>
                  <NavigateTo place={s} label={`Fuel: ${s.name.split(" · ").pop()}`} check={{ name: s.name, brand: s.brand }} />
                </li>
              ))}
              <li className="flex items-center gap-2 py-2">
                <span className="flex-1"><span className="font-medium">{f.route_km} km</span> · {f.dest_fuel === false ? `Arrive at ${short(leg.to_place.name)} (no fuel found there)` : `⛽ Arrive and refuel at ${short(leg.to_place.name)}`} <span className="muted">({f.final_gap_km} km on this tank)</span></span>
                <NavigateTo place={leg.to_place} label={short(leg.to_place.name)} />
              </li>
            </ol>
          )}
          <HeadWind legId={leg.id} sig={`${leg.day}:${f.route_km}`} />
          <NavigateDay points={dayPoints(leg)} />
          <RouteMap line={f.line} stops={f.stops} />
          <p className="muted text-xs">Routing: OSRM. Refueling Points and map: © OpenStreetMap contributors.</p>
        </>
      )}
    </section>
  );
}
