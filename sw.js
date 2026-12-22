// Lift Log service worker: the app opens from the phone, not the network. Bump VERSION on every app change.
const VERSION = "ll-v10", PHOTOS = "ll-photos-1";
const SHELL = ["./","index.html","manifest.webmanifest","plan.json","css/app.css","fonts/archivo.woff2","data/exercises.json","data/workouts.json","js/boot.js","js/config.js","js/store.js","js/plan.js","js/coach.js","js/evidence.js","js/ui.js","js/charts.js","js/timer.js","js/sheets.js","js/progress.js","js/coachview.js","js/app.js","icon-192.png","icon-512.png","apple-touch-icon.png"];
const root = new URL("./", self.location).href;

// All or nothing: if any file fails, the old version stays in charge. "reload" skips the browser's cache so versions never mix.
self.addEventListener("install", e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache:"reload" }))))));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith("ll-") && n !== VERSION && n !== PHOTOS).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("message", e => { if (e.data === "skipWaiting") self.skipWaiting(); });

const OFFLINE = () => new Response('<!doctype html><meta name="viewport" content="width=device-width"><body style="background:#000;color:#fff;font:17px system-ui;padding:80px 24px"><h1>No connection</h1><p>Your workouts are safe on this phone. Connect to the internet and open Lift Log again.</p>', { status:200, headers:{ "content-type":"text/html; charset=utf-8" } });
const timeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("slow")), ms))]);
const save = (name, key, r) => { if (r.ok) { const copy = r.clone(); caches.open(name).then(c => c.put(key, copy)).catch(() => {}); } return r; };

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || !url.href.startsWith(root)) return;       // GitHub and the timer worker go straight to the network
  if (e.request.mode === "navigate") { e.respondWith(caches.open(VERSION).then(c => c.match("index.html")).then(hit => hit || timeout(fetch(e.request), 8000)).catch(OFFLINE)); return; }
  if (url.pathname.endsWith("/plan.json")) { e.respondWith(timeout(fetch(e.request), 6000).then(r => save(VERSION, "plan.json", r)).catch(() => caches.match("plan.json").then(r => r || Response.error()))); return; }
  if (url.pathname.includes("/img/ex/")) { e.respondWith(caches.open(PHOTOS).then(c => c.match(e.request)).then(hit => hit || fetch(e.request).then(r => save(PHOTOS, e.request, r)))); return; }
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch:true })).then(hit => hit || fetch(e.request)));
});

// Rest timer alert. Newer iPhones show the message themselves; this covers the rest.
self.addEventListener("push", e => { let n = {}; try { n = e.data.json().notification || {}; } catch (_) {} e.waitUntil(self.registration.showNotification(String(n.title || "Rest's up").slice(0, 80), { body:String(n.body || "Next set.").slice(0, 120), tag:"rest", renotify:true, icon:"icon-192.png" })); });
self.addEventListener("notificationclick", e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type:"window", includeUncontrolled:true }).then(l => l.find(c => c.url.startsWith(root))?.focus() || self.clients.openWindow(root))); });
