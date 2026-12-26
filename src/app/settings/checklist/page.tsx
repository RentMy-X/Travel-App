import SaveButton from "@/components/SaveButton";
import { saveCheckTemplate } from "@/app/actions";
import { sql } from "@/lib/db";
import { me } from "@/lib/riders";

export default async function ChecklistSettings() {
  const rows = await sql<{ id: number; text: string; modes: string[]; active: boolean }[]>`select * from travel.check_templates where rider_id = ${await me()} order by sort, id`;
  return (
    <>
      <p className="muted">Pre-departure checks. Modes: air, car, motorcycle, moto_support (comma separated). Empty means every trip.</p>
      {[...rows, null].map((r) => (
        <form key={r?.id ?? "new"} action={saveCheckTemplate} className={`card space-y-2 ${r && !r.active ? "opacity-60" : ""}`}>
          <input type="hidden" name="id" value={r?.id ?? ""} />
          <input name="text" className="input" defaultValue={r?.text} placeholder="New check" />
          <div className="flex items-center gap-2">
            <input name="modes" className="input-sm flex-1" defaultValue={r?.modes.join(", ")} placeholder="modes" />
            {r && <select name="active" className="input-sm" defaultValue={r.active ? "on" : "off"}><option value="on">On</option><option value="off">Off</option></select>}
            <SaveButton label={r ? "Save" : "Add"} />
          </div>
        </form>
      ))}
    </>
  );
}
