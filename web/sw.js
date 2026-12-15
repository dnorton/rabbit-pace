// Service worker: makes rabbit work offline (at the start line, say).
//
// Each deploy is cached whole, as one version: the page, the script, the
// styles and the engine always come from the same build. Mixing them (a
// new index.html with an old app.js, say) breaks the app in odd ways.
//
// A deploy changes VERSION (scripts/build-web.sh stamps it in CI), which
// makes the browser install this worker afresh. Installing downloads
// every file from the network, skipping the HTTP cache, into a new cache;
// only once all of them are in does it take over and drop the old one.
// Until then the app keeps running on the old version, offline included.
"use strict";

const VERSION = "dev";
const CACHE = `rabbit-${VERSION}`;
const ASSETS = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "wasm_exec.js",
  "rabbit.wasm",
  "manifest.webmanifest",
  "icons/mark.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // addAll fails, and the install with it, unless every file arrives.
      .then((c) => c.addAll(ASSETS.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("rabbit-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Cache first, from this version only; the network just fills gaps.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => (await cache.match(req, { ignoreSearch: true })) || fetch(req)),
  );
});
