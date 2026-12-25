"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";

/** The three dots on a trip's card, with the things that are rarely needed. */
export default function TripMenu({ name, children }: { name: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={box} className="absolute top-1.5 right-1.5">
      <button type="button" aria-label={`More for ${name}`} aria-expanded={open} className="flex size-11 items-center justify-center rounded-xl active:bg-sand" onClick={() => setOpen(!open)}><Icon name="more" size={24} /></button>
      {open && <div className="absolute top-11 right-0 z-10 flex min-w-44 flex-col items-start rounded-[14px] border border-line bg-white px-4 py-1.5 shadow-lg">{children}</div>}
    </div>
  );
}
