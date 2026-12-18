self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', event => {
  let payload
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { body: event.data?.text() || 'A dispatch reminder is available.' }
  }
  event.waitUntil(self.registration.showNotification(payload.title || 'Soldier Generator Services', {
    body: payload.body || "Tomorrow's dispatch schedule is ready.",
    icon: '/dispatch-icon.svg',
    badge: '/dispatch-icon.svg',
    data: payload.data || { url: '/dispatches' }
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const target = new URL(event.notification.data?.url || '/dispatches', self.location.origin)
    if (target.origin !== self.location.origin) return
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of clients) {
      if ('focus' in client) {
        await client.navigate(target.href)
        return client.focus()
      }
    }
    return self.clients.openWindow(target.href)
  })())
})
