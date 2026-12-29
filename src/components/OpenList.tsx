"use client";

import { useLayoutEffect, useRef } from "react";
import Icon from "./Icon";

/** A list under a heading that opens and closes it. The number always shows. This phone remembers which lists were left open (`id`). */
export default function OpenList({ id, title, count, open = false, children }: { id: string; title: string; count: number; open?: boolean; children: React.ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null), key = `list:${id}`;
  useLayoutEffect(() => {
    try { const was = localStorage.getItem(key); if (was && box.current) box.current.open = was === "open"; } catch { /* private mode */ }
  }, [key]);
  return (
    <details ref={box} open={open} className="group" onToggle={(e) => { try { localStorage.setItem(key, e.currentTarget.open ? "open" : "closed"); } catch { /* private mode */ } }}>
      <summary className="row cursor-pointer list-none">
        <h2 className="h2 flex-1">{title} ({count})</h2>
        <Icon name="next" size={18} className="shrink-0 text-[#8a8d90] transition group-open:rotate-90" />
      </summary>
      <div className="pb-5">{children}</div>
    </details>
  );
}
