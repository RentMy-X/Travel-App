import postgres from "postgres";

declare global {
  var __sql: ReturnType<typeof postgres> | undefined;
}

/**
 * Postgres client. All tables live in the "travel" schema and are referenced with that prefix.
 * Supabase's transaction pooler (port 6543) can stall on postgres.js's pipelined queries, which left
 * connections hanging, so we always use the pooler's session mode (port 5432) instead.
 */
const url = (process.env.DATABASE_URL ?? "").replace(/(pooler\.supabase\.com):6543\//, "$1:5432/");

export const sql =
  globalThis.__sql ??
  postgres(url, {
    prepare: false,
    fetch_types: false,
    max: 2,
    idle_timeout: 10,
    max_lifetime: 60 * 5,
    connect_timeout: 10,
    types: { numeric: { to: 1700, from: [1700], serialize: String, parse: Number } },
  });

globalThis.__sql = sql;
