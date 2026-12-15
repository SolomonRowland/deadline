// Reminders and files: calendar reminders (.ics), app notifications and backups.
(function () {
  'use strict';
  var D = window.Deadline, E = D.engine, S = D.store, F = D.fmt;

  // Inside a sandboxed preview (an iframe) downloads and storage prompts are blocked.
  var framed = (function () { try { return window.top !== window.self; } catch (e) { return true; } })();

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
  function icsText(s) { return String(s).replace(/[\;,]/g, function (c) { return '\\' + c; }).replace(/\n/g, '\\n'); }
  // A repeating event for each reminder time, from today (or the start date) through the deadline.
  function calendarFile(goal) {
    var url = location.href.split(/[?#]/)[0];
    var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    var todayKey = E.localTodayKey(), first = todayKey > goal.start ? todayKey : goal.start;
    var weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].filter(function (code, dow) { return (goal.offDays || []).indexOf(dow) < 0; });
    // With some weekdays always off, start on the first weekday that is on.
    var firstDay = E.keyToDay(first);
    for (var i = 0; i < 7 && (goal.offDays || []).indexOf(E.parts(firstDay).dow) >= 0; i++) firstDay++;
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Deadline//Reminders//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    (goal.reminders || []).forEach(function (time, index) {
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
  function downloadCalendar(goal) { saveFile(calendarFile(goal), 'deadline-reminders.ics', 'text/calendar'); }

  // ---------- app notifications ----------
  function notifySupported() { return 'Notification' in window; }
  function notifyOn() { return notifySupported() && Notification.permission === 'granted'; }
  function notifyLabel() {
    if (!notifySupported()) return 'Notifications aren\'t supported in this browser';
    if (Notification.permission === 'denied') return 'Notifications are blocked in your phone\'s settings';
    return notifyOn() ? 'App notifications are on' : 'Turn on app notifications';
  }
  function askToNotify() {
    if (!notifySupported()) return Promise.resolve(false);
    return Promise.resolve(Notification.requestPermission()).catch(function () { /* dismissed */ }).then(function () { schedule(); return notifyOn(); });
  }
  // Timers for the rest of today's reminder times. Re-set after every change and each new day.
  var timers = [];
  function schedule() {
    timers.forEach(clearTimeout);
    timers = [];
    var goal = S.current();
    if (!notifyOn() || !goal) return;
    var now = new Date();
    (goal.reminders || []).forEach(function (time) {
      var hm = time.split(':'), at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), +hm[0], +hm[1]);
      if (at > now) timers.push(setTimeout(notifyNow, at - now));
    });
  }
  function notifyNow() {
    var goal = S.current();
    if (!goal || !notifyOn()) return;
    var s = E.summary(goal, E.localTodayKey());
    if (s.status !== 'active' || s.isRest || s.todayLeft <= 0) return;
    var title = goal.name || 'Deadline';
    var options = {
      body: F.num(s.todayLeft) + ' ' + F.unit(goal) + ' left today. Day ' + s.dayNum + ', ' + F.num(s.done) + ' done so far.',
      icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'deadline-today'
    };
    if (navigator.serviceWorker && navigator.serviceWorker.ready) navigator.serviceWorker.ready.then(function (reg) { reg.showNotification(title, options); });
    else new Notification(title, options);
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
        g.logs = g.logs || {}; g.restDays = g.restDays || {}; g.reminders = g.reminders || [];
        delete g.ownerId; delete g.role; delete g.people;   // a restored copy belongs to this phone
        return g;
      });
    });
  }

  D.reminders = {
    framed: framed, saveFile: saveFile, calendarFile: calendarFile, downloadCalendar: downloadCalendar,
    notifyLabel: notifyLabel, notifyOn: notifyOn, askToNotify: askToNotify, schedule: schedule,
    saveBackup: saveBackup, readBackup: readBackup
  };
})();
