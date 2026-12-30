"use client";

import { useState } from "react";
import { chooseCountry } from "@/app/accountActions";
import { useRouter } from "@/lib/useGo";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import Icon from "./Icon";
import { Busy } from "./Spinner";

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Five countries at most, so that it all stays on one screen; the rest by typing. */
export default function CountryPicker({ who, current, near, all }: { who: string; current: string | null; near: string[]; all: [string, string][] }) {
  const [typed, setTyped] = useState(""), [code, setCode] = useState(current), [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork(), router = useRouter();
  const q = plain(typed.trim()), first = [...new Set([...(current ? [current] : []), ...near])];
  const shown = (q ? all.filter(([, n]) => plain(n).includes(q)).sort((a, b) => Number(plain(b[1]).startsWith(q)) - Number(plain(a[1]).startsWith(q))) : first.map((c) => all.find(([x]) => x === c)!)).slice(0, 5);
  const save = () => work(async () => { setError(null); const r = await chooseCountry(who, code!); if (r.error) setError(r.error); else router.push("/admin/where"); });
  return (
    <>
      <input type="search" aria-label="Search for a country" placeholder="Search for a country" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className="input" />
      <div role="radiogroup" aria-label="Country">
        {shown.map(([c, n]) => <button key={c} type="button" role="radio" aria-checked={code === c} onClick={() => setCode(c)} className="row w-full text-left"><span className="flex-1 text-[17px] font-semibold">{n}</span>{code === c && <Icon name="check" size={24} className="text-sea-dark" />}</button>)}
        {!shown.length && <p className="text-muted">No country with that name.</p>}
      </div>
      <Problem>{error}</Problem>
      <button type="button" className="btn w-full" disabled={pending || !code || code === current} onClick={save}>{pending ? <Busy>Saving</Busy> : code && code !== current ? `Save ${all.find(([c]) => c === code)?.[1]}` : "Save"}</button>
      <p className="text-[15px] leading-snug text-muted">Your choice always wins over what the app worked out.</p>
    </>
  );
}
