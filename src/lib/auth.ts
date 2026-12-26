/** The key of a phone that is logged in. The key says nothing about the rider; the database knows whose it is. */
export const SESSION_COOKIE = "travel_rider";
/** From before the logins (until Dec 2026): the phone knows the passcode. Only used once more, for the first login. */
export const PASS_COOKIE = "travel_pass";

/** Cookie value for the passcode: a SHA-256 of it, so the passcode itself is never stored on the phone. */
export async function passToken(passcode: string): Promise<string> {
  const data = new TextEncoder().encode(`travel-app:${passcode}`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}
