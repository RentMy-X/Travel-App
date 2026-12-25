"use client";

import { useEffect } from "react";
import { useFormStatus } from "react-dom";
import { nudge } from "./Nudge";
import { Busy } from "./Spinner";

export default function SaveButton({ label = "Save" }: { label?: string }) {
  const { pending } = useFormStatus();
  // The page after the save (or the screen it goes to) isn't always drawn by itself, see Nudge.
  useEffect(() => { if (pending) nudge(); }, [pending]);
  return <button className="btn btn-small" disabled={pending}>{pending ? <Busy>Saving</Busy> : label}</button>;
}
