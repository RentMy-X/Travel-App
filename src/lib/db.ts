import postgres from "postgres";

declare global {
  var __sql: ReturnType<typeof postgres> | undefined;
}

/** Postgres client. All tables live in the "travel" schema and are referenced with that prefix. */
export const sql =
  globalThis.__sql ??
  postgres(process.env.DATABASE_URL!, {
    prepare: false, // required by Supabase's transaction pooler
    max: 3,
    idle_timeout: 20,
    types: { numeric: { to: 1700, from: [1700], serialize: String, parse: Number } },
  });

if (process.env.NODE_ENV !== "production") globalThis.__sql = sql;
