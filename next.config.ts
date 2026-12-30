import type { NextConfig } from "next";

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
