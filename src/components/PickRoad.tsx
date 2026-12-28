"use client";

import { useRouter } from "@/lib/useGo";
import { useEffect, useState } from "react";
import { setDayRoads } from "@/app/actions";
import { SURFACE_NOTE } from "@/lib/gravel";
import { ROADS, type RoadChoice } from "@/lib/roads";
import type { RoadLike } from "@/lib/types";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import Option from "./Option";
import { Busy } from "./Spinner";
import { useUnits } from "./UnitsProvider";
import type { Units } from "@/lib/units";

/** "363 km, all tar", "267 km, of which 243 km gravel and 4 km unknown". */
function surfaceText({ km, gravel, unknown }: RoadChoice, u: Units): string {
  const rough = [gravel && `${u.d(gravel)} gravel`, unknown && `${u.d(unknown)} with an unknown surface`].filter(Boolean);
  return `${u.d(km)}, ${rough.length ? `of which ${rough.join(" and ")}` : "all tar"}`;
}

/** The roads of a day, each with its km, gravel and hours. The usual road is only there when it is another one than the two. */
export default function PickRoad({ legId, back, from, to, now }: { legId: number; back: string; from: string; to: string; now: RoadLike }) {
  const u = useUnits();
  const router = useRouter();
  const [data, setData] = useState<{ roads: RoadChoice[]; found: boolean } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const [pick, setPick] = useState(now);
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  useEffect(() => {
    let on = true;
    setFailed(null);
    fetch(`/api/legs/${legId}/roads`, { signal: AbortSignal.timeout(70_000) }).then((r) => r.json())
      .then((j) => { if (on) { if (j.roads) setData(j); else setFailed(j.error ?? "The roads could not be looked up."); } })
      .catch(() => { if (on) setFailed("The roads could not be looked up. Check your connection."); });
    return () => { on = false; };
  }, [legId, turn]);

  if (failed) return <><Problem>{failed}</Problem><button type="button" className="btn-ghost w-full" onClick={() => setTurn(turn + 1)}>Try again</button></>;
  if (!data) return <p className="muted"><Busy>Comparing the roads…</Busy></p>;
  const others = data.roads.filter((r) => r.road !== "usual" && !r.same);
  // One of the two is the usual road itself: then that is one answer, not two.
  const shown = others.length === 2 ? data.roads : data.roads.filter((r) => r.road !== "usual");
  const is = shown.some((r) => r.road === pick) ? pick : shown.find((r) => r.same)!.road;
  const was = shown.some((r) => r.road === now) ? now : shown.find((r) => r.same)!.road;
  const save = () => work(async () => {
    setError(null);
    try { const r = await setDayRoads(legId, is); if (r.error) setError(r.error); else router.push(back); } catch { setError("That didn't go through. Try again."); }
  });
  const only = data.roads[0];
  if (!others.length) return (
    <>
      <p className="leading-snug">{data.found ? `There is no better road for tar or gravel between ${from} and ${to} than the usual one` : `The app could not look for other roads between ${from} and ${to}. This is the usual one`}: {surfaceText(only, u)}, about {only.hours} of riding.</p>
      <p className="leading-snug text-muted">{SURFACE_NOTE}</p>
    </>
  );
  return (
    <>
      <div className="space-y-2.5" role="group" aria-label="Tar or gravel?">
        {shown.map((r) => (
          <Option key={r.road} on={is === r.road} pick={() => setPick(r.road)} title={ROADS[r.road]} sub={<>
            <span className="block">{surfaceText(r, u)}</span>
            {r.hours && <span className="block">About {r.hours} of riding</span>}
            {r.park > 0 && <span className="block">About {u.d(r.park)} through a national park: check that motorcycles are allowed</span>}
            {r.over && <span className="tag mt-1.5">{r.over}</span>}
          </>} />
        ))}
      </div>
      <p className="leading-snug text-muted">The day still ends in {to}. Fuel stops are worked out again for the road you choose.</p>
      <p className="leading-snug text-muted">{SURFACE_NOTE}</p>
      <Problem>{error}</Problem>
      <button type="button" className="btn w-full" disabled={pending || is === was} onClick={save}>{pending ? <Busy>Planning the day again…</Busy> : "Update preferences"}</button>
    </>
  );
}
