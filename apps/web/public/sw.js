// Push notifications, plus an offline copy of the app shell. API responses are never cached.
const SHELL = "thc-shell-v1"

self.addEventListener("install", event => {
  event.waitUntil(caches.open(SHELL).then(c => c.add("/")).then(() => self.skipWaiting()))
})

self.addEventListener("activate", event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k !== SHELL).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("fetch", event => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(res => {
          if (res.ok) {
            const copy = res.clone()
            event.waitUntil(caches.open(SHELL).then(c => c.put("/", copy)))
          }
          return res
        })
        .catch(() => caches.match("/")),
    )
  } else if (url.pathname.startsWith("/assets/")) {
    // File names contain a content hash, so a cached copy is always current.
    event.respondWith(
      caches.match(request).then(
        hit =>
          hit ||
          fetch(request).then(res => {
            if (res.ok) {
              const copy = res.clone()
              event.waitUntil(caches.open(SHELL).then(c => c.put(request, copy)))
            }
            return res
          }),
      ),
    )
  }
})

self.addEventListener("push", event => {
  const note = event.data.json()
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(windows => {
      // Already looking at it.
      if (windows.some(w => w.focused && new URL(w.url).pathname === note.url)) return
      return self.registration.showNotification(note.title, {
        body: note.body,
        tag: note.tag,
        renotify: true,
        icon: "/icons/icon-192.png",
        badge: "/icons/badge-96.png",
        data: { url: note.url },
      })
    }),
  )
})

self.addEventListener("notificationclick", event => {
  event.notification.close()
  const url = event.notification.data.url
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async windows => {
      const open = windows[0]
      if (!open) return self.clients.openWindow(url)
      await open.focus()
      open.postMessage({ type: "navigate", url })
    }),
  )
})
