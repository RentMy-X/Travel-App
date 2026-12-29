"use client";

import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import { ScreenHead } from "./Screen";
import { Busy } from "./Spinner";

/**
 * A form in short steps under a heading that the page itself draws (Jesse, Dec 29: what the app asks fits on one screen).
 * The form says through useStepHead what the heading shows and where its back arrow goes; without it the heading is the page's own.
 */
type Over = { title?: string; sub?: string; onBack?: () => void; right?: React.ReactNode };
const SetHead = createContext<(o: Over | null) => void>(() => {});
const Head = createContext<Over | null>(null);

export function Stepped({ children }: { children: React.ReactNode }) {
  const [over, set] = useState<Over | null>(null);
  return <SetHead.Provider value={set}><Head.Provider value={over}>{children}</Head.Provider></SetHead.Provider>;
}

export function StepScreenHead(p: Parameters<typeof ScreenHead>[0]) {
  const o = useContext(Head);
  return <ScreenHead {...p} title={o?.title ?? p.title} sub={o?.sub ?? p.sub} right={o?.right ?? p.right} {...(o?.onBack ? { onBack: o.onBack, back: undefined } : {})} />;
}

export function useStepHead({ title, sub, onBack, right }: Over) {
  const set = useContext(SetHead), back = useRef(onBack), has = !!onBack;
  useLayoutEffect(() => { back.current = onBack; });
  useLayoutEffect(() => { set({ title, sub, right, onBack: has ? () => back.current?.() : undefined }); }, [set, title, sub, right, has]);
  useLayoutEffect(() => () => set(null), [set]);
}

/** Which step a form is on. Every step starts at its top; going back is not possible while something is being saved. */
export function useSteps(count: number, { pending, right, sub }: { pending?: boolean; right?: React.ReactNode; sub?: string } = {}) {
  const [step, setStep] = useState(0);
  const go = (n: number) => { setStep(n); window.scrollTo(0, 0); };
  useStepHead({ sub: count > 1 ? `Step ${step + 1} of ${count}` : sub, right: step ? undefined : right, onBack: step ? () => { if (!pending) go(step - 1); } : undefined });
  return { step, go, last: step === count - 1 };
}

/**
 * The buttons under a step. `keep`: something that exists already, which can be saved from every step.
 * They sit in a form: Next and the last button submit it, and the form decides what that does.
 */
export function StepButtons({ last, label, pending, disabled, keep, tone = "btn" }: { last: boolean; label: string; pending: boolean; disabled?: boolean; keep?: () => void; tone?: string }) {
  return (
    <div className="flex gap-2.5">
      {!last && keep && <button type="button" className="btn-ghost flex-1" disabled={pending || disabled} onClick={keep}>{pending ? <Busy>Saving…</Busy> : "Save and close"}</button>}
      <button className={`${last ? tone : "btn"} flex-1`} disabled={pending || disabled}>{last ? pending ? <Busy>Saving…</Busy> : label : "Next"}</button>
    </div>
  );
}
