import type { TripItem } from "./types";

export type PrintGroup = { title: string; items: TripItem[] };

/** The PDF's own font knows the letters of Western Europe. Others lose their accent, and what is left over (an emoji) goes. */
export function printable(s: string): string {
  const known = /[\x20-\x7e\u00a0-\u00ff\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]/;
  return [...s].map((c) => (known.test(c) ? c : [...c.normalize("NFD")].filter((x) => known.test(x)).join(""))).join("").replace(/\s+/g, " ").trim() || "(no name)";
}

const lines = (s: string) => Math.max(1, Math.ceil(s.length / 40));
// Measured on the printed page, for the sizes in the PDF route.
const itemHeight = (i: TripItem) => 7 + 12.1 * lines(i.name) + (i.important || i.shared ? 10.4 : 0);
const groupHeight = (g: PrintGroup) => 32 + g.items.reduce((a, i) => a + itemHeight(i), 0);

const sum = (l: PrintGroup[]) => l.reduce((a, g) => a + groupHeight(g), 0);
const next = (title: string) => (title.endsWith(", continued") ? title : `${title}, continued`);

/** Fills one column from the top; a group that doesn't fit goes on in the next one. Returns the column and what is left over. */
function fill(groups: PrintGroup[], room: number): [PrintGroup[], PrintGroup[]] {
  const col: PrintGroup[] = [];
  for (const [n, g] of groups.entries()) {
    if (groupHeight(g) <= room) { col.push(g); room -= groupHeight(g); continue; }
    let k = 0;
    while (k < g.items.length && groupHeight({ ...g, items: g.items.slice(0, k + 1) }) <= room) k++;
    // No heading with only an item or two under it, unless the column would stay empty.
    if (k < 3 && col.length) return [col, groups.slice(n)];
    k = Math.max(1, k);
    return [[...col, { ...g, items: g.items.slice(0, k) }], [{ title: next(g.title), items: g.items.slice(k) }, ...groups.slice(n + 1)]];
  }
  return [col, []];
}

/** Two columns side by side for each page, at most `first` and then `later` points high. What fits one page keeps its groups whole, in columns as equal in height as the order allows. */
export function columns(groups: PrintGroup[], first: number, later: number): PrintGroup[][][] {
  const pages: PrintGroup[][][] = [];
  let rest = groups;
  while (rest.length) {
    const room = pages.length ? later : first;
    const cuts = rest.map((_, i) => ({ cut: i + 1, tall: Math.max(sum(rest.slice(0, i + 1)), sum(rest.slice(i + 1))) })).sort((a, b) => a.tall - b.tall);
    if (cuts[0].tall <= room) return [...pages, [rest.slice(0, cuts[0].cut), rest.slice(cuts[0].cut)]];
    const [left, more] = fill(rest, room), [right, over] = fill(more, room);
    pages.push([left, right]);
    rest = over;
  }
  return pages;
}
