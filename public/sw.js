// Minimal pass-through Service Worker for PWA installability without stale-cache conflicts.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Pass through all requests directly to the network.
});
