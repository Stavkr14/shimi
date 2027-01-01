"use strict";
/* Offline support. The app's own files: newest from the network, saved copy without one.
   The big hand-tracking files never change within a version, so the saved copy comes first. */
const APP = "shimi-app-7", HAND = "shimi-hand-1.5.0";
const FILES = ["./", "style.css", "core.js", "extract.js", "hand.js", "hand-worker.js", "arcade.js", "arcade2.js", "ar.js", "progress.js", "holo.js", "tools.js", "songs.js", "games.js", "media.js", "claude.js", "learn.js", "app.js", "manifest.webmanifest", "icons/180.png", "icons/192.png", "icons/512.png"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(APP).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith("shimi-") && n !== APP && n !== HAND).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(url.pathname.includes("/vendor/") ? saved(e.request) : fresh(e.request));
});
async function saved(request) {
  const cache = await caches.open(HAND), hit = await cache.match(request);
  if (hit) return hit;
  const r = await fetch(request);
  if (r.status === 200) await cache.put(request, r.clone()).catch(() => {});       // no room: works online
  return r;
}
async function fresh(request) {
  const cache = await caches.open(APP);
  try {
    const r = await fetch(request);
    if (r.status === 200) await cache.put(request, r.clone());
    return r;
  } catch (error) {
    const hit = await cache.match(request, { ignoreSearch: true }) || (request.mode === "navigate" && await cache.match("./"));
    if (hit) return hit;
    throw error;
  }
}
