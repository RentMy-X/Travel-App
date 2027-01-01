"use client";

import { useState } from "react";
import DoorForm from "./DoorForm";

/** What an invitation opens, in two steps, so that each fits on one screen: what the test asks and what others see, then the account. */
export default function JoinSteps({ token, children }: { token: string; children: React.ReactNode }) {
  const [next, setNext] = useState(false);
  const go = (n: boolean) => { setNext(n); window.scrollTo(0, 0); };
  if (!next) return <>{children}<button type="button" className="btn w-full" onClick={() => go(true)}>Next</button></>;
  return (
    <>
      <p className="leading-snug">You only create your account once.</p>
      <DoorForm way={{ on: "join", token }} button="Create my account"><button type="button" className="lnk self-center" onClick={() => go(false)}>Back</button></DoorForm>
    </>
  );
}
