import { listEntries } from "@/lib/packingImport";
import { sheetOf } from "@/lib/packingFile";
import { writeXlsx } from "@/lib/sheet";
import { today } from "@/lib/dates";

export const dynamic = "force-dynamic";

/** The rider's packing list as an Excel file, to change many items at once (Jesse, Dec 31). It comes back through importList. */
export async function GET() {
  const l = await listEntries(), { columns, rows, help } = sheetOf(l.entries, l);
  return new Response(new Uint8Array(writeXlsx("Packing list", columns, rows, help)), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="Packing list ${today()}.xlsx"`, "Cache-Control": "no-store" },
  });
}
