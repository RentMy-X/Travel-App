import postgres from "postgres";

declare global {
  var __sql: ReturnType<typeof postgres> | undefined;
}

/**
 * Postgres client (Supabase transaction pooler, port 6543). All tables live in the "travel" schema.
 * Avoid running several queries at once with Promise.all: postgres.js would pipeline them on one
 * connection, which can leave Supabase's pooler waiting forever. The role's statement_timeout (30 s)
 * and the short idle timeout below stop a stuck connection from blocking the app.
 *
 * Only lib/db.ts (which says who the rider is) and lib/riders.ts (logins) may use this one. Everything else uses lib/db.ts.
 */
export const raw =
  globalThis.__sql ??
  postgres(process.env.DATABASE_URL!, {
    prepare: false,
    max: 5,
    idle_timeout: 10,
    max_lifetime: 60 * 5,
    connect_timeout: 10,
    types: { numeric: { to: 1700, from: [1700], serialize: String, parse: Number } },
  });

globalThis.__sql = raw;
