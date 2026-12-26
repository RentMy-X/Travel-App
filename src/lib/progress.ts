import { after } from "next/server";
import type { Run } from "./townWork";

/** How far the app is with choosing towns. `km` of `total` is road that has its nights; without it the road itself is still being looked up. */
export type Progress = { nights: number; km?: number; total?: number; last?: string };
/** The last line of a stream: the answer the request would have had without progress. */
export type Done = { status: number; body: unknown };
const NDJSON = "application/x-ndjson";

/**
 * Runs `work`, and when the screen asked for it (Accept header) sends its progress as it goes, one JSON object a line, and
 * lets it stop after a part. The work goes on when the screen is closed, so what it finds is still saved.
 */
export async function withProgress(req: Request, work: (run: Run) => Promise<Response>): Promise<Response> {
  if (!req.headers.get("accept")?.includes(NDJSON)) return work({ onProgress: () => {}, parts: false });
  const enc = new TextEncoder();
  const to: { out: ReadableStreamDefaultController<Uint8Array> | null } = { out: null };
  const line = (o: Progress | Done) => { try { to.out?.enqueue(enc.encode(`${JSON.stringify(o)}\n`)); } catch { to.out = null; } };
  // Some browsers hold back the first kilobyte.
  const stream = new ReadableStream<Uint8Array>({ start(c) { to.out = c; c.enqueue(enc.encode(`${" ".repeat(1024)}\n`)); }, cancel() { to.out = null; } });
  const job = (async () => {
    try {
      const r = await work({ onProgress: line, parts: true });
      line({ status: r.status, body: await r.json() });
    } catch (e) {
      console.error("Work with progress failed", e);
      line({ status: 500, body: {} });
    }
    try { to.out?.close(); } catch { /* the screen was closed */ }
  })();
  after(() => job);
  return new Response(stream, { headers: { "Content-Type": NDJSON, "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
}
