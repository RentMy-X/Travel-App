import { createHash } from "node:crypto";
import type { NextConfig } from "next";

// Every button that saves or searches calls the server at an address that Next makes from this key, and a new key gives new addresses: a screen that
// was open during an update then failed on every tap (test/update.mjs). Next makes up a key and keeps it for 14 days at most, in the build cache.
// So it is fixed here. It is no secret: who may do what is checked by every action itself (test/isolation.mjs), and it encrypts nothing, as no action
// is written inside a component. An action that needs other answers than before gets a new name, so that an old screen can't save the wrong thing.
process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY = createHash("sha256").update("travel-app: the same address for every action, also after an update").digest("base64");

const nextConfig: NextConfig = {
  // pdfkit loads its fonts from its own folder at run time. Keep it (and react-pdf, which uses it) unbundled,
  // so the trip PDF and our font registration share one copy of pdfkit.
  serverExternalPackages: ["pdfkit", "@react-pdf/renderer"],
  // The road surfaces (lib/surface.ts) are read from a file at run time: ship it with everything that plans a day.
  // So are the places to stay (lib/stays.ts), by the place search on many screens.
  // pdfkit loads its standard fonts with a run-time require, which file tracing can't see: ship them with the PDF routes.
  outputFileTracingIncludes: { "/**": ["./data/roads.bin", "./data/stays.json.gz"], "/trips/[id]/pdf": ["./node_modules/pdfkit/js/standard-fonts/**/*"], "/trips/[id]/pack/pdf": ["./node_modules/pdfkit/js/standard-fonts/**/*"] },
};

export default nextConfig;
