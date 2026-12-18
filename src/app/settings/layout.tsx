import Header from "@/components/Header";
import Tabs from "@/components/Tabs";

export const dynamic = "force-dynamic";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header back="/" title="Settings" />
      <Tabs base="/settings" tabs={[
        { href: "", label: "Vehicles & lists" },
        { href: "/clothing", label: "Clothing rules" },
        { href: "/packing", label: "Packing list" },
        { href: "/checklist", label: "Checklist" },
      ]} />
      <main className="mx-auto max-w-xl space-y-4 px-4 py-4 pb-16">{children}</main>
    </>
  );
}
