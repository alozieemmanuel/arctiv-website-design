// Arctiv Hub service worker: shows team notifications even when the dashboard is closed.
// It only handles push messages and taps on them; it never caches or intercepts pages.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  const title = data.title || 'Arctiv Hub'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/dashboard/icon-192.png',
      badge: '/dashboard/badge-72.png',
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      data: { url: data.url || '/dashboard/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL((event.notification.data && event.notification.data.url) || '/dashboard/', self.location.origin)
  // Only ever open pages of Arctiv Hub itself
  const url = target.origin === self.location.origin && target.pathname.startsWith('/dashboard') ? target.href : new URL('/dashboard/', self.location.origin).href
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = wins.find((w) => new URL(w.url).pathname.startsWith('/dashboard'))
      if (open) {
        await open.focus()
        if ('navigate' in open) return open.navigate(url).catch(() => self.clients.openWindow(url))
        return
      }
      return self.clients.openWindow(url)
    })(),
  )
})
