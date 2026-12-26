import type { TransactionSql } from "postgres";
import { raw } from "./rawDb";
import { me } from "./riders";

/**
 * The database for everything a rider has. Every query runs in a transaction that first tells the database which rider is
 * logged in; the database then shows and changes only that rider's rows (row level security, db/0026_riders_lock.sql).
 * Nobody logged in: the query never runs, and the rider is sent to the login screen.
 */
async function asRider<T>(work: (tx: TransactionSql) => Promise<T>): Promise<T> {
  const rider = await me();
  return (await raw.begin(async (tx) => {
    await tx`select set_config('travel.rider', ${String(rider)}, true)`;
    return work(tx);
  })) as T;
}

/** A query is only run when it is awaited, so that it can also be a part of another query (sql`... ${sql`and active`}`). */
function lazy(first: unknown, ...rest: unknown[]) {
  const q = (raw as unknown as (...a: unknown[]) => Promise<unknown>)(first, ...rest);
  if (!Array.isArray((first as { raw?: unknown })?.raw)) return q; // sql(values), sql("table"): a helper, not a query
  const run = () => asRider(async (tx) => await tx`${q as never}`);
  return Object.assign(q, {
    then: (ok?: ((v: unknown) => unknown) | null, no?: ((e: unknown) => unknown) | null) => run().then(ok, no),
    catch: (no?: ((e: unknown) => unknown) | null) => run().catch(no),
    finally: (f?: (() => void) | null) => run().finally(f),
  });
}

export const sql = Object.assign(lazy, {
  json: raw.json,
  begin: (work: (tx: TransactionSql) => Promise<unknown>) => asRider(work),
}) as unknown as Pick<typeof raw, "json"> & { begin<T>(work: (tx: TransactionSql) => Promise<T>): Promise<T> } & typeof raw;
