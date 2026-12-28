import { parseOwn } from "./names";

/** Generic identification for public APIs (MET Norway, Nominatim, OSRM, Overpass). No personal details. */
export const USER_AGENT = "TravelPlannerApp/1.0 (personal trip planner; github.com)";

export async function fetchJson<T>(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const { timeoutMs = 12000, ...rest } = init;
  const res = await fetch(url, {
    ...rest,
    headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...(rest.headers ?? {}) },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return parseOwn(await res.text()) as T;
}
