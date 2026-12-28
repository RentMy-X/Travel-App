"use client";

import { useState } from "react";
import { removeTownName, saveTownName } from "@/app/accountActions";
import type { Place } from "@/lib/types";
import { useRouter } from "@/lib/useGo";
import { useWork } from "@/lib/useWork";
import { askConfirm } from "./Confirm";
import { Field, Problem } from "./Fields";
import PlacePicker from "./PlacePicker";
import { Busy } from "./Spinner";

/**
 * The new and the old name of a town. A new town is looked up first, so that the names count there only. The map mostly has the new name
 * already, so that goes into the first box (Jesse, Dec 28); where the map still has the old one, the two can be swapped.
 */
export default function TownNameForm({ id = 0, name: wasName = "", old: wasOld = "", map = "" }: { id?: number; name?: string; old?: string; map?: string }) {
  const [town, setTown] = useState<Place | null>(null);
  const [name, setName] = useState(wasName);
  const [filled, setFilled] = useState(""); // the name put in for the admin: another town replaces it, not what they typed
  const [old, setOld] = useState(wasOld);
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const router = useRouter();
  const head = town?.name.split(",")[0].trim() ?? "";
  const run = (what: () => Promise<{ error?: string }>) => work(async () => { setError(null); const r = await what(); if (r.error) setError(r.error); else router.push("/admin/names"); });
  const remove = async () => {
    if (await askConfirm({ title: wasName, question: "Take this town off the list?", note: `Riders will see "${map}" again, the name on the map.`, yes: "Take it off", no: "Keep it", danger: true })) run(() => removeTownName(id));
  };
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); run(() => saveTownName(id, town && { map: head, lat: town.lat, lon: town.lon }, name, old)); }}>
      {!id && <PlacePicker label="Which town?" value={town} onChange={(p) => { setTown(p); if (p && (!name || name === filled)) { const n = p.name.split(",")[0].trim(); setName(n); setFilled(n); } }} />}
      {(id > 0 || town) && (
        <>
          <Field label="New name" sub="Shown first" value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} />
          <Field label="Old name" sub="Shown in brackets. Leave it empty to show the new name only." value={old} maxLength={60} autoComplete="off" onChange={(e) => setOld(e.target.value)} />
          <button type="button" className="lnk" disabled={pending || !old.trim()} onClick={() => { setName(old); setOld(name); }}>Swap the two names</button>
          {name.trim() && <p className="rounded-2xl bg-sand p-4 leading-snug">Riders will see: <b>{name.trim()}{old.trim() && ` (${old.trim()})`}</b></p>}
          <Problem>{error}</Problem>
          <button className="btn w-full" disabled={pending || !name.trim()}>{pending ? <Busy>Saving</Busy> : "Save for all riders"}</button>
          {id > 0 && <button type="button" className="btn-ghost w-full !border-[#b9bcbe]" disabled={pending} onClick={remove}>Take it off the list</button>}
        </>
      )}
    </form>
  );
}
