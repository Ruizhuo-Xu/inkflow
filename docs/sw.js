// Cache only the editor and its dictionary. Don't cache navigation parameters,
// user data, or other Pages projects hosted under the same account.
const scope = self.registration.scope;
const cacheName = "inkflow-static:" + scope;
const assets = ["index.html", "worker.mjs", "segment.mjs", "vendor/jieba.mjs",
  "vendor/jieba_rs_wasm_bg.wasm"].map(path => new URL(path, scope).href);

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const url = event.request.url === scope ? assets[0] : event.request.url;
  if (event.request.method !== "GET" || !assets.includes(url)) return;
  // Revalidate static files when online so refreshing picks up a new version.
  const response = fetch(url, { cache: "no-cache" });
  event.waitUntil(response.then(async result => {
    if (result.ok && !result.redirected) {
      const copy = result.clone();
      const cache = await caches.open(cacheName);
      await cache.put(url, copy);
    }
  }).catch(() => {}));
  event.respondWith(response.catch(async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(url) || Response.error();
  }));
});
