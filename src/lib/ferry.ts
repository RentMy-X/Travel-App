/** The ferry's name from the map's driving instruction: "Take the Rødby (DK) - Puttgarden (D)/E 47 Ferry." → "Rødby (DK) - Puttgarden (D) Ferry". */
export function ferryName(text?: string): string {
  if (!text) return "";
  return text.split("; ").map((t) => t
    .replace(/^\s*(take|board|enter)( the)?\s+/i, "")
    .replace(/\/\s*[A-Z]{1,3}\s?\d+[A-Z]?/g, "")
    .replace(/\s*[.;]\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim()).filter(Boolean).join("; ");
}
