"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isDoor } from "@/lib/paths";
import Icon from "./Icon";

/** The Beta test is on. When it is over: false takes the banner away on every screen. "Report a problem" stays in Settings and at the end of a trip or day. */
const BETA = true;

/** The green banner at the top of every screen, also while scrolling (Jesse, Dec 28). Headings stay under it: --beta-h in globals.css. */
export default function BetaBar() {
  const path = usePathname();
  // Not before someone is in, and not on the screen for no signal, where the report can't open.
  if (!BETA || isDoor(path) || path === "/offline" || path.startsWith("/preview")) return null;
  return (
    <div id="beta-bar" className="sticky top-0 z-[1002] h-[var(--beta-h)] bg-[#15803d] text-white">
      <div className="mx-auto flex h-full max-w-xl items-center justify-between gap-3 px-5 text-[15px] font-bold whitespace-nowrap max-[359px]:text-[13px]">
        <span>You&apos;re a Beta tester</span>
        {path !== "/report" && (
          <Link href={`/report?from=${encodeURIComponent(path)}`} className="-mr-2 flex h-full items-center gap-1.5 px-2 underline underline-offset-4 active:opacity-80"><Icon name="flag" size={20} />Report a problem</Link>
        )}
      </div>
    </div>
  );
}
