import { waNumber } from "./signups";

/** The WhatsApp number that "Report a problem" goes to, as wa.me wants it. REPORT_WHATSAPP is set in Vercel, because this code is public. Null: not set. */
export const reportNumber = () => waNumber(process.env.REPORT_WHATSAPP ?? null);
