// Minimal pass-through Service Worker with Web Push + App Badging support.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Pass through all requests directly to the network.
});

self.addEventListener("push", (event) => {
  let data = {
    title: "rsvd.",
    body: "새 예약챗 알림이 도착했습니다.",
    url: "/profile/chat",
    tag: "rsvd-chat",
    badgeCount: 1,
  };
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        data = {
          title: typeof parsed.title === "string" && parsed.title ? parsed.title : data.title,
          body: typeof parsed.body === "string" && parsed.body ? parsed.body : data.body,
          url: typeof parsed.url === "string" && parsed.url ? parsed.url : data.url,
          tag: typeof parsed.tag === "string" && parsed.tag ? parsed.tag : data.tag,
          badgeCount:
            typeof parsed.badgeCount === "number" && Number.isFinite(parsed.badgeCount)
              ? Math.max(0, Math.floor(parsed.badgeCount))
              : data.badgeCount,
        };
      }
    } catch {
      const text = event.data.text();
      if (text) {
        data.body = text;
      }
    }
  }

  const tasks = [
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/img/rsvd_pwa_icon_192.png",
      badge: "/img/rsvd_pwa_icon_192.png",
      tag: data.tag,
      renotify: true,
      data: { url: data.url },
    }),
  ];

  if (typeof self.navigator !== "undefined" && typeof self.navigator.setAppBadge === "function") {
    if (data.badgeCount > 0) {
      tasks.push(self.navigator.setAppBadge(data.badgeCount).catch(() => {}));
    } else if (typeof self.navigator.clearAppBadge === "function") {
      tasks.push(self.navigator.clearAppBadge().catch(() => {}));
    }
  }

  event.waitUntil(Promise.all(tasks));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/profile/chat") || "/profile/chat";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            if ("navigate" in client && typeof client.navigate === "function") {
              return client.navigate(targetUrl).then(() => client.focus());
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
