"use client";

import type { Done, Progress } from "./progress";

const NDJSON = "application/x-ndjson";
type Answer = { ok: boolean; j: Record<string, unknown> & { error?: string } };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Until the app is on the screen again: a phone cuts the connection of an app in the background. */
export const onScreen = () => new Promise<void>((done) => {
  if (document.visibilityState === "visible") return done();
  const f = () => { if (document.visibilityState === "visible") { document.removeEventListener("visibilitychange", f); done(); } };
  document.addEventListener("visibilitychange", f);
});

/** One request, with its progress passed on. Throws when no full answer came back. */
async function part(url: string, body: unknown, onProgress: (p: Progress) => void): Promise<Answer> {
  const r = await fetch(url, { method: "POST", headers: { Accept: NDJSON }, body: JSON.stringify(body), signal: AbortSignal.timeout(290_000) });
  if (!r.ok || !r.body || !r.headers.get("content-type")?.includes(NDJSON)) return { ok: r.ok, j: await r.json().catch(() => ({})) };
  const reader = r.body.getReader(), dec = new TextDecoder();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    rest += dec.decode(value, { stream: !done });
    const lines = rest.split("\n");
    rest = lines.pop()!;
    for (const l of lines) {
      if (!l.trim()) continue;
      const o = JSON.parse(l) as Progress | Done;
      if ("status" in o) return { ok: o.status < 400, j: (o.body ?? {}) as Answer["j"] };
      onProgress(o);
    }
    if (done) throw new TypeError("The answer stopped halfway");
  }
}

/**
 * Has one of the town planners work until it is done: part after part, and again after a lost connection or a map service
 * that didn't answer. It gives up after three tries in a row that found nothing new. `once`: only one try, for an answer that
 * can't be given twice.
 */
export async function postProgress(url: string, body: unknown, onProgress: (p: Progress) => void, once = false): Promise<Answer> {
  let tries = 0, best = -1;
  for (;;) {
    let lost: unknown = null, a: Answer | null = null;
    try {
      a = await part(url, body, (p) => {
        const at = p.total ? p.km ?? 0 : -1;
        if (at > best) { best = at; tries = 0; }
        // A next part starts with looking at its road again: the bar stays where it was.
        if (at >= best) onProgress(p);
      });
    } catch (e) { lost = e; }
    if (a?.ok && a.j.more) { await onScreen(); continue; }
    const again = lost || (a && !a.ok && a.j.error == null) || (a && !a.ok && a.j.again);
    if (once || !again || ++tries >= 3) { if (lost) throw lost; return a!; }
    await onScreen();
    await wait(tries * 4000);
  }
}

/** The app's own message, or what most likely went wrong: only a lost connection is blamed on the connection. */
export function whyFailed(e: unknown, own: string, kept = false): string {
  if (e instanceof Error && e.name === "TimeoutError") return `This took too long, so the app stopped waiting.${kept ? " The towns found so far are kept." : ""}`;
  if (e instanceof TypeError || (e instanceof Error && e.name === "AbortError")) return `The connection was lost while the app was busy.${kept ? " The towns found so far are kept." : ""}`;
  return (e instanceof Error && e.message) || own;
}
