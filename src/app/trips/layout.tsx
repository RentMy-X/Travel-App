import UnitsProvider from "@/components/UnitsProvider";
import { units } from "@/lib/myUnits";

export const dynamic = "force-dynamic";

export default async function TripsLayout({ children }: { children: React.ReactNode }) {
  return <UnitsProvider choice={(await units()).choice}>{children}</UnitsProvider>;
}
