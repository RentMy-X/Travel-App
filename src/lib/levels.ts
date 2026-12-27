/**
 * How used a rider is to gravel (Jesse, Dec 27). Every rider sets it in Settings; on a trip in a group, the lowest level in the group counts,
 * for that trip only. What it does to the riding hours is in lib/hours.ts: the rider isn't told about the speeds.
 */
export type Level = "beginner" | "intermediate" | "experienced";
/** From low to high. */
export const LEVELS: { v: Level; t: string; s: string }[] = [
  { v: "beginner", t: "Beginner", s: "Gravel is new to you, or you like to take it slowly" },
  { v: "intermediate", t: "Intermediate", s: "You have ridden gravel before and feel comfortable on it" },
  { v: "experienced", t: "Experienced", s: "You ride gravel often, also when it is rough or loose" },
];
const rank = (l: Level) => LEVELS.findIndex((x) => x.v === l);
export const isLevel = (x: unknown): x is Level => LEVELS.some((l) => l.v === x);
export const levelName = (l: Level) => LEVELS[rank(l)].t;
/** The levels the lowest one in a group can be: the rider is in the group too, so never above their own. */
export const upTo = (own: Level) => LEVELS.slice(0, rank(own) + 1);
/** The level a trip is planned for: `group` is the lowest in the group, if the rider gave it. */
export const levelFor = (own: Level, group?: Level | null): Level => (group && rank(group) < rank(own) ? group : own);
