"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** "Report a problem" at the end of a screen; the report then says which screen it was. */
export default function ReportLink() {
  return <Link href={`/report?from=${encodeURIComponent(usePathname())}`} className="lnk">Report a problem</Link>;
}
