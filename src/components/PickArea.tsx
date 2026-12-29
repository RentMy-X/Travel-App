"use client";

import { createContext, useContext, type ReactNode } from "react";

type At = { lat: number; lon: number };
/** Where "Pick it on the map" opens (Jesse, Dec 28: it opened on South Africa for a ride in California): this ride's road, or the places chosen so far. */
export type Area = { line?: [number, number][]; places?: (At | null | undefined)[] };

const Ctx = createContext<Area>({});
export const usePickArea = () => useContext(Ctx);
export default function PickArea({ line, places, children }: Area & { children: ReactNode }) {
  return <Ctx.Provider value={{ line, places }}>{children}</Ctx.Provider>;
}
