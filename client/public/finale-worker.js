const pages = 'bubu-finale-pages-v1'
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  const id = url.searchParams.get('journey')
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname !== '/' || !id) return
  const path = '/?journey=' + encodeURIComponent(id.toLowerCase()) + '&finale=1'
  const stored = async () => (await caches.open(pages)).match(path)
  if (event.request.mode !== 'navigate' && url.searchParams.get('verify') === '1' && url.searchParams.get('finale') === '1') {
    event.respondWith(caches.match(path + '&verify=1', { cacheName: pages }).then(response => response || Response.error()))
  } else if (url.searchParams.get('finale') === '1') {
    event.respondWith(stored().then(response => response || fetch(event.request)))
  } else if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request, { cache: 'no-store' }).catch(async () => (await stored()) ||
      new Response('На этом устройстве для этой ссылки финал ещё не сохранён.', {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      })))
  }
})
