"use client";

import { useRouter } from "next/navigation";
import { askConfirm } from "./Confirm";
import { Busy } from "./Spinner";
import { useWork } from "@/lib/useWork";

/** Asks first, does it, and goes back to the list. */
export default function RemoveButton({ action, back, title, question, note, children }: {
  action: () => Promise<unknown>; back: string; title: string; question: string; note?: string; children: React.ReactNode;
}) {
  const [pending, work] = useWork();
  const router = useRouter();
  return (
    <p className="text-center">
      <button type="button" className="lnk" disabled={pending} onClick={async () => {
        if (await askConfirm({ title, question, note })) work(async () => { await action(); router.push(back); });
      }}>{pending ? <Busy>Saving…</Busy> : children}</button>
    </p>
  );
}
