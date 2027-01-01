import { createHash } from "node:crypto";
import type { TransactionSql } from "postgres";
import { sql } from "./db";

/** The days as they are, without what the app works out by itself (fuel, weather). Anything the rider changes makes it different. */
export async function daysSig(q: typeof sql | TransactionSql, tripId: number | string): Promise<string> {
  const [r] = await (q as TransactionSql)<{ s: string }[]>`
    select jsonb_build_array(t.start_date, t.end_date, t.pace, t.towns_km,
      (select jsonb_agg(jsonb_build_array(l.day, l.mode, l.vehicle_id, l.support_vehicle_id, l.from_place, l.to_place, l.via) order by l.seq) from travel.legs l where l.trip_id = t.id),
      (select jsonb_agg(jsonb_build_array(s.place, s.check_in, s.check_out, s.accommodation, s.fixed) order by s.seq) from travel.stays s where s.trip_id = t.id))::text
      || coalesce(t.road_pref, '') || coalesce((select string_agg(l.seq || l.road_pref, ',' order by l.seq) from travel.legs l where l.trip_id = t.id), '')
      || coalesce('own' || t.own_km, '') || coalesce((select string_agg(l.seq || 'own' || l.own_km, ',' order by l.seq) from travel.legs l where l.trip_id = t.id), '')
      || coalesce((select string_agg(l.seq || 'break' || l.break_min, ',' order by l.seq) from travel.legs l where l.trip_id = t.id), '') as s
    from travel.trips t where t.id = ${tripId}`;
  return createHash("sha256").update(r?.s ?? "").digest("hex");
}

/** Keep the days as they are now, before new towns are put in. In the same transaction, call `done` after it. */
export async function rememberDays(tx: TransactionSql, tripId: number): Promise<{ done: () => Promise<void> }> {
  await tx`insert into travel.trip_undo (trip_id, before, sig)
    select t.id, jsonb_build_object('start_date', t.start_date, 'end_date', t.end_date, 'towns_km', t.towns_km, 'road_pref', t.road_pref,
      'legs', (select jsonb_agg(to_jsonb(l) order by l.seq) from travel.legs l where l.trip_id = t.id),
      'stays', coalesce((select jsonb_agg(to_jsonb(s) order by s.seq) from travel.stays s where s.trip_id = t.id), '[]')), ''
    from travel.trips t where t.id = ${tripId}
    on conflict (trip_id) do update set before = excluded.before, sig = '', created_at = now()`;
  return { done: async () => { await tx`update travel.trip_undo set sig = ${await daysSig(tx, tripId)} where trip_id = ${tripId}`; } };
}

/** What can still be undone: new towns, or other roads for the trip (with or without new towns). Null when something else has changed since. */
export async function canUndo(tripId: number): Promise<"towns" | "roads" | null> {
  const [u] = await sql<{ sig: string; roads: boolean }[]>`select u.sig, u.before->>'road_pref' is distinct from t.road_pref as roads
    from travel.trip_undo u join travel.trips t on t.id = u.trip_id where u.trip_id = ${tripId}`;
  return u && u.sig === (await daysSig(sql, tripId)) ? (u.roads ? "roads" : "towns") : null;
}

/** Put the days back as they were before the new towns, with their routes and fuel stops. The towns count as kept from then on. False when the trip was changed since. */
export async function restoreDays(tripId: number): Promise<boolean> {
  return sql.begin(async (tx) => {
    await tx`select id from travel.trips where id = ${tripId} for update`;
    const [u] = await tx<{ sig: string }[]>`select sig from travel.trip_undo where trip_id = ${tripId}`;
    if (!u || u.sig !== (await daysSig(tx, tripId))) return false;
    await tx`delete from travel.legs where trip_id = ${tripId}`;
    await tx`delete from travel.stays where trip_id = ${tripId}`;
    await tx`insert into travel.legs overriding system value select r.* from travel.trip_undo u, jsonb_populate_recordset(null::travel.legs, u.before->'legs') r where u.trip_id = ${tripId}`;
    await tx`insert into travel.stays overriding system value select r.* from travel.trip_undo u, jsonb_populate_recordset(null::travel.stays, u.before->'stays') r where u.trip_id = ${tripId}`;
    await tx`update travel.trips t set start_date = (u.before->>'start_date')::date, end_date = (u.before->>'end_date')::date, towns_from = null, road_pref = u.before->>'road_pref',
      towns_km = case when u.before->>'towns_km' is null then null else t.towns_km end from travel.trip_undo u where u.trip_id = t.id and t.id = ${tripId}`;
    await tx`delete from travel.trip_undo where trip_id = ${tripId}`;
    return true;
  });
}
