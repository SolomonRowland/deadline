// Settings: a grouped list of rows, each opening its own page.
(function () {
  'use strict';
  var D = window.Deadline, S = D.store, F = D.fmt, V = D.views;
  var esc = F.esc;
  var APP_VERSION = '2.0';

  function row(page, iconName, title, subtitle) {
    return '<button class="set-row" data-act="page" data-page="' + page + '"><span class="set-icon">' + V.icon(iconName) + '</span>' +
      '<span class="set-text"><b>' + esc(title) + '</b><span>' + esc(subtitle) + '</span></span>' + V.icon('chevron') + '</button>';
  }
  function group(title, rows) { return '<h2 class="group">' + title + '</h2><section class="rows">' + rows.join('') + '</section>'; }
  function themeName() { return S.THEMES.filter(function (t) { return t.id === S.theme(); })[0].name; }

  // ---------- the Settings list ----------
  function list(goal) {
    var count = S.state.goals.length, reminders = (goal.reminders || []).length;
    var deadlineRows = [row('deadlines', 'list', 'Your deadlines', count === 1 ? '1 deadline' : count + ' deadlines')];
    if (S.canEdit(goal)) deadlineRows.push(row('edit', 'edit', 'Edit this deadline', 'Total, dates, sub-deadlines, days off'));
    deadlineRows.push(row('people', 'people', 'People and sharing', D.cloud.peopleLine(goal)));
    deadlineRows.push(row('reminders', 'bell', 'Reminders', reminders ? F.plural(reminders, 'time') + ' set' : 'None set'));
    return '<h1 class="page-title">Settings</h1>' +
      group(esc(goal.name || 'This deadline'), deadlineRows) +
      group('Preferences', [
        row('account', 'user', 'Account', D.cloud.statusLine()),
        row('appearance', 'look', 'Appearance', themeName()),
        row('backup', 'save', 'Backup', D.cloud.user ? 'Saved in your account' : 'Save or restore a copy')
      ]) +
      group('Support', [
        row('help', 'help', 'Help Center', 'How to use Deadline'),
        row('about', 'info', 'About', 'Version ' + APP_VERSION)
      ]);
  }

  // ---------- pages ----------
  var TITLES = { deadlines: 'Your deadlines', people: 'People and sharing', reminders: 'Reminders', account: 'Account',
    appearance: 'Appearance', backup: 'Backup', help: 'Help Center', about: 'About' };

  function deadlinesPage(goal) {
    var todayKey = D.engine.localTodayKey();
    return '<section class="rows">' + S.state.goals.map(function (g) {
      var s = D.engine.summary(g, todayKey), theirs = S.shared(g) && g.ownerId !== S.me();
      return '<button class="set-row' + (g.id === goal.id ? ' cur' : '') + '" data-act="pick" data-id="' + esc(g.id) + '"><span class="set-text"><b>' + esc(g.name || 'Untitled') + '</b>' +
        '<span>' + F.num(s.done) + ' of ' + F.num(s.target) + ' ' + esc(F.unit(g)) + ' · by ' + esc(F.shortDate(g.end)) + (theirs ? ' · ' + esc(D.cloud.nameOf(g.ownerId)) + '\'s' : '') + '</span>' +
        V.bar(s.percent, s.percent >= 100) + '</span><span class="set-value">' + F.num(s.percent, 0) + '%</span></button>';
    }).join('') + '</section><div class="btns"><button class="primary" data-act="new">New deadline</button></div>';
  }

  function remindersPage(goal) {
    var times = goal.reminders || [];
    return '<section class="card"><h2>Reminder times</h2><p class="muted small">When do you want a nudge for ' + esc(goal.name || 'this deadline') + '?</p>' +
      (times.length ? '<ul class="list">' + times.map(function (time, index) {
        return '<li class="rem"><input type="time" value="' + esc(time) + '" data-change="rem-set" data-index="' + index + '" aria-label="Reminder time">' +
          '<button class="link danger" data-act="rem-del" data-index="' + index + '">Remove</button></li>';
      }).join('') + '</ul>' : '<p class="muted">No times yet.</p>') +
      '<div class="btns"><button class="ghost" data-act="rem-add">Add a time</button></div></section>' +
      '<section class="card"><h2>Phone calendar</h2><p class="muted small">Adds a repeating reminder to your phone\'s calendar through the deadline date. These ring even when Deadline is closed, so they are the dependable ones.</p>' +
      '<div class="btns"><button class="primary" data-act="ics"' + (times.length ? '' : ' disabled') + '>Add to calendar</button></div></section>' +
      '<section class="card"><h2>App notifications</h2><p class="muted small">Shows today\'s number at your reminder times, while Deadline is open or was used recently.</p>' +
      '<div class="btns"><button class="ghost" data-act="notify"' + (D.reminders.notifyOn() ? ' disabled' : '') + '>' + D.reminders.notifyLabel() + '</button></div></section>';
  }

  function appearancePage() {
    var current = S.theme();
    return '<section class="themes">' + S.THEMES.map(function (t) {
      return '<button class="theme-tile' + (t.id === current ? ' on' : '') + '" data-act="theme" data-id="' + t.id + '" aria-pressed="' + (t.id === current) + '">' +
        '<span class="swatch sw-' + t.id + '"><i></i><em></em></span><b>' + t.name + '</b><span>' + t.note + '</span></button>';
    }).join('') + '</section><p class="muted small center">The look is saved on this phone.</p>';
  }

  function backupPage() {
    if (D.cloud.user) {
      return '<section class="card"><h2>Saved in your account</h2><p class="muted">Your deadlines sync to your account, so there\'s nothing to back up. Sign in on any phone to see them.</p>' +
        '<p class="muted small">You can still save a copy of what\'s on this phone as a file.</p>' +
        '<div class="btns"><button class="ghost" data-act="export">Save a copy</button></div></section>';
    }
    return '<section class="card"><h2>Save a backup</h2><p class="muted">Everything is saved on this phone only. Save a backup file now and then, and use it to move to a new phone.</p>' +
      '<div class="btns"><button class="primary" data-act="export">Save backup</button></div></section>' +
      '<section class="card"><h2>Restore a backup</h2><p class="muted">Replaces what\'s on this phone with the deadlines in a backup file. You can undo right after.</p>' +
      '<div class="btns"><label class="ghost filebtn">Restore backup<input type="file" accept=".json,application/json" data-change="import" hidden></label></div></section>';
  }

  function aboutPage() {
    return '<section class="card about">' + V.brand() + '<p class="muted">Version ' + APP_VERSION + '</p>' +
      '<p>Set a big total and a date. Deadline works out what today needs, and keeps every week, month and the final total honest as life happens.</p>' +
      '<p class="muted small">Works offline. Add it to your home screen from your browser\'s Share menu.</p></section>';
  }

  // One Settings page with its back button. `goal` is the deadline on screen.
  function page(goal) {
    var name = S.ui.page, inGuide = name === 'help' && S.ui.guide;
    var body = name === 'deadlines' ? deadlinesPage(goal)
      : name === 'people' ? D.cloud.peoplePage(goal)
      : name === 'reminders' ? remindersPage(goal)
      : name === 'account' ? D.cloud.accountPage()
      : name === 'appearance' ? appearancePage()
      : name === 'backup' ? backupPage()
      : name === 'help' ? (inGuide ? D.help.guide(S.ui.guide) : D.help.list())
      : aboutPage();
    return '<div class="page-head"><button class="back" data-act="back">' + V.icon('back') + '<span>' + (inGuide ? 'Help Center' : 'Settings') + '</span></button>' +
      (inGuide ? '' : '<h1 class="page-title">' + TITLES[name] + '</h1>') + '</div>' + body;
  }

  function render(goal) { return S.ui.page && TITLES[S.ui.page] ? page(goal) : list(goal); }

  D.settings = { render: render, APP_VERSION: APP_VERSION };
})();
