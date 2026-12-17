/* Repair Series Admin Panel Service Worker for Web Push Notifications (FCM / Push API) */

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
    payload = { notification: { title: "Repair Series Admin", body: text } };
  }

  const notif = payload.notification || {};
  const data = payload.data || {};
  const link =
    (payload.fcmOptions && payload.fcmOptions.link) ||
    data.link ||
    "/notifications";

  const title = notif.title || data.title || "Repair Series Admin Alert";
  const options = {
    body: notif.body || data.body || "",
    icon: notif.icon || "/favicon.ico",
    badge: notif.badge || "/favicon.ico",
    tag: data.adminNotificationId || data.bookingId || data.eventType || "repair-series-admin-notif",
    renotify: true,
    requireInteraction: true,
    data: {
      ...data,
      link,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const targetUrl = String(data.link || "/notifications");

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
