"use client";

import { useFormStatus } from "react-dom";

export default function SaveButton({ label = "Save" }: { label?: string }) {
  const { pending } = useFormStatus();
  return <button className="btn btn-small" disabled={pending}>{pending ? "…" : label}</button>;
}
