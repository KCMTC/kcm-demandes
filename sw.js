// Notifications de l'app des demandes. Aucune donnée n'est gardée ici.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const fenetres = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((l) => l.filter((c) => c.url.startsWith(self.registration.scope)));

self.addEventListener('push', (e) => {
    let d = {};
    try { d = e.data.json(); } catch (err) { /* message vide */ }
    e.waitUntil(Promise.all([
        self.registration.showNotification(d.titre || 'Demandes des clubs', {
            body: d.corps || '', icon: 'icone-192.png', badge: 'pastille-96.png', vibrate: [200, 100, 200]
        }),
        fenetres().then((l) => l.forEach((c) => c.postMessage('actualiser')))
    ]));
});

self.addEventListener('notificationclick', (e) => {
    e.notification.close();
    e.waitUntil(fenetres().then((l) => (l.length ? l[0].focus() : self.clients.openWindow(self.registration.scope))));
});
