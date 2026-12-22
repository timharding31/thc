// Push notifications, content from the share sheet, and an offline copy of the app shell. API responses are never cached.
const SHELL = "thc-shell-v1"
// src/lib/share.ts reads this cache and empties it.
const SHARE = "thc-share"

self.addEventListener("install", event => {
  event.waitUntil(caches.open(SHELL).then(c => c.add("/")).then(() => self.skipWaiting()))
})

self.addEventListener("activate", event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k !== SHELL && k !== SHARE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

/** Keeps the shared content for Home to read. Any website can post here, so nothing goes to the server. */
async function keepShare(request) {
  try {
    const form = await request.formData()
    const cache = await caches.open(SHARE)
    await cache.put(`/share/${crypto.randomUUID()}`, new Response(form))
    return Response.redirect("/?share=kept", 303)
  } catch {
    return Response.redirect("/?share=failed", 303)
  }
}

self.addEventListener("fetch", event => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method === "POST" && url.origin === location.origin && url.pathname === "/share") {
    event.respondWith(keepShare(request))
    return
  }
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

// `client.url` is the address the page first loaded, and in-app navigation does not change it. So ask the page.
function currentPath(client) {
  return new Promise(resolve => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = e => resolve(e.data)
    client.postMessage({ type: "path" }, [port2])
    // A page that is still loading may never answer. The notification is then shown.
    setTimeout(resolve, 1000)
  })
}

async function lookingAt(path) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
  const paths = await Promise.all(windows.filter(w => w.focused).map(currentPath))
  return paths.includes(path)
}

function show(note) {
  return self.registration.showNotification(note.title, {
    body: note.body,
    tag: note.tag,
    renotify: true,
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    actions: note.answer?.actions,
    data: { url: note.url, itemId: note.itemId, answer: note.answer },
  })
}

async function notify(note) {
  if (await lookingAt(note.url)) return
  await show(note)
  // The page cannot find a notification whose icons are still loading, so check again for a page that opened meanwhile.
  if (!(await lookingAt(note.url))) return
  for (const shown of await self.registration.getNotifications({ tag: note.tag })) shown.close()
}

self.addEventListener("push", event => event.waitUntil(notify(event.data.json())))

async function sendAnswer({ url, answer }, value) {
  try {
    const res = await fetch(`/api/runs/${encodeURIComponent(answer.runId)}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-THC": "1" },
      body: JSON.stringify({ kind: "approval", promptId: answer.promptId, generation: answer.generation, value }),
      // Longer than the 30 seconds that the server waits for Hermes.
      signal: AbortSignal.timeout(40_000),
    })
    if (res.ok) return
  } catch {
    // Offline or timed out. The user gets the same notification as for a refusal.
  }
  // With the thread's tag, this would replace a newer approval from the same thread.
  await show({ title: "Your answer did not go through", body: "Open the thread to check the approval.", url, tag: `answer:${answer.promptId}` })
}

self.addEventListener("notificationclick", event => {
  event.notification.close()
  const { url, answer } = event.notification.data
  if (answer && (event.action === "once" || event.action === "deny")) {
    event.waitUntil(sendAnswer(event.notification.data, event.action))
    return
  }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async windows => {
      const open = windows[0]
      if (!open) return self.clients.openWindow(url)
      await open.focus()
      open.postMessage({ type: "navigate", url })
    }),
  )
})
