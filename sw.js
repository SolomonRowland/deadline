// Deadline offline cache. Bump VERSION whenever a file changes so phones pick up the update.
var VERSION = 'deadline-v71';
var FILES = ['./', './index.html', './css/styles.css', './js/engine.js', './js/notify.js', './js/report.js', './js/pdf.js', './js/store.js', './js/views.js', './js/help.js', './js/reminders.js', './js/settings.js', './js/cloud.js', './js/app.js', './js/config.js', './vendor/supabase.js', './manifest.webmanifest', './img/smoke.webp', './fonts/chakra-petch-500.woff2', './fonts/chakra-petch-600.woff2', './fonts/chakra-petch-700.woff2',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return /^deadline-v\d+$/.test(k) && k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Network first so updates arrive, the saved copy when offline. On a weak signal the saved copy is used after
// 2.5 seconds, for every file of that visit, so the app opens instead of hanging and never mixes two versions.
var PATIENCE = 2500, slowUntil = 0;
function saved(request) {
  return caches.open(VERSION).then(function (c) {
    return c.match(request, { ignoreSearch: request.mode === 'navigate' }).then(function (r) { return r || (request.mode === 'navigate' ? c.match('./index.html') : undefined); });
  });
}
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Supabase calls go straight to the network
  if (/\/version\.json$/.test(url.pathname)) return; // the update check always asks the server
  e.respondWith(saved(e.request).then(function (copy) {
    if (copy && Date.now() < slowUntil) return copy;
    var live = fetch(e.request, { cache: 'no-cache' }).then(function (res) {
      if (res.ok && !url.search) { var keep = res.clone(); caches.open(VERSION).then(function (c) { c.put(e.request, keep); }); }
      return res;
    });
    if (!copy) return live;
    return new Promise(function (done) {
      var timer = setTimeout(function () { slowUntil = Date.now() + 10000; done(copy); }, PATIENCE);
      live.then(function (res) { clearTimeout(timer); done(res.status >= 500 ? copy : res); }, function () { clearTimeout(timer); done(copy); });
    });
  }));
});
// A push from the Deadline server: show it, and set the app icon badge to how many goals still need something today.
self.addEventListener('push', function (e) {
  var m = {};
  try { m = e.data ? e.data.json() : {}; } catch (err) { m = { body: e.data ? e.data.text() : '' }; }
  var jobs = [self.registration.showNotification(m.title || 'Deadline', {
    body: m.body || '', tag: m.tag || 'deadline', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: './' }
  })];
  if (typeof m.badge === 'number' && self.navigator.setAppBadge) {
    jobs.push((m.badge > 0 ? self.navigator.setAppBadge(m.badge) : self.navigator.clearAppBadge()).catch(function () {}));
  }
  e.waitUntil(Promise.all(jobs));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) if ('focus' in list[i]) return list[i].focus();
    return self.clients.openWindow('./');
  }));
});
