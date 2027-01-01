"use client";

import { usePathname } from "next/navigation";
import { ASK_SLEEPING } from "@/lib/sleeping";
import { StepScreenHead as ScreenHead } from "./Steps";

const TITLES: Record<string, string> = {
  "/settings/clothing": "Washing clothes", "/settings/packing": "Packing list", "/settings/packing/default": "Default list", "/settings/checklist": "Checklist", "/settings/choices": ASK_SLEEPING ? "Activities and places to sleep" : "Activities",
  "/settings/skipped": "Skipped Refueling Points", "/settings/more": "More settings", "/settings/more/hours": "Riding hours a day", "/settings/more/day": "General daily limit", "/settings/more/trips": "Air and car trips", "/settings/account": "Your account", "/settings/level": "Riding level", "/settings/units": "Units",
};

/** `allModes`: air and car trips are switched on, so a vehicle can also be a car. */
export default function SettingsHead({ allModes }: { allModes: boolean }) {
  const path = usePathname();
  if (path === "/settings") return <ScreenHead title="My Settings" right={<span className="tag">Beta</span>} />;
  // Screens for one item or clothing amount go back to their list.
  const sub = path.match(/^\/settings\/(packing\/default|packing\/item|clothing)\/([^/]+)$/);
  if (sub) {
    const isNew = sub[2] === "new", c = sub[1] === "clothing", def = sub[1] === "packing/default";
    return <ScreenHead back={def ? "/settings/packing/default" : isNew ? "/settings/packing" : `/settings/packing?at=${c ? "c" : "i"}${sub[2]}`} title={isNew ? "Add an item" : "Change an item"} sub={def ? "Default list" : "Packing list"} />;
  }
  if (path === "/settings/packing/default" || path === "/settings/clothing") return <ScreenHead back={path === "/settings/clothing" ? "/settings/packing" : "/admin"} title={TITLES[path]} />;
  return <ScreenHead back={["/settings/checklist", "/settings/more/day", "/settings/more/trips"].includes(path) ? "/settings/more" : "/settings"} title={TITLES[path] ?? `${path === "/settings/vehicle/new" ? "Add a " : ""}${allModes ? "vehicle" : "motorcycle"}`.replace(/^./, (c) => c.toUpperCase())} />;
}
