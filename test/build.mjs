// Runs after every `next build`, on Vercel too. A build can succeed and still hold a page that can't open: "Could not find the
// module … in the React Client Manifest". It was seen once, on the first-bike screen, and only shows when a rider opens the page.
// So check that every browser component a page uses is in that page's list. If one isn't, the build fails and the live app stays as it is.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const server = ".next/server", missing = [];
let pages = 0, uses = 0;
for (const file of readdirSync(join(server, "app"), { recursive: true }).filter((f) => /(^|[\\/])page\.js$/.test(f))) {
  const path = join(server, "app", file);
  (0, eval)(readFileSync(path.replace(/page\.js$/, "page_client-reference-manifest.js"), "utf8")); // sets globalThis.__RSC_MANIFEST
  const listed = new Set(Object.values(globalThis.__RSC_MANIFEST).flatMap((m) => Object.keys(m.clientModules)).map((k) => k.split("#")[0]));
  delete globalThis.__RSC_MANIFEST;
  // the page's own code, and the shared files it loads
  let js = readFileSync(path, "utf8");
  for (const id of [...js.matchAll(/\.X\(0,\[([\d,]+)\]/g)].flatMap((m) => m[1].split(","))) {
    const chunk = join(server, "chunks", `${id}.js`);
    if (existsSync(chunk)) js += readFileSync(chunk, "utf8");
  }
  const used = new Set([...js.matchAll(/registerClientReference\)\(function\(\)\{[^}]*\},"([^"]+)"/g)].map((m) => m[1]));
  pages++;
  uses += used.size;
  for (const u of used) if (!listed.has(u)) missing.push(`${file}: ${u}`);
}
if (missing.length || !uses) {
  console.error(missing.length ? `This build has pages that can't open. Delete .next and build again.\n${missing.join("\n")}` : "Found no browser components in the build: test/build.mjs no longer understands Next's output.");
  process.exit(1);
}
console.log(`Build check: ${pages} pages, ${uses} browser components, none missing.`);
