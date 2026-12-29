"use client";

import { useRouter } from "@/lib/useGo";
import { useWork } from "@/lib/useWork";
import { Busy } from "./Spinner";

/** One setting on its own screen: saves it and goes back to where it is listed. */
export default function OneSetting({ save, back, children }: { save: (f: FormData) => Promise<unknown>; back: string; children: React.ReactNode }) {
  const router = useRouter();
  const [pending, work] = useWork();
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); work(async () => { await save(f); router.push(back); }); }}>
      {children}
      <button className="btn w-full" disabled={pending}>{pending ? <Busy>Saving…</Busy> : "Save"}</button>
    </form>
  );
}
