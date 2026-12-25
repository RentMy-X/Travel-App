import { Screen } from "@/components/Screen";
import SettingsHead from "@/components/SettingsHead";

export const dynamic = "force-dynamic";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <><SettingsHead /><Screen>{children}</Screen></>;
}
