import type { Stay } from "./types";

/**
 * Whether the app asks and shows how the rider sleeps in each town (hotel, guesthouse, friends). Off for now (Jesse, Jan 1 2027): only camping did
 * something with it, and that is asked once for the whole trip. Answers that riders gave stay in the database, for when it is switched on again.
 */
export const ASK_SLEEPING: boolean = false;

/** How the rider sleeps there, where the app shows it. */
export const sleepWord = (stay: Pick<Stay, "accommodation"> | null | undefined): string | null => (ASK_SLEEPING && stay?.accommodation) || null;
