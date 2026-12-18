"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function Tabs({ base, tabs }: { base: string; tabs: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav className="sticky top-[53px] z-[999] border-b border-line bg-paper/95 backdrop-blur">
      <div className="mx-auto flex max-w-xl overflow-x-auto px-2">
        {tabs.map((t) => {
          const href = base + t.href;
          const on = t.href === "" ? path === base : path.startsWith(href);
          return (
            <Link key={t.href} href={href}
              className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium ${on ? "border-sea text-sea" : "border-transparent text-muted"}`}>
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
