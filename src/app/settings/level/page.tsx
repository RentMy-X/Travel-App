import LevelForm from "@/components/LevelForm";
import { riderLevel } from "@/lib/trips";

export default async function RidingLevel() {
  const { level, chosen } = await riderLevel();
  return <LevelForm level={level} chosen={chosen} />;
}
