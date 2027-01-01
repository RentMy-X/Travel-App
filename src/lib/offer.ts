/** The 6 free months: this many riders who join from South Africa, and as many from other countries (Jesse, Dec 31). */
export const PLACES = 75;
/** Which of the two has no places left. "za": riders who live in South Africa. */
export type Full = { za: boolean; other: boolean };
/** What an invitation says once the offer is full. Riders never read about groups or classes (Jesse, Dec 31). */
export const OFFER_FULL = "Our program with the 6 free months is full, so unfortunately we can't offer you that any more. You're welcome to join and use the app.";
/** What earns the 6 free months, for the invitation and the page where a rider joins (Jesse, Jan 1). */
export const OFFER_RULE = "For 6 free months, do this by 28 February: plan a real trip, ride at least two days using the app and give short feedback on each of those days, and answer one or more short questionnaires.";
