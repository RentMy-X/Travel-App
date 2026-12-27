"use client";

import { createContext, useContext, useState } from "react";
import { saveTwistyList } from "@/app/actions";

const Bends = createContext({ on: false, flip: () => {} });

/** The day's list of stops. Its rows about twisty road (StopRow `bend`) only show when the rider wants them (Jesse, Dec 27). */
export function BendList({ show, children }: { show: boolean; children: React.ReactNode }) {
  const [on, setOn] = useState(show);
  // Changes at once, also without signal; then it is only not remembered for the other days.
  const flip = () => { setOn(!on); saveTwistyList(!on).catch(() => {}); };
  return <Bends.Provider value={{ on, flip }}><ol className="group/bends" data-bends={on ? "on" : "off"}>{children}</ol></Bends.Provider>;
}

export function BendButton() {
  const { on, flip } = useContext(Bends);
  return <button type="button" className="lnk -mt-1 shrink-0 px-2" aria-expanded={on} aria-label={`${on ? "Hide" : "Show"} where the twisty road is`} onClick={flip}>{on ? "Hide" : "Show"}</button>;
}
