"use client";

import { useMemo } from "react";
import { useRouter as useNextRouter } from "next/navigation";
import { going } from "./working";

/** Next's router, which also shows the rider that the next screen is on its way. Use this one, not Next's own. */
export function useRouter() {
  const r = useNextRouter();
  return useMemo(() => ({
    ...r,
    push: (href: string) => { going(href); r.push(href); },
    replace: (href: string) => { going(href); r.replace(href); },
  }), [r]);
}
