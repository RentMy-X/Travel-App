import { notFound } from "next/navigation";
import { setRuleActive } from "@/app/actions";
import ClothingForm from "@/components/ClothingForm";
import RemoveButton from "@/components/RemoveButton";
import { sql } from "@/lib/db";
import { options } from "@/lib/trips";
import type { ClothingRule } from "@/lib/types";
import { me } from "@/lib/riders";

export default async function ClothingItem({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [r] = /^\d+$/.test(id) ? await sql<ClothingRule[]>`select * from travel.clothing_rules where id = ${id} and rider_id = ${await me()}` : [];
  if (!r && id !== "new") notFound();
  return (
    <>
      <ClothingForm rule={r ?? null} activities={await options("activity")} />
      {r?.active && <RemoveButton action={setRuleActive.bind(null, r.id, false)} back="/settings/clothing" title={r.name} question="Take it off your clothing?" note="It is no longer packed on any trip that isn't packed yet. You can put it back.">Remove this clothing item</RemoveButton>}
    </>
  );
}
