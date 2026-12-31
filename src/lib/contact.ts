import { waNumber } from "./signups";

/** Jesse's address for riders: on the privacy page, and for problem reports by email. */
export const CONTACT_EMAIL = "rowe.gks@gmail.com";

/** The WhatsApp number that "Report a problem" goes to, as wa.me wants it. REPORT_WHATSAPP is set in Vercel, because this code is public. Null: not set. */
export const reportNumber = () => waNumber(process.env.REPORT_WHATSAPP ?? null);
