"use client";

import { usePathname } from "next/navigation";
import { ScreenHead } from "./Screen";

const TITLES: Record<string, string> = {
  "/settings/clothing": "Clothing amounts", "/settings/packing": "Packing list", "/settings/checklist": "Checklist", "/settings/choices": "Activities and places to sleep",
  "/settings/skipped": "Skipped Refueling Points", "/settings/more": "More settings", "/settings/vehicle/new": "Add a vehicle",
};

export default function SettingsHead() {
  const path = usePathname();
  if (path === "/settings") return <ScreenHead title="Settings" />;
  return <ScreenHead back={path === "/settings/checklist" ? "/settings/more" : "/settings"} title={TITLES[path] ?? "Vehicle"} />;
}
