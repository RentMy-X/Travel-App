import { notFound } from "next/navigation";
import ConnectForm from "@/components/ConnectForm";
import { Screen, ScreenHead } from "@/components/Screen";
import { isAdmin } from "@/lib/admin";
import { formLink } from "@/lib/signups";

export default async function Connect() {
  if (!(await isAdmin())) notFound();
  const link = await formLink();
  if (!link) notFound();
  return <><ScreenHead back="/admin/signups" title="Connect the form" sub="Once, on a computer" /><Screen><ConnectForm again={!!link.seen} /></Screen></>;
}
