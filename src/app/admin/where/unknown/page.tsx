import { notFound } from "next/navigation";
import { RowLink, Screen, ScreenHead } from "@/components/Screen";
import { isAdmin } from "@/lib/admin";
import { listPeople } from "@/lib/signups";

/** The riders whose country isn't known, when there is more than one. */
export default async function Unknown({ searchParams }: { searchParams: Promise<{ of?: string }> }) {
  if (!(await isAdmin())) notFound();
  const { of } = await searchParams, all = await listPeople();
  if (!all) notFound();
  const list = all.filter((p) => !p.country && (of === "signed-up" ? p.signedUp : p.joined));
  return (
    <>
      <ScreenHead back="/admin/where" title="Not known" sub="Choose the country of these riders" />
      <Screen>{list.length ? <section>{list.map((p) => <RowLink key={p.who} href={`/admin/where/${p.who}`} icon="user" title={p.name} sub={p.answer ?? "No answer on the sign-up form"} />)}</section> : <p>Every rider has a country.</p>}</Screen>
    </>
  );
}
