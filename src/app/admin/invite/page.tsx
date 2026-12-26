import { notFound } from "next/navigation";
import InviteForm from "@/components/InviteForm";
import { Screen, ScreenHead } from "@/components/Screen";
import { isAdmin } from "@/lib/admin";

export default async function Invite() {
  if (!(await isAdmin())) notFound();
  return <><ScreenHead back="/admin" title="Invite a rider" sub="Admin page" /><Screen><InviteForm /></Screen></>;
}
