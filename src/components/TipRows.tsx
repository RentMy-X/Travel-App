"use client";

import Link from "next/link";
import type { Tip } from "@/lib/tips";
import { tipDay, tipIcon, tipTime, tipTitle } from "@/lib/tips";
import { fmtDay } from "@/lib/dates";
import { useWaitingTips } from "@/lib/tipStore";
import Icon from "./Icon";
import { RowBody } from "./Screen";
import { openTip } from "./TipHost";

const cap = (s: string) => s && s[0].toUpperCase() + s.slice(1);

export function TipRow({ tip, sub, tag }: { tip: Tip; sub: string; tag?: string }) {
  return (
    <button type="button" className="row" onClick={() => openTip({ ...tip, station: tip.radius_m !== 300 })}>
      <RowBody icon={tipIcon(tip)} title={<>{tipTitle(tip)}{tag && <span className="tag ml-2">{tag}</span>}</>}
        sub={<>{tip.note && <span className="block break-words whitespace-pre-line text-ink">{tip.note}</span>}{sub}</>}
        // eslint-disable-next-line @next/next/no-img-element
        right={tip.has_photo ? <img src={`/api/tips/${tip.id}/photo`} alt="" loading="lazy" className="size-14 shrink-0 rounded-xl bg-line object-cover" /> : undefined} />
    </button>
  );
}

/** The tips a riding day passes, in riding order. */
export function DayTips({ tips }: { tips: (Tip & { km: number })[] }) {
  if (!tips.length) return null;
  return (
    <section>
      <h2 className="h2 mb-2">Tips on this day</h2>
      {tips.map((t) => <TipRow key={t.id} tip={t} sub={[t.place && cap(t.place.split(",")[0]), `${t.km} km from the start`].filter(Boolean).join(", ")} />)}
    </section>
  );
}

/** Spots saved with one tap that still need their details, and tips that wait for signal. */
export default function TipsWaiting({ tips = [], all = false }: { tips?: Tip[]; all?: boolean }) {
  const local = useWaitingTips();
  const mine = new Set(local.map((t) => t.client_id));
  const open = [
    ...local.filter((t) => !t.deleted && (!t.type || t.failed)).map((t) => ({ t, start: () => openTip({ ...t, isNew: !!t.type }) })),
    ...tips.filter((t) => !t.type && !mine.has(t.client_id)).map((t) => ({ t, start: () => openTip({ ...t }) })),
  ].sort((a, b) => b.t.spotted_at.localeCompare(a.t.spotted_at));
  const sending = local.filter((t) => !t.deleted && t.type && !t.failed).length;
  if (!open.length && !sending) return null;
  const shown = all ? open : open.slice(0, 2);
  return (
    <section className="rounded-2xl bg-sun-light px-4 py-3">
      {open.length > 0 && <p className="text-[17px] font-bold">{open.length === 1 ? "Your tip needs a few details" : `${open.length} tips need a few details`}</p>}
      {shown.map(({ t, start }) => (
        <button key={t.client_id} type="button" onClick={start} className="flex min-h-12 w-full items-center justify-between gap-3 text-left">
          <span className="min-w-0 leading-snug">{t.place ? cap(t.place.split(",")[0]) : "Spot saved"}, {fmtDay(tipDay(t)).replace(",", "")} at {tipTime(t)}</span>
          <span className="shrink-0 font-semibold text-sea-dark">Add details</span>
        </button>
      ))}
      {open.length > shown.length && <Link href="/tips" className="lnk">See all {open.length}</Link>}
      {sending > 0 && <p className="flex items-center gap-2 leading-snug"><Icon name="tip" size={20} />{sending === 1 ? "1 tip is" : `${sending} tips are`} on your phone and will be sent when there is signal.</p>}
    </section>
  );
}
