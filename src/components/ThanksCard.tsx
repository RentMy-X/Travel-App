"use client";

import { thanked } from "@/app/actions";
import { useWork } from "@/lib/useWork";
import Icon from "./Icon";

/** The thank-you itself. It stays until the rider taps it away, so that it is seen once and doesn't come back. */
export default function ThanksCard({ title, text, tips, roads }: { title: string; text: string; tips: number[]; roads: number[] }) {
  const [pending, work] = useWork();
  return (
    <section role="status" className="rounded-[18px] bg-sand p-[18px]">
      <div className="flex items-start gap-3">
        <Icon name="tip" size={28} className="mt-0.5 text-sea" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[21px] leading-tight font-bold break-words">{title}</h2>
          <p className="mt-1 text-[17px] leading-snug break-words">{text}</p>
        </div>
      </div>
      <button type="button" className="btn-ghost mt-3.5 w-full !border-[#b9bcbe]" disabled={pending} onClick={() => work(() => thanked(tips, roads))}>Close</button>
    </section>
  );
}
