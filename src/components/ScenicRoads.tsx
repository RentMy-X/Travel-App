"use client";

import { useRouter } from "@/lib/useGo";
import ChangeTrip from "./ChangeTrip";
import Icon from "./Icon";
import { useUnits } from "./UnitsProvider";

/** On a slow trip the app takes scenic roads by itself (Jesse, Dec 28); here the rider can have the direct road instead. `km` and `days`: how much longer the scenic ones are (null: not known). */
export default function ScenicRoads({ tripId, km, days }: { tripId: number; km: number | null; days: number }) {
  const router = useRouter(), u = useUnits();
  return (
    <section aria-label="Scenic roads" className="flex gap-3 rounded-[14px] bg-[#f4f4f3] px-3.5 py-3 leading-snug">
      <Icon name="scenic" />
      <div className="min-w-0 flex-1">
        <p>You&apos;re traveling slowly, so the app chose scenic roads and well-known towns. {km == null ? "The direct road is shorter." : km < 5 ? "The direct road is about as long." : `The direct road is ${u.d(km)} shorter${days ? ` and may take ${days === 1 ? "a day" : `${days} days`} less` : ""}.`}</p>
        <div className="-mb-2">
          <ChangeTrip tripId={tripId} change={{ scenic: false }} undo="Keep the scenic roads" onUndo={() => router.refresh()} busyText="Planning the direct road…" onDone={() => router.refresh()}>
            {(save) => <button type="button" className="lnk" onClick={save}>Take the direct road</button>}
          </ChangeTrip>
        </div>
      </div>
    </section>
  );
}
