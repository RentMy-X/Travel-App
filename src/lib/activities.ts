/** The chosen activities with the one that is typed, spelled as in the list when it is there already. */
export function withTyped(chosen: string[], typed: string, all: string[]): string[] {
  const t = typed.trim();
  if (!t) return chosen;
  const a = [...all, ...chosen].find((x) => x.toLowerCase() === t.toLowerCase()) ?? t;
  return chosen.includes(a) ? chosen : [...chosen, a];
}
