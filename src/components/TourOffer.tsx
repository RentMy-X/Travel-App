"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { tourDone } from "@/app/accountActions";
import { useWork } from "@/lib/useWork";

export default function TourOffer() {
  const router = useRouter();
  const [pending, work] = useWork();
  return (
    <section className="mt-auto">
      <h2 className="text-2xl leading-tight font-bold">See how it works?</h2>
      <p className="mt-1 mb-4 leading-snug text-muted">Five short stops on an example trip. You can stop at any time, and open it again from Settings.</p>
      <Link href="/welcome/tour" className="btn w-full">Start the Welcome Tour</Link>
      <button type="button" className="lnk w-full justify-center" disabled={pending} onClick={() => work(async () => { await tourDone(); router.push("/"); })}>Skip it, go to My Trips</button>
    </section>
  );
}
