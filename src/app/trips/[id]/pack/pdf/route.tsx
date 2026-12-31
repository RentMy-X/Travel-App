import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { eachDay, fmtDay, fmtRange, fmtRangeDays, isUndated, today } from "@/lib/dates";
import { owns } from "@/lib/own";
import { columns, printable, type PrintGroup } from "@/lib/packingPrint";
import { tripTitles } from "@/lib/title";
import { daysAway, hasSupport, laundryDays, syncList, tripItems } from "@/lib/trips";
import { tripWithWeather } from "@/lib/tripview";
import type { TripItem } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ORANGE = "#c2410c", INK = "#111111", MUTED = "#5c5f62", LINE = "#d9d9d9";
const st = StyleSheet.create({
  page: { paddingTop: 36, paddingHorizontal: 40, paddingBottom: 48, fontSize: 11, fontFamily: "Helvetica", color: INK },
  side: { fontSize: 14, fontFamily: "Helvetica-Bold", marginBottom: 8 },
  group: { fontSize: 12, fontFamily: "Helvetica-Bold", color: ORANGE, paddingBottom: 3, borderBottomWidth: 0.7, borderBottomColor: LINE, marginBottom: 3 },
  item: { flexDirection: "row", gap: 8, paddingVertical: 3.5 },
  box: { width: 11, height: 11, borderWidth: 1, borderColor: INK, borderRadius: 2, marginTop: 0.5 },
  small: { fontSize: 8.5, color: MUTED, marginTop: 1 },
});

function Row({ i }: { i: TripItem }) {
  const note = [i.important && !i.other_carries && "Important Item", i.shared && (i.other_carries ? "Someone else carries it" : "Shared, you carry it")].filter(Boolean).join(". ");
  return (
    <View style={st.item} wrap={false}>
      {/* What is ticked in the app is ticked on paper too, so half-packed lists can be finished by hand. */}
      {i.other_carries ? <View style={{ width: 11 }} /> : <View style={st.box}>{i.packed && <Text style={{ fontSize: 9, lineHeight: 1, fontFamily: "Helvetica-Bold", textAlign: "center" }}>X</Text>}</View>}
      <View style={{ flex: 1 }}>
        <Text>{Number(i.qty) > 1 ? `${Number(i.qty)} × ` : ""}{printable(i.name)}</Text>
        {note ? <Text style={st.small}>{note}</Text> : null}
      </View>
    </View>
  );
}

/** Only the packing list of a trip, to print on A4 and tick off by hand (Jesse, Dec 30). The trip summary PDF is another one: ../../pdf. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!(await owns("trips", id))) return new Response("Trip not found", { status: 404 });
  const t = await tripWithWeather(+id);
  if (!t) return new Response("Trip not found", { status: 404 });
  const { trip, legs, stays, weather } = t;
  await syncList(trip, legs, stays);
  const items = await tripItems(+id);
  const start = trip.start_date, end = trip.end_date, undated = isUndated(start);
  const title = printable(tripTitles(trip.name, trip.direction, legs).title);
  const noWeather = trip.status !== "reviewed" && !undated && eachDay(start, end).some((d) => d >= today() && !weather.some((w) => w.day === d && w.tmin != null));

  const laundry = await laundryDays(), washing = !undated && daysAway(trip) > laundry && items.some((i) => i.source === "clothing");

  const groupsOf = (l: TripItem[]): PrintGroup[] => [...new Set(l.map((i) => i.category))].map((c) => ({ title: c, items: l.filter((i) => i.category === c) }));
  const sides = hasSupport(trip, legs)
    ? [{ title: "On the bike", items: items.filter((i) => i.location === "bike") }, { title: "In the vehicle", items: items.filter((i) => i.location !== "bike") }].filter((s) => s.items.length)
    : [{ title: "", items }];

  // How high a column can be: an A4 page less its edges, the title, and the lines above the columns.
  const page = 745, side = sides[0].title ? 25 : 0, top = 75 + (noWeather || undated ? 28 : 0) + (washing ? 28 : 0);

  const buf = await renderToBuffer(
    <Document title={`Packing list, ${title}`}>
      <Page size="A4" style={st.page}>
        <Text style={{ fontSize: 20, fontFamily: "Helvetica-Bold" }}>Packing list</Text>
        <Text style={{ fontSize: 12, marginTop: 3 }}>{title}</Text>
        <Text style={{ color: MUTED, marginTop: 2, marginBottom: 14 }}>{undated ? fmtRangeDays(start, end) : fmtRange(start, end)}</Text>
        {(noWeather || undated) && <Text style={{ marginBottom: 12 }}>{undated ? "Clothing is not on this list yet: it follows the weather, so it appears once the trip has dates." : "The weather could not be loaded for every day, so warm and rain clothes may be missing."}</Text>}
        {washing && <Text style={{ marginBottom: 12 }}>Clothing is enough for {laundry} days, because you wash your clothes every {laundry} days.</Text>}
        {items.length === 0 && <Text>There is nothing on this list yet.</Text>}
        {/* Two columns stay together on a page, with their heading: what doesn't fit goes to the next page as a whole. */}
        {sides.flatMap((s, x) => columns(groupsOf(s.items), page - side - (x ? 0 : top), page - side).map((pair, n) => (
          <View key={`${s.title}${n}`} wrap={false}>
            {s.title ? <Text style={st.side}>{s.title}{n ? ", continued" : ""}</Text> : null}
            <View style={{ flexDirection: "row", gap: 28 }}>
              {pair.map((col, k) => (
                <View key={k} style={{ flex: 1 }}>
                  {col.map((g, j) => (
                    <View key={j} style={{ marginBottom: 12 }}>
                      <Text style={st.group}>{printable(g.title)}</Text>
                      {g.items.map((i) => <Row key={i.id} i={i} />)}
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </View>
        )))}
        <Text fixed style={{ position: "absolute", bottom: 20, left: 40, right: 40, fontSize: 8, color: MUTED }}
          render={({ pageNumber, totalPages }) => `A starting point: you are responsible for what you pack. Riding gear is not on it. Made ${fmtDay(today(), { day: "numeric", month: "short", year: "numeric" })}${totalPages > 1 ? `, page ${pageNumber} of ${totalPages}` : ""}`} />
      </Page>
    </Document>,
  );
  const file = `Packing list ${title.replace(/[^\w\- ]+/g, "").trim() || "trip"}.pdf`;
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${file}"` } });
}
