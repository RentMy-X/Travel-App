"use client";

import { useState } from "react";
import { mailto } from "@/lib/mailto";
import Icon from "./Icon";

const MOST = 1500;
/** "Android 16", "iPhone 19.1" or "Computer". */
function phone(): string {
  const ua = navigator.userAgent;
  const a = ua.match(/Android [\d.]+/)?.[0], i = ua.match(/iPhone OS ([\d_]+)/)?.[1];
  return a ?? (i ? `iPhone ${i.replace(/_/g, ".")}` : "Computer");
}

/** `screen`: the address the rider came from. `to`: the number for wa.me, null when there is none. `email`: for riders without WhatsApp. */
export default function ReportForm({ screen, to, email }: { screen: string | null; to: string | null; email: string }) {
  const [text, setText] = useState("");
  const send = (by: "wa" | "mail") => {
    const about = [screen && `Screen: ${screen}`, `Phone: ${phone()}`].filter(Boolean).join("\n");
    const title = "Problem in the trip app";
    location.href = by === "mail" ? mailto(email, title, [text.trim(), about].join("\n\n")) : `https://wa.me/${to}?text=${encodeURIComponent([title, text.trim(), about].join("\n\n"))}`;
  };
  return (
    <>
      <label htmlFor="problem" className="block text-[17px] leading-snug font-semibold">What went wrong, and what did you expect?</label>
      <textarea id="problem" className="input min-h-[150px] !border-[#b9bcbe] !text-[17px]" maxLength={MOST} value={text} onChange={(e) => setText(e.target.value)} />
      <p className="text-[15px] leading-snug text-muted">{screen ? "The screen you were on and your type of phone are added to the message." : "Your type of phone is added to the message."} You see it all before you send it.</p>
      {to && <button type="button" className="btn w-full" disabled={!text.trim()} onClick={() => send("wa")}><Icon name="nav" size={20} />Continue in WhatsApp</button>}
      <button type="button" className={to ? "btn-ghost w-full !border-[#b9bcbe] !text-[17px]" : "btn w-full"} disabled={!text.trim()} onClick={() => send("mail")}><Icon name="send" size={20} />Continue by email</button>
      <p className="text-[15px] leading-snug text-muted">A screenshot helps a lot. You can add it to the message.</p>
    </>
  );
}
