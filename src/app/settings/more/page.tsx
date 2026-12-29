import { RowLink } from "@/components/Screen";
import { allModesOn, maxDayKm } from "@/lib/trips";
import { isAdmin } from "@/lib/admin";
import { mapServiceStatus } from "@/lib/geoapify";
import { units } from "@/lib/myUnits";

/** The settings a rider rarely needs, each on its own screen. Riding hours a day is on the Settings screen itself. */
export default async function More() {
  const u = await units();
  const mapService = (await isAdmin()) ? await mapServiceStatus() : null;
  return (
    <>
      <section>
        <RowLink href="/settings/more/day" title="General daily limit" sub={`${u.d(await maxDayKm())} a day, for days without a bike limit`} />
        <RowLink href="/settings/more/trips" title="Air and car trips" sub={(await allModesOn()) ? "Shown" : "Not shown"} />
        <RowLink href="/settings/checklist" title="Checklist" sub="Things to do before a trip" />
      </section>
      {mapService && <p className="muted border-t border-line pt-3">Map service: {mapService}</p>}
    </>
  );
}
