import UnitsProvider from "@/components/UnitsProvider";
import { units } from "@/lib/myUnits";
import { Screen } from "@/components/Screen";
import { Stepped } from "@/components/Steps";
import SettingsHead from "@/components/SettingsHead";
import { allModesOn } from "@/lib/trips";

export const dynamic = "force-dynamic";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const allModes = await allModesOn();
  return <UnitsProvider choice={(await units()).choice}><Stepped><SettingsHead allModes={allModes} /><Screen>{children}</Screen></Stepped></UnitsProvider>;
}
