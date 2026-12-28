"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import { METRIC, readUnits, type UnitChoice, unitsFor, unitsKey } from "@/lib/units";

const Chosen = createContext<UnitChoice | null>(null);
const KEY = "units";

/** Around every screen of a rider: tells what is drawn in the browser which units they chose. */
export default function UnitsProvider({ choice: { dist, temp }, children }: { choice: UnitChoice; children: React.ReactNode }) {
  const value = useMemo(() => ({ dist, temp }), [dist, temp]);
  useEffect(() => { try { localStorage.setItem(KEY, unitsKey(value)); } catch { /* private mode */ } }, [value]);
  return <Chosen.Provider value={value}>{children}</Chosen.Provider>;
}

/** For "Add a tip", which is part of every page and also opens without signal: what this phone last knew. Only on screens that open with a tap. */
function remembered(): UnitChoice {
  try { return typeof window === "undefined" ? METRIC : readUnits(localStorage.getItem(KEY)); } catch { return METRIC; }
}
export function useUnits() {
  const c = useContext(Chosen) ?? remembered(), { dist, temp } = c;
  return useMemo(() => unitsFor({ dist, temp }), [dist, temp]);
}
