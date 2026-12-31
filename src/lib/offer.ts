/** The 6 free months: this many riders who join from South Africa, and as many from other countries (Jesse, Dec 31). */
export const PLACES = 75;
/** Which of the two has no places left. "za": riders who live in South Africa. */
export type Full = { za: boolean; other: boolean };
/** What an invitation says once the offer is full. Riders never read about groups or classes (Jesse, Dec 31). */
export const OFFER_FULL = "Our program with the 6 free months is full, so unfortunately we can't offer you that any more. You're welcome to join and use the app.";
