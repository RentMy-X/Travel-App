import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

/** Every server action in the code, and the address it got in the build: name -> id. Fails when one can't be found. */
export const ACTION_FILES = ["src/app/actions.ts", "src/app/accountActions.ts"];
export const actionNames = () => ACTION_FILES.map((f) => [...readFileSync(f, "utf8").matchAll(/^export async function (\w+)/gm)].map((m) => m[1]));
export function actionIds() {
  const ids = Object.keys(createRequire(`${process.cwd()}/`)("./.next/server/server-reference-manifest.json").node);
  const js = execSync("find .next/server/app .next/server/chunks -name '*.js' -exec cat {} +", { maxBuffer: 2e9 }).toString();
  const known = new Map([...js.matchAll(/createServerReference\)\("([0-9a-f]+)",[^"]*?"(\w+)"\)/g)].map((m) => [m[2], m[1]]));
  // The build registers the actions of a file one after the other, in the order of the code.
  const order = [...new Set([...js.matchAll(/\)\([\w.$]+,"([0-9a-f]{42})",null\)/g)].map((m) => m[1]))];
  const out = {};
  for (const names of actionNames()) {
    const start = order.findIndex((_, i) => names.every((n, k) => !known.has(n) || known.get(n) === order[i + k]) && names.some((n) => known.has(n)));
    if (start < 0) throw new Error("The build doesn't match the code. Build again.");
    names.forEach((n, k) => { out[n] = order[start + k]; });
  }
  if (new Set(Object.values(out)).size !== ids.length || ids.some((i) => !Object.values(out).includes(i))) throw new Error(`${ids.length} actions in the build, ${Object.keys(out).length} in the code.`);
  return out;
}
