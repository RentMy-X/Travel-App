"use client";

import Icon from "./Icon";

const ID = "day-notes";

/** The heading above what is good to know about the day (Jesse, Dec 31). */
export const NotesHeading = () => <h2 id={ID} tabIndex={-1} className="h2 pt-2 outline-none">Notes about this day:</h2>;

/** Under the map: goes down to that heading. A button, so that the phone's back button still leaves the day in one go. */
export default function NotesLink() {
  const go = () => {
    const el = document.getElementById(ID);
    if (!el) return;
    // The day's heading stays at the top of the screen and is one to three lines high.
    el.style.scrollMarginTop = `${(document.querySelector("header")?.getBoundingClientRect().bottom ?? 0) + 8}px`;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  return <button type="button" className="lnk gap-1.5" onClick={go}>Notes about this day<Icon name="next" size={16} className="rotate-90" /></button>;
}
