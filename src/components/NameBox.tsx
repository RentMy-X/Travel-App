"use client";

import { useLayoutEffect, useRef } from "react";

/** The name of an item. A long one goes on to a next line, so that all of it stays in sight (Jesse, Dec 31). */
export default function NameBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const b = box.current; if (b) { b.style.height = "auto"; b.style.height = `${b.scrollHeight + 2}px`; } }, [value]);
  return (
    <label className="block"><span className="h2 mb-1.5 block">What is it?</span>
      <textarea ref={box} rows={1} className="input block resize-none overflow-hidden !text-[17px] !leading-snug" value={value} maxLength={80} enterKeyHint="done"
        onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, " "))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} /></label>
  );
}
