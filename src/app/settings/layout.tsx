import UnitsProvider from "@/components/UnitsProvider";
import { units } from "@/lib/myUnits";
import { Screen } from "@/components/Screen";
import SettingsHead from "@/components/SettingsHead";
import { allModesOn } from "@/lib/trips";

export const dynamic = "force-dynamic";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const allModes = await allModesOn();
  return <UnitsProvider choice={(await units()).choice}><SettingsHead allModes={allModes} /><Screen>{children}</Screen></UnitsProvider>;
}
