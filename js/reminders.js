// Reminders, notifications, the app icon badge and files (calendar reminders and backups).
(function () {
  'use strict';
  var D = window.Deadline, E = D.engine, S = D.store, F = D.fmt, N = window.DeadlineNotify;
  var PREFS_KEY = 'deadline.notify';

  // Inside a sandboxed preview (an iframe) downloads and storage prompts are blocked.
  var framed = (function () { try { return window.top !== window.self; } catch (e) { return true; } })();

  // ---------- settings, saved per phone ----------
  function prefs() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(PREFS_KEY)); } catch (e) { /* defaults */ }
    return N.withDefaults(saved);
  }
  // The times last used, so turning a message back on brings its time back.
  var TIMES_KEY = 'deadline.notifyTimes';
  function lastTimes() {
    var t = {};
    try { t = JSON.parse(localStorage.getItem(TIMES_KEY)) || {}; } catch (e) { /* none */ }
    return { morning: t.morning || N.DEFAULTS.morning, evening: t.evening || N.DEFAULTS.evening, weekly: t.weekly || N.DEFAULTS.weekly };
  }
  function rememberTime(key, value) {
    var t = lastTimes(); t[key] = value;
    try { localStorage.setItem(TIMES_KEY, JSON.stringify(t)); } catch (e) { /* fine */ }
  }
  function setPrefs(changes) {
    var next = Object.assign(prefs(), changes);
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch (e) { /* this visit only */ }
    if (D.cloud.pushOn()) D.cloud.savePushPrefs(next);
    schedule(); updateBadge();
    return next;
  }

  // ---------- saving a file ----------
  function saveFile(text, name, type) {
    if (framed) { showText(name, text); return; }
    var link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: type }));
    link.download = name;
    document.body.appendChild(link);
    link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); link.remove(); }, 4000);
  }
  // When downloads are blocked, show the file's text with a Copy button instead.
  function showText(name, text) {
    var wrap = document.createElement('div');
    wrap.innerHTML = '<div class="sheet-bg"></div><div class="sheet" role="dialog"><h2>' + F.esc(name) + '</h2>' +
      '<p class="muted small">Downloads are blocked in this preview. In the installed app this saves a file. You can copy the contents here.</p>' +
      '<textarea class="filetext" readonly rows="8"></textarea>' +
      '<div class="btns"><button class="primary" type="button">Copy</button><button class="ghost" type="button">Close</button></div></div>';
    var area = wrap.querySelector('textarea'), buttons = wrap.querySelectorAll('button');
    area.value = text;
    buttons[0].onclick = function () {
      navigator.clipboard.writeText(text).then(function () { buttons[0].textContent = 'Copied'; }, function () { area.select(); });
    };
    buttons[1].onclick = wrap.querySelector('.sheet-bg').onclick = function () { wrap.remove(); };
    document.body.appendChild(wrap);
  }

  // ---------- calendar reminders ----------
  function icsDate(key) { return key.replace(/-/g, ''); }
  function icsText(s) { return String(s).replace(/[\\;,]/g, function (c) { return '\\' + c; }).replace(/\n/g, '\\n'); }
  // A repeating event at the morning and evening times, from today (or the start date) through the deadline.
  function calendarFile(goal) {
    var p = prefs(), times = [p.morning, p.evening].filter(Boolean);
    var url = location.href.split(/[?#]/)[0];
    var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    var todayKey = E.localTodayKey(), first = todayKey > goal.start ? todayKey : goal.start;
    var off = goal.offDays || [];
    var weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].filter(function (code, dow) { return off.indexOf(dow) < 0; });
    // With some weekdays always off, start on the first weekday that is on.
    var firstDay = E.keyToDay(first);
    for (var i = 0; i < 7 && off.indexOf(E.parts(firstDay).dow) >= 0; i++) firstDay++;
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Deadline//Reminders//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    times.forEach(function (time, index) {
      lines.push('BEGIN:VEVENT', 'UID:deadline-' + goal.id + '-' + index + '@deadline.app', 'DTSTAMP:' + stamp,
        'DTSTART:' + icsDate(E.dayToKey(firstDay)) + 'T' + time.replace(':', '') + '00', 'DURATION:PT5M',
        'RRULE:FREQ=DAILY;UNTIL=' + icsDate(goal.end) + 'T235959' + (weekdays.length < 7 ? ';BYDAY=' + weekdays.join(',') : ''),
        'SUMMARY:' + icsText('Deadline: ' + (goal.name || 'log today')),
        'DESCRIPTION:' + icsText('Open Deadline to see today\'s number and log it. ' + url), 'URL:' + url,
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(goal.name || 'Deadline'), 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }
  // A single event for a one-time reminder.
  function downloadReminder(r) {
    var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Deadline//Reminders//EN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
      'UID:deadline-reminder-' + r.id + '@deadline.app', 'DTSTAMP:' + stamp, 'DTSTART:' + icsDate(r.date) + 'T' + r.time.replace(':', '') + '00', 'DURATION:PT5M',
      'SUMMARY:' + icsText(r.note || 'Deadline reminder'), 'URL:' + location.href.split(/[?#]/)[0],
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(r.note || 'Deadline reminder'), 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
    saveFile(lines.join('\r\n'), 'deadline-reminder.ics', 'text/calendar');
  }
  function downloadCalendar(goal) { saveFile(calendarFile(goal), 'deadline-reminders.ics', 'text/calendar'); }

  // ---------- notifications ----------
  function supported() { return 'Notification' in window; }
  function permitted() { return supported() && Notification.permission === 'granted'; }
  function blocked() { return supported() && Notification.permission === 'denied'; }
  // iPhones only allow notifications for web apps opened from the home screen.
  function installed() {
    return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  }
  function isIos() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function askPermission() {
    if (!supported()) return Promise.resolve(false);
    return Promise.resolve(Notification.requestPermission()).catch(function () { /* dismissed */ }).then(permitted);
  }

  // The deadlines this phone's person takes part in, with their own numbers.
  function myGoals() { return S.state.goals.filter(function (g) { return S.takesPart(g); }); }

  // While the app is open (or was just used), show what's due from this phone. Push from the server
  // covers the rest once it's turned on, so these only run when push is off.
  var timer = 0, localSent = {};
  function schedule() {
    clearTimeout(timer);
    if (!permitted() || D.cloud.pushOn() || framed) return;
    var local = N.localNow(Intl.DateTimeFormat().resolvedOptions().timeZone);
    // Opening the app: what was due earlier today has already been and gone. What's still to come today is not marked.
    if (localSent.key !== local.key) {
      var p = prefs();
      localSent = { key: local.key };
      [['morning', p.morning], ['evening', p.evening], ['weekly', p.weekly], ['checkpoint', '07:00']].concat(p.reminders.map(function (r) { return ['r:' + r.id, r.time]; }))
        .forEach(function (x) { if (N.due(x[1], local, null)) localSent[x[0]] = local.key; });
    }
    timer = setTimeout(function tick() {
      var now = N.localNow(Intl.DateTimeFormat().resolvedOptions().timeZone);
      if (now.key !== localSent.key) localSent = { key: now.key };
      var out = N.messages(E, myGoals(), prefs(), localSent, now);
      localSent = Object.assign(out.lastSent, { key: now.key });
      out.messages.forEach(show);
      timer = setTimeout(tick, 60000);
    }, 60000);
  }
  function show(m) {
    var options = { body: m.body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: m.tag };
    if (navigator.serviceWorker && navigator.serviceWorker.ready) navigator.serviceWorker.ready.then(function (reg) { reg.showNotification(m.title, options); });
    else new Notification(m.title, options);
  }

  // ---------- app icon badge: how many goals still need something today ----------
  function updateBadge() {
    if (!navigator.setAppBadge || framed) return;
    var left = prefs().badge ? N.badgeCount(E, myGoals(), E.localTodayKey()) : 0;
    (left > 0 ? navigator.setAppBadge(left) : navigator.clearAppBadge()).catch(function () { /* not allowed */ });
  }

  // ---------- backup ----------
  function saveBackup() {
    saveFile(JSON.stringify({ goals: S.state.goals, currentId: S.state.currentId }, null, 2), 'deadline-backup-' + E.localTodayKey() + '.json', 'application/json');
  }
  // Reads a backup file. Resolves with its deadlines, or rejects if it isn't one.
  function readBackup(file) {
    return file.text().then(function (text) {
      var data = JSON.parse(text);
      if (!data || !Array.isArray(data.goals)) throw new Error('Not a Deadline backup');
      return data.goals.filter(function (g) { return g && g.id && g.start && g.end; }).map(function (g) {
        g.logs = g.logs || {}; g.restDays = g.restDays || {};
        delete g.ownerId; delete g.role; delete g.people;   // a restored copy belongs to this phone
        return g;
      });
    });
  }

  D.reminders = {
    framed: framed, prefs: prefs, setPrefs: setPrefs, lastTimes: lastTimes, rememberTime: rememberTime,
    saveFile: saveFile, calendarFile: calendarFile, downloadCalendar: downloadCalendar, downloadReminder: downloadReminder,
    supported: supported, permitted: permitted, blocked: blocked, installed: installed, isIos: isIos, askPermission: askPermission,
    schedule: schedule, updateBadge: updateBadge, saveBackup: saveBackup, readBackup: readBackup
  };
})();
