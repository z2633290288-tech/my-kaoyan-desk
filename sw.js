const prefix = "study-desk:" + self.registration.scope + ":";
const cacheName = prefix + "v5";
const assets = ["./", "LICENSE", "THIRD_PARTY_NOTICES.txt", "index.html", "manifest.json", "manifest-kaoyan.json", "manifest-zsb.json", "icon.svg",
  "lib/cloudbase.js", "lib/html2canvas.min.js", "lib/jspdf.umd.min.js"]
  .map(path => new URL(path, self.registration.scope).href);
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(prefix) && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  url.hash = "";
  if (request.method !== "GET" || !assets.includes(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(url.href, response.clone()).catch(() => {});
      return response;
    } catch (err) {
      return (await cache.match(url.href)) || Response.error();
    }
  })());
});
