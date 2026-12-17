/* Repair Series Service Worker for Web Push Notifications (FCM / Push API) */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    const text = event.data ? event.data.text() : "";
    payload = { notification: { title: "Repair Series", body: text } };
  }

  const notif = payload.notification || {};
  const data = payload.data || {};
  const link =
    (payload.fcmOptions && payload.fcmOptions.link) ||
    data.link ||
    (data.bookingId ? `/dashboard/bookings?bookingId=${encodeURIComponent(data.bookingId)}` : "/");

  const title = notif.title || data.title || "Repair Series Update";
  const options = {
    body: notif.body || data.body || "",
    icon: notif.icon || "/favicon.ico",
    badge: notif.badge || "/favicon.ico",
    tag: data.bookingId || data.eventType || "repair-series-notif",
    renotify: true,
    data: {
      ...data,
      link,
    },
  };

  event.waitUntil(
    self.registration.showNotification(title, options).then(async () => {
      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of windowClients) {
        client.postMessage({
          type: "REPAIR_SERIES_PUSH",
          title,
          body: options.body,
          data: options.data,
        });
      }
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const targetUrl = String(data.link || "/");

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            client.focus();
            if ("navigate" in client && targetUrl.startsWith("/")) {
              return client.navigate(targetUrl).catch(() => client);
            }
            return client;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});
