"use client";

import { useEffect, useRef } from "react";
import Icon from "./Icon";

/** Around the item that was just added: says where it is and brings it into view (Jesse, Dec 30: could not find what was added). */
export default function Saved({ under, children }: { /** The heading it stands under. */ under: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ block: "center" }); }, []);
  return (
    <div ref={box} role="status" className="my-1 rounded-[14px] bg-sun-light px-3.5 pt-2.5">
      <p className="flex items-center gap-2 text-[15px] font-semibold"><Icon name="check" size={18} />Added here, under {under}. Tap it to change it.</p>
      {children}
    </div>
  );
}
