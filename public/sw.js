/*
 * Without signal the app can't open its pages. This keeps one small page on the phone ("No signal", src/app/offline) with
 * the "Add a tip" button, and shows it when a page can't be loaded. Nothing else is kept or changed.
 */
const CACHE = "offline";

async function refresh() {
  const page = await fetch("/offline", { credentials: "same-origin", cache: "no-store" });
  if (!page.ok || page.redirected) return; // the passcode page
  const html = await page.clone().text();
  const files = new Set((html.match(/static\/(?:chunks|css)\/[^"'\\<>\s]+?\.(?:js|css)(?:\?[^"'\\<>\s]*)?/g) || []).map((f) => new URL(`/_next/${f}`, location.origin).href));
  const cache = await caches.open(CACHE);
  await Promise.all([...files].map(async (f) => { if (!(await cache.match(f))) await cache.add(f); }));
  await cache.put("/offline", page);
  for (const k of await cache.keys()) if (new URL(k.url).pathname !== "/offline" && !files.has(k.url)) await cache.delete(k);
}

self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(refresh().catch(() => {})); });
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => { if (e.data === "refresh") e.waitUntil(refresh().catch(() => {})); });

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(async () => {
      const page = await caches.match("/offline");
      if (!page) return Response.error();
      return url.pathname === "/offline" ? page : Response.redirect(`/offline?from=${encodeURIComponent(url.pathname + url.search)}`);
    }));
  } else if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(fetch(e.request).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
  }
});
