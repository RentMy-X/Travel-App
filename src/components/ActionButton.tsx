"use client";

import { Busy } from "./Spinner";
import { askConfirm } from "./Confirm";

import { useWork } from "@/lib/useWork";

/** A button that runs a server action, with an optional confirm prompt. */
export default function ActionButton({
  action, children, className = "btn-ghost btn-small", confirmText, confirmTitle, confirmSub, confirmNote, pendingText = "Working…",
}: {
  action: () => Promise<unknown>; children: React.ReactNode; className?: string; confirmText?: string; confirmTitle?: string; confirmSub?: string; confirmNote?: string; pendingText?: string;
}) {
  const [pending, start] = useWork();
  return (
    <button type="button" className={className} disabled={pending}
      onClick={async () => { if (confirmText && !(await askConfirm({ title: confirmTitle, sub: confirmSub, question: confirmText, note: confirmNote, danger: true }))) return; start(async () => { await action(); }); }}>
      {pending ? <Busy>{pendingText}</Busy> : children}
    </button>
  );
}
