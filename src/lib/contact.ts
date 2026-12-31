import { waNumber } from "./signups";

/** Jesse's address for questions about privacy. */
export const CONTACT_EMAIL = "rowe.gks@gmail.com";
/** Emails about the test: invitations come from here, and problem reports go here. Carrie, the AI assistant, reads and answers them (Jesse, Dec 31). */
export const TEST_EMAIL = "carrie@jlrowe.co.za";

/** The WhatsApp number that "Report a problem" goes to, as wa.me wants it. REPORT_WHATSAPP is set in Vercel, because this code is public. Null: not set. */
export const reportNumber = () => waNumber(process.env.REPORT_WHATSAPP ?? null);
