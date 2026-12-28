import UnitsForm from "@/components/UnitsForm";
import { units } from "@/lib/myUnits";

export default async function UnitsPage() {
  return <UnitsForm now={(await units()).choice} />;
}
