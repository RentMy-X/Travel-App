/** The orders a rider can choose for My Trips (Jesse, Dec 28). Kept in the rider's settings, under "trip_sort". */
/** The first one until the rider chooses (Jesse, Dec 31). */
export const TRIP_SORTS = { edited: ["Recently edited", "Last worked on first"], date: ["Leaving date", "Next trip first"], name: ["Name", "A to Z"], distance: ["Distance", "Longest trip first"], newest: ["Newest", "Last planned first"] } as const;
export type TripSort = keyof typeof TRIP_SORTS;
export const DEFAULT_SORT: TripSort = "edited";
export const isTripSort = (s: unknown): s is TripSort => typeof s === "string" && Object.hasOwn(TRIP_SORTS, s);

export type Sortable = { title: string; start_date: string;
  /** Every version of the trip counts as the day its first one was planned. */
  planned_at: Date;
  /** When the rider last changed something on it, or planned it (lib/own.ts edits). */
  edited_at: Date;
  /** Null while a riding day has no route yet: after all trips that have one. */
  km: number | null };

/** In the order of `by`. What is the same goes by their leaving date, the next one first (`past`: the last one first), and without dates the last planned one first. */
export function sortTrips<T extends Sortable>(trips: T[], by: TripSort, past = false): T[] {
  const date = (a: T, b: T) => (a.start_date < b.start_date ? -1 : a.start_date > b.start_date ? 1 : 0) * (past ? -1 : 1);
  const first: Record<TripSort, (a: T, b: T) => number> = {
    edited: (a, b) => b.edited_at.getTime() - a.edited_at.getTime(),
    date: () => 0,
    name: (a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base", numeric: true }),
    distance: (a, b) => (b.km ?? -1) - (a.km ?? -1),
    newest: (a, b) => b.planned_at.getTime() - a.planned_at.getTime(),
  };
  return [...trips].sort((a, b) => first[by](a, b) || date(a, b) || first.newest(a, b));
}
