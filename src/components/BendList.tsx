"use client";

import { createContext, useContext, useState } from "react";
import { saveGravelList, saveTwistyList } from "@/app/actions";

/** Rows that only show when the rider wants them: about twisty road, and about gravel. */
export type Fold = "bends" | "gravel";
type Shown = Record<Fold, boolean>;
const Folds = createContext<{ on: Shown; flip: (f: Fold) => void }>({ on: { bends: false, gravel: false }, flip: () => {} });
const SAVE = { bends: saveTwistyList, gravel: saveGravelList };
const WHAT = { bends: "where the twisty road is", gravel: "where the gravel road is" };

/** The day's list of stops. Its rows about twisty road and gravel (StopRow `fold`) only show when the rider wants them (Jesse, Dec 27). */
export function BendList({ show, children }: { show: Shown; children: React.ReactNode }) {
  const [on, setOn] = useState(show);
  // Changes at once, also without signal; then it is only not remembered for the other days.
  const flip = (f: Fold) => { setOn({ ...on, [f]: !on[f] }); SAVE[f](!on[f]).catch(() => {}); };
  return <Folds.Provider value={{ on, flip }}><ol className="group/list" data-bends={on.bends ? "on" : "off"} data-gravel={on.gravel ? "on" : "off"}>{children}</ol></Folds.Provider>;
}

export function FoldButton({ of }: { of: Fold }) {
  const { on, flip } = useContext(Folds);
  return <button type="button" className="lnk -mt-1 shrink-0 px-2" aria-expanded={on[of]} aria-label={`${on[of] ? "Hide" : "Show"} ${WHAT[of]}`} onClick={() => flip(of)}>{on[of] ? "Hide" : "Show"}</button>;
}
