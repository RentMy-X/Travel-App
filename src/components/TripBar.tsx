"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "./Icon";

/** The bar at the bottom inside a trip: Route, Packing, Trip details. Screens one level deeper have only their back arrow. */
export default function TripBar({ id }: { id: string }) {
  const path = usePathname();
  const base = `/trips/${id}`;
  const tabs: [string, string, IconName, string[]][] = [
    ["Route", base, "route", [base, `${base}/today`]],
    ["Packing", `${base}/pack`, "bag", [`${base}/pack`]],
    ["Trip details", `${base}/details`, "info", [`${base}/details`]],
  ];
  if (!tabs.some(([, , , on]) => on.includes(path))) return null;
  return (
    <nav aria-label="Trip" className="fixed inset-x-0 bottom-0 z-[1001] border-t border-line bg-white pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-xl">
        {tabs.map(([label, href, icon, on]) => (
          <Link key={href} href={href} aria-current={on.includes(path) ? "page" : undefined}
            className={`flex flex-1 flex-col items-center gap-0.5 pt-2.5 pb-3 text-[13px] font-semibold ${on.includes(path) ? "text-sea-dark" : "text-muted"}`}>
            <Icon name={icon} size={24} />{label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
