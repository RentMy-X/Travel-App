import { notFound } from "next/navigation";
import CountryPicker from "@/components/CountryPicker";
import { Screen, ScreenHead } from "@/components/Screen";
import { isAdmin } from "@/lib/admin";
import { COUNTRIES } from "@/lib/country";
import { listPeople } from "@/lib/signups";

const NEAR = ["ZA", "NA", "BW", "SZ", "LS"];

/** An admin chooses where a rider lives. */
export default async function ChooseCountry({ params }: { params: Promise<{ who: string }> }) {
  const { who } = await params;
  if (!(await isAdmin())) notFound();
  const p = (await listPeople())?.find((x) => x.who === who);
  if (!p) notFound();
  return (
    <>
      <ScreenHead back="/admin/where" title="Choose the country" sub={p.name} />
      <Screen className="space-y-2.5">
        <div><p className="text-[15px] text-muted">Where do you live?</p><p className="text-[17px] leading-snug font-semibold break-words">{p.answer ?? "No answer on the sign-up form"}</p></div>
        <CountryPicker who={p.who} current={p.country} near={NEAR} all={COUNTRIES.map((c) => [c.code, c.name])} />
      </Screen>
    </>
  );
}
