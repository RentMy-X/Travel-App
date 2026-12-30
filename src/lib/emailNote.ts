/**
 * Riders joined with "Only used to log in" below their email address. Before Jesse uses it to contact them, every rider sees this once and
 * confirms the address (Jesse, Dec 30). Kept next to the safety warning, in travel.agreements, under a number below zero: the warning's
 * versions count up from 1, so the two never mix. A new purpose needs a new number, and everybody is asked again.
 */
export const EMAIL_NOTE = {
  version: -1,
  title: "Your email address",
  intro: "Until now, your email address was only for logging in. I'd also like to use it to keep in touch with you.",
  promiseTitle: "Jesse's promise",
  promises: ["I only use it to contact you about the app and the beta test.", "It's never sold, and never given to others for their own use.", "Don't want email from me? Tell me, and I'll stop."],
  button: "Confirm my email address",
};
/** For new riders, below the email address on the invitation screen: they don't get the screen above. */
export const EMAIL_JOIN = "Also to contact you about the app. Never sold.";

export const emailNoteText = () => [EMAIL_NOTE.title, EMAIL_NOTE.intro, EMAIL_NOTE.promiseTitle, ...EMAIL_NOTE.promises, `[${EMAIL_NOTE.button}]`].join("\n");
