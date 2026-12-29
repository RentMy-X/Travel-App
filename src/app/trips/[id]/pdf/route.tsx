import { Document, Image, Page, Polyline, Circle, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { sql } from "@/lib/db";
import { owns } from "@/lib/own";
import { countPdf } from "@/lib/riders";
import { borderCountries, crossings } from "@/lib/borders";
import { ferryName } from "@/lib/ferry";
import { tripWithWeather } from "@/lib/tripview";
import { ridingLevels, vehicles } from "@/lib/trips";
import { daysBetween, eachDay, fmtDay, fmtRange, fmtRangeDays, isUndated, iso, today, tripDay } from "@/lib/dates";
import { rideClock } from "@/lib/hours";
import { gravelKm, gravelText, partText, SURFACE_CREDIT, SURFACE_NOTE, unknownKm, shorterText } from "@/lib/gravel";
import { hoursText, paceKm, slowBorder, twistyCut } from "@/lib/limits";
import { viaText } from "@/lib/visits";
import { checkWind, windDue, windFresh, windText, type WindResult } from "@/lib/wind";
import { staticMap, type StaticMap } from "@/lib/pdfmap";
import { geoapifyKey } from "@/lib/geoapify";
import { tripTitles } from "@/lib/title";
import type { FuelStop, WeatherDay } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const ORANGE = "#ea580c", INK = "#111111", MUTED = "#5c5f62", LINE = "#e5e5e5";
const st = StyleSheet.create({
  page: { padding: 32, fontSize: 9, fontFamily: "Helvetica", color: INK },
  h1: { fontSize: 18, fontFamily: "Helvetica-Bold" },
  h2: { fontSize: 12, fontFamily: "Helvetica-Bold", marginTop: 12, marginBottom: 6, color: ORANGE },
  muted: { color: MUTED },
  bold: { fontFamily: "Helvetica-Bold" },
  day: { flexDirection: "row", gap: 10, borderTopWidth: 1, borderTopColor: LINE, paddingVertical: 8 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINE, paddingVertical: 2 },
  credit: { position: "absolute", right: 2, bottom: 1, fontSize: 5, color: MUTED, backgroundColor: "#ffffffcc", paddingHorizontal: 1 },
});

import { restTitle, stopName } from "@/lib/tripSteps";
import { units } from "@/lib/myUnits";
import type { Units } from "@/lib/units";

const short = (n: string) => n.split(",")[0];
const thin = (line: [number, number][], max = 400) => line.filter((_, i) => i % Math.ceil(line.length / max) === 0 || i === line.length - 1);

function MapBox({ m, w, h, lines, dots, labels = [] }: { m: StaticMap | null; w: number; h: number; lines: [number, number][][]; dots: { p: [number, number]; c: string }[]; labels?: { p: [number, number]; t: string }[] }) {
  if (!m) return <View style={{ width: w, height: h, backgroundColor: "#f4f4f4" }} />;
  return (
    <View style={{ width: w, height: h, overflow: "hidden", position: "relative", backgroundColor: "#f4f4f4", borderWidth: 0.5, borderColor: LINE }}>
      {m.tiles.map((t, i) => (
        <Image key={i} src={t.src} style={{ position: "absolute", left: t.x, top: t.y, width: t.size, height: t.size }} />
      ))}
      <Svg width={w} height={h} style={{ position: "absolute", left: 0, top: 0 }}>
        {lines.map((l, i) => (
          <Polyline key={i} points={l.map(([a, b]) => m.project(a, b).join(",")).join(" ")} stroke={ORANGE} strokeWidth={2} fill="none" />
        ))}
        {dots.map((d, i) => {
          const [x, y] = m.project(d.p[0], d.p[1]);
          return <Circle key={i} cx={x} cy={y} r={2.5} fill={d.c} stroke="#ffffff" strokeWidth={0.8} />;
        })}
      </Svg>
      {labels.map((l, i) => {
        const [x, y] = m.project(l.p[0], l.p[1]);
        return <Text key={i} style={{ position: "absolute", left: x + 4, top: y - 4, fontSize: 6.5, fontFamily: "Helvetica-Bold", backgroundColor: "#ffffffcc", paddingHorizontal: 1 }}>{l.t}</Text>;
      })}
      <Text style={st.credit}>{geoapifyKey() ? "© OpenStreetMap contributors · Geoapify" : "© OpenStreetMap"}</Text>
    </View>
  );
}

function weatherText(w: WeatherDay | undefined, u: Units): string {
  if (!w) return "Weather: not available yet.";
  const parts = [
    w.tmin != null && w.tmax != null ? u.temps(Math.round(w.tmin), Math.round(w.tmax), "–", true) : null,
    w.rain_chance != null ? `rain chance ${Math.round(w.rain_chance)}%` : null,
    w.precip_mm != null ? u.rain(Math.round(w.precip_mm * 10) / 10) : null,
    w.wind_ms != null ? `wind ${u.speed(Math.round(w.wind_ms * 3.6))}` : null,
  ].filter(Boolean);
  return `${w.source === "seasonal" ? "Typical weather (past years)" : "Forecast"} for ${short(w.place)}: ${parts.join(", ")}.`;
}

function stopLine(s: FuelStop, u: Units): string {
  return `${u.choice.dist === "mi" ? "mile" : "km"} ${u.n(Math.round(s.km))}: ${stopName(s.name, u)}${s.warn ? ` (${u.say(s.warn)})` : s.long_km ? ` (fill up: your next fuel is ${u.d(s.long_km)} further)` : ""}`;
}

async function safeMap(pts: [number, number][], w: number, h: number, withTiles = true): Promise<StaticMap | null> {
  if (pts.length < 1) return null;
  try {
    return await staticMap(pts, w, h, withTiles);
  } catch { return null; }
}

function errorPage(id: string, msg: string): Response {
  const esc = msg.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!);
  return new Response(
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;padding:24px;max-width:600px">
<h2 style="color:#b42318">The trip summary PDF could not be made</h2><p>Reason: ${esc}</p>
<p>Try again in a minute. If it keeps failing, send Claude a screenshot of this page.</p><p><a href="/trips/${id}" style="color:#ea580c">Back to the trip</a></p></body>`,
    { status: 500, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!(await owns("trips", id))) return new Response("Trip not found", { status: 404 });
  try {
    return await makePdf(id, true);
  } catch (e) {
    console.error("PDF with maps failed", e);
    try {
      // Maybe a map image was the problem: make it again with plain map backgrounds.
      return await makePdf(id, false);
    } catch (e2) {
      console.error("PDF failed", e2);
      return errorPage(id, (e2 as Error)?.message ?? String(e2));
    }
  }
}

async function makePdf(id: string, withTiles: boolean): Promise<Response> {
  const u = await units();
  const t = await tripWithWeather(+id);
  if (!t) return new Response("Trip not found", { status: 404 });
  const { trip, legs, stays, weather, clothing } = t;
  const start = iso(trip.start_date), end = iso(trip.end_date);
  const { title, route: routeLine } = tripTitles(trip.name, trip.direction, legs);
  const bikes = await vehicles();
  const level = (await ridingLevels())(id);
  const bike = bikes.find((b) => b.id === legs.find((l) => l.mode === "motorcycle" || l.mode === "moto_support")?.vehicle_id);
  const road = legs.filter((l) => l.mode !== "air");
  const total = road.reduce((a, l) => a + (l.fuel?.route_km ?? 0), 0);
  const unplanned = road.filter((l) => !l.fuel).length;
  const wx = new Map(weather.map((w) => [w.day, w]));
  const borderOf = (l: (typeof legs)[number]) => (l.mode === "air" ? null : borderCountries(l.fuel?.line));
  // Headwind warnings for riding days in the next few days (saved check, or a new one if it's older than 3 hours).
  const winds = new Map<string, string[]>();
  for (const l of legs) {
    if (l.mode === "air" || !l.fuel?.line?.length || !windDue(l.day, today())) continue;
    let r = l.wind as WindResult | null;
    if (!windFresh(r, l)) {
      try { r = await checkWind(l); await sql`update travel.legs set wind = ${sql.json(r)} where id = ${l.id}`; } catch { r = null; }
    }
    if (r) winds.set(String(l.id), r.warnings.map((x) => windText(x, u)));
  }

  const lineOf = (l: (typeof legs)[number]): [number, number][] =>
    l.fuel?.line?.length ? thin(l.fuel.line) : [[l.from_place.lat, l.from_place.lon], [l.to_place.lat, l.to_place.lon]];
  const allLines = road.map(lineOf);
  const allPts = allLines.flat();
  const nightDots = stays.map((s) => ({ p: [s.place.lat, s.place.lon] as [number, number], c: INK }));

  const DW = 190, DH = 120;
  const overview = await safeMap(allPts, 531, 230, withTiles);
  const dayMaps = new Map<number, StaticMap | null>();
  await Promise.all(road.map(async (l) => dayMaps.set(l.id, await safeMap(lineOf(l), DW, DH, withTiles))));

  const days = eachDay(start, end);
  const doc = (
    <Document title={title}>
      <Page size="A4" style={st.page}>
        <Text style={st.h1}>{title}</Text>
        {routeLine ? <Text style={{ fontSize: 11, color: MUTED }}>{routeLine}</Text> : null}
        <Text style={{ fontSize: 11, marginTop: 2 }}>{isUndated(start) ? fmtRangeDays(start, end) : `${fmtRange(start, end)} · ${days.length} days`}</Text>
        <View style={{ marginTop: 8, gap: 2 }}>
          {bike && (
            <Text><Text style={st.bold}>Bike: </Text>{bike.name} · max {bike.max_day_km ? u.d(paceKm(bike.max_day_km, trip.pace, trip.own_km)) : `— ${u.unit}`} per day{trip.pace === "leisurely" ? " (leisurely pace)" : trip.pace === "own" ? " (own maximum)" : ""} · refuel every ~{u.d(bike.refuel_km)}, max {u.d(bike.max_km)}</Text>
          )}
          <Text><Text style={st.bold}>Total riding: </Text>{u.d(Math.round(total))} over {road.length} riding days{unplanned ? ` (${unplanned} day${unplanned > 1 ? "s" : ""} not planned yet)` : ""}</Text>
          <Text><Text style={st.bold}>Overnight stops: </Text>{stays.map((s) => `${short(s.place.name)} (${daysBetween(s.check_in, s.check_out)})`).join(", ") || "none"}</Text>
        </View>
        <View style={{ marginTop: 10 }}>
          <MapBox m={overview} w={531} h={230} lines={allLines} dots={[...(legs[0] ? [{ p: [legs[0].from_place.lat, legs[0].from_place.lon] as [number, number], c: INK }] : []), ...nightDots]}
            labels={[...new Map([legs[0]?.from_place, ...stays.map((s) => s.place)].filter(Boolean).map((p) => [p!.name, { p: [p!.lat, p!.lon] as [number, number], t: short(p!.name) }])).values()]} />
        </View>

        <Text style={st.h2}>Day by day</Text>
        {days.map((d) => {
          const rides = legs.filter((l) => l.day === d);
          const w = wx.get(d);
          if (!rides.length) {
            const here = stays.find((s) => s.check_in <= d && d < s.check_out);
            return (
              <View key={d} style={st.day} wrap={false}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={st.bold}>{tripDay(start, d)}: {restTitle(here?.place.name)}</Text>
                  {isUndated(d) ? null : <Text style={st.muted}>{weatherText(w, u)}</Text>}
                </View>
              </View>
            );
          }
          return rides.map((l) => {
            const f = l.fuel;
            return (
              <View key={l.id} style={st.day} wrap={false}>
                {l.mode !== "air" && (
                  <MapBox m={dayMaps.get(l.id) ?? null} w={DW} h={DH} lines={[lineOf(l)]}
                    dots={[
                      { p: [l.from_place.lat, l.from_place.lon], c: INK },
                      { p: [l.to_place.lat, l.to_place.lon], c: INK },
                      ...(f?.stops ?? []).map((s) => ({ p: [s.lat, s.lon] as [number, number], c: "#eab308" })),
                    ]} />
                )}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={st.bold}>{tripDay(start, d)}: {short(l.from_place.name)} to {short(l.to_place.name)}{f ? ` · ${u.d(f.route_km)}${l.mode !== "car" && f.line?.length ? `, about ${hoursText(rideClock(f, level).total)} of riding` : ""}` : ""}</Text>
                  {l.via.length > 0 && <Text style={st.muted}>via {l.via.map(viaText).join(", ")}</Text>}
                  {l.from_place.visit && <Text>Visiting: {viaText(l.from_place)}, before you leave.</Text>}
                  {f ? (
                    <>
                      <Text style={{ marginTop: 3 }}>{f.stops.length ? "Fuel stops:" : "No fuel stop needed."}</Text>
                      {f.start_long_km && <Text>  Leave with a full tank: your next fuel is {u.d(f.start_long_km)} further.</Text>}
                      {f.stops.map((s, i) => <Text key={i}>  {stopLine(s, u)}</Text>)}
                      {f.stops.length > 0 && <Text style={st.muted}>Last {u.d(Math.round(f.final_gap_km))} to {short(l.to_place.name)} after the last stop.</Text>}
                      {f.warnings.map((x, i) => <Text key={i} style={{ color: "#b42318" }}>{u.say(x)}</Text>)}
                    </>
                  ) : (
                    l.mode !== "air" && <Text style={{ color: "#b42318", marginTop: 3 }}>Not planned yet: open the Route planning tab to plan this day.</Text>
                  )}
                  {l.fuel?.ferry?.chosen === "ferry" && <Text>Ferry{ferryName(l.fuel.ferry.text) ? ` (${ferryName(l.fuel.ferry.text)})` : ""}: about {u.d(l.fuel.ferry.sea_km)} at sea, {l.fuel.ferry.sail_min} min sailing plus waiting. Check the ferry times.</Text>}
                  {l.fuel?.dest_note && <Text style={{ color: "#b45309" }}>{u.say(l.fuel.dest_note)}</Text>}
                  {l.fuel?.route_note && <Text style={{ color: "#b45309" }}>{l.fuel.route_alt ? `You chose the shorter route of ${u.d(l.fuel.route_alt.short_km)} (the usual one is ${u.d(l.fuel.route_alt.long_km)}). ${shorterText(l.fuel, u, "the shorter route")}` : u.say(l.fuel.route_note)}</Text>}
                  {l.mode !== "air" && l.mode !== "car" && twistyCut(l.fuel) && <Text>Twisty road: about {Math.round(twistyCut(l.fuel)!.share * 100)}% of this day, so allow extra time.</Text>}
                  {l.mode !== "air" && l.mode !== "car" && (gravelKm(f?.surface) > 0 || unknownKm(f?.surface) > 0) && <Text>Gravel road: {gravelText(f!.surface!, u)}. {[...f!.surface!.gravel.map((p) => partText(p, u)), ...f!.surface!.unknown.map((p) => `Unknown: ${partText(p, u).toLowerCase()}`)].join("; ")}.</Text>}
                  {borderOf(l) && <Text>Border crossing: {crossings(l.fuel).map((x) => `${x.from} to ${x.to}, about ${u.d(x.km)} from the start`).join("; ")}. {slowBorder(borderOf(l)!) ? "Day limit halved, so that a long wait doesn't mean riding after dark." : `Day limit ${u.d(100)} lower for time at the border.`}</Text>}
                  {isUndated(d) ? null : <Text style={[st.muted, { marginTop: 3 }]}>{weatherText(w, u)}</Text>}
                  {(winds.get(String(l.id)) ?? []).map((x, i) => <Text key={i} style={{ color: "#b45309" }}>{x}</Text>)}
                </View>
              </View>
            );
          });
        })}

        {t.legs.some((l) => l.mode !== "car" && (gravelKm(l.fuel?.surface) || unknownKm(l.fuel?.surface))) && <Text style={st.muted}>{SURFACE_NOTE} Road surfaces: © OpenStreetMap contributors, {SURFACE_CREDIT}.</Text>}

        {clothing.lines.length > 0 && <View wrap={false}>
          <Text style={st.h2}>Clothing for this trip</Text>
          <View style={[st.row, st.bold]}>
            <Text style={{ width: 150 }}>Item</Text><Text style={{ width: 50 }}>Qty</Text><Text style={{ flex: 1 }}>Why</Text>
          </View>
          {clothing.lines.map((c) => (
            <View key={c.id} style={st.row}>
              <Text style={{ width: 150 }}>{c.name}</Text><Text style={{ width: 50 }}>{c.qty}</Text><Text style={{ flex: 1 }}>{c.why}</Text>
            </View>
          ))}
        </View>}

        <Text fixed style={{ position: "absolute", bottom: 16, left: 32, right: 32, fontSize: 7, color: MUTED }}
          render={({ pageNumber, totalPages }) => `${title} · made ${fmtDay(new Date().toISOString().slice(0, 10), { day: "numeric", month: "short", year: "numeric" })} · page ${pageNumber} of ${totalPages}`} />
      </Page>
    </Document>
  );
  const buf = await renderToBuffer(doc);
  await countPdf().catch((e) => console.error("Counting the PDF failed", e));
  const file = `${title.replace(/[^\w\- ]+/g, "").trim() || "trip"}.pdf`;
  return new Response(new Uint8Array(buf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${file}"` },
  });
}
