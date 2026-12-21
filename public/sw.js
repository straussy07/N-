self.addEventListener("install", (e) => e.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let msg = {};
  try {
    msg = e.data.json();
  } catch {}
  e.waitUntil(
    self.registration.showNotification("Noah & Émilie", {
      body: msg.body || "Nouveau souvenir dans votre album",
      icon: "/192.png",
      data: { id: msg.id },
    }),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = "/?sortie=" + encodeURIComponent(e.notification.data?.id || "");
  e.waitUntil(
    (async () => {
      const [tab] = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      if (tab) {
        await tab.focus();
        tab.postMessage({ id: e.notification.data?.id });
      } else await self.clients.openWindow(url);
    })(),
  );
});
