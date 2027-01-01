import { notFound } from "next/navigation";
import InviteForm from "@/components/InviteForm";
import { Screen, ScreenHead } from "@/components/Screen";
import { isAdmin } from "@/lib/admin";
import { COUNTRIES } from "@/lib/country";
import { offerFull } from "@/lib/signups";

export default async function Invite() {
  if (!(await isAdmin())) notFound();
  const full = await offerFull();
  return <><ScreenHead back="/admin" title="Invite a rider" sub="Admin page" /><Screen><InviteForm countries={full.za !== full.other ? COUNTRIES.map((c): [string, string] => [c.code, c.name]).sort((a, b) => a[1].localeCompare(b[1])) : null} /></Screen></>;
}
