import { saveLaundryDays } from "@/app/actions";
import SaveButton from "@/components/SaveButton";
import { laundryDays } from "@/lib/trips";

/** How often the rider washes, which caps what is packed on a long trip. The clothes themselves are on the packing list (Jesse, Dec 30: one list). */
export default async function Washing() {
  return (
    <form action={saveLaundryDays} className="space-y-4">
      <p className="text-[15px] leading-snug text-muted">On a longer trip you pack clothes for this many days and wash them on the way.</p>
      <label className="block"><span className="h2 mb-1.5 block">Days between washing</span><input name="laundry_days" type="number" inputMode="numeric" min={1} className="input !w-32" defaultValue={await laundryDays()} /></label>
      <SaveButton />
    </form>
  );
}
