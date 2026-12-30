import UnitsProvider from "@/components/UnitsProvider";
import { redirect } from "next/navigation";
import BikeWizard from "@/components/BikeWizard";
import BetaNotice from "@/components/BetaNotice";
import BikeIcon from "@/components/BikeIcon";
import EmailNote from "@/components/EmailNote";
import Door from "@/components/Door";
import TourOffer from "@/components/TourOffer";
import { currentRider } from "@/lib/riders";
import { vehicles } from "@/lib/trips";
import { units } from "@/lib/myUnits";

export const dynamic = "force-dynamic";

/**
 * A new rider's first screens, one after the other: the safety warning, the first bike, and the offer of the Welcome Tour.
 * A rider who already uses the app only gets the warning, when it is new or changed, and once the question about the email address, and then goes on to the screen they wanted (`to`).
 */
export default async function Welcome({ searchParams }: { searchParams: Promise<{ to?: string | string[] }> }) {
  const r = (await currentRider()) ?? redirect("/login"), { to } = await searchParams;
  if (!r.agreed || r.welcome === "beta") return <BetaNotice again={r.welcome === "done"} />;
  if (!r.emailOk) return <EmailNote email={r.email ?? ""} />;
  const u = await units(); // not before both are accepted: until then every look at a rider's own data leads back here
  if (r.welcome === "bike") return <UnitsProvider choice={u.choice}><BikeWizard /></UnitsProvider>;
  if (r.welcome === "done") redirect(typeof to === "string" && /^\/[\w-][\w/-]*$/.test(to) ? to : "/");
  const bike = (await vehicles()).find((v) => v.kind === "motorcycle");
  return (
    <Door title="Your bike is ready">
      {bike && (
        <section className="flex items-center gap-3.5 rounded-[18px] border border-line p-4">
          <BikeIcon kind={bike.icon} color={bike.icon_color} className="h-10 w-16 shrink-0" />
          <div className="min-w-0"><b className="block text-[19px] leading-tight break-words">{bike.name}</b><span className="text-[15px] leading-snug text-muted">{u.d(bike.max_day_km ?? 400)} a day, fuel every {u.d(bike.refuel_km)}, never more than {u.d(bike.max_km)}</span></div>
        </section>
      )}
      <p className="leading-snug">Your packing list is ready too. It starts with the usual things for a bike trip, and you change it as you like.</p>
      <TourOffer />
    </Door>
  );
}
