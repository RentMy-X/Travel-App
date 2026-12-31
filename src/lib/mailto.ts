/** A link that opens the phone's own email app with a message ready. Nothing is sent by the app. */
export const mailto = (to: string, subject: string, text: string) =>
  `mailto:${encodeURIComponent(to).replace("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.replace(/\r?\n/g, "\r\n"))}`;
