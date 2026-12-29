// Settings: a grouped list of rows, each opening its own page.
(function () {
  'use strict';
  var D = window.Deadline, S = D.store, F = D.fmt, V = D.views;
  var esc = F.esc;
  var APP_VERSION = '2.47';
  // Newest first. Shown once on Today after an update, and always under About.
  var WHATS_NEW = [
    { v: '2.47', items: ['Push-ups and other reps now say Single Set Record. Miles, pages and dollars still say Most in One Go.'] },
    { v: '2.46', items: ['Beat the most you\'ve ever logged in one go on a goal and a New Record page tells you.'] },
    { v: '2.45', items: ['Every column in the data report now lines up on the left.'] },
    { v: '2.44', items: ['Your biggest single entry is now recorded. The record shows on your certificate as Most in One Go, and week by week in the data report.',
      'Forgot to split up your sets, or want to add an old record? Tap the day on the Calendar and fill in Most in One Go.'] },
    { v: '2.43', items: ['A full check of the app. It now opens right away on a weak signal, or with none.',
      'Sets logged while the app is syncing, or while the server is down, are kept and sent as soon as it can.',
      'Small goals read right: whole numbers for things like push-ups, one decimal for miles and hours, and 100% only when it\'s really done.',
      'Finishing a goal early no longer breaks your streak, and people who leave a goal leave the team list.'] },
    { v: '2.42', items: ['One of something now reads right: 1 Push-Up, not 1 Push-Ups.', 'A tiny top-up, like going from 45 to 46, no longer sends your team its own alert. It\'s counted in the next one.'] },
    { v: '2.41', items: ['Team alerts are grouped: three sets of 20 arrive as one alert for 60, about 15 to 30 minutes after the last set, and at most once an hour for each goal.'] },
    { v: '2.40', items: ['Screen Size in Settings: pinch or tap to make everything bigger or smaller on your phone, then lock it.',
      'Add to Home Screen in Settings opens your phone\'s share page and shows the steps.'] },
    { v: '2.39', items: ['Math check: if your last days before the deadline are days off, the plan now asks for everything before them.'] },
    { v: '2.38', items: ['The ring says Goal Reached or All Clear in words, like Completed.', 'On a big team, Today shows the top five and a See All button. The goal page lists everyone.', 'The report button is now Download Data Report, matching the file.', 'Help Center is up to date.'] },
    { v: '2.37', items: ['Each teammate has a clear row of their own, with a red outline. Tap one to see their days.', 'The Team list also shows on the goal page.'] },
    { v: '2.36', items: ['When today\'s number is done, the ring on Today says Completed instead of showing a checkmark.'] },
    { v: '2.35', items: ['Invites end with a one-line how-to for getting the app on an iPhone.'] },
    { v: '2.34', items: ['Doing today\'s number now shows On Track instead of Behind, and a big day shows how far ahead you are right away.',
      'Daily numbers round up to friendly amounts, so doing the number shown always keeps you on plan.',
      'Past days are judged on what they actually needed, and the "you\'d finish with about" line counts today.'] },
    { v: '2.33', items: ['Daily numbers are rounded to friendly amounts, like 45 or 115 instead of 43 or 113. The last day before each sub-deadline takes whatever is left, so the total still comes out exact.'] },
    { v: '2.32', items: ['The DEADLINE name and the gear sit a little lower, clear of the blur at the top of the iPhone screen.',
      'The header and the tab bar are plain black. The laser lines stay in the middle.',
      'An invite opens at the very top of the page, with the logo in view.'] },
    { v: '2.31', items: ['A stronger fix for the blur at the top of the screen.'] },
    { v: '2.30', items: ['No more blur over the DEADLINE name and the gear at the top of the screen.'] },
    { v: '2.29', items: ['The app no longer zooms in when you pinch, double-tap or tap a field.'] },
    { v: '2.28', items: ['The DEADLINE name at the top should stay sharp instead of fading.'] },
    { v: '2.27', items: ['The Close and Save buttons on the goal form are no longer cut off.', 'The app fills the whole screen when opened from the home screen.'] },
    { v: '2.26', items: ['In an invite, the words sit right under the link with no gap.'] },
    { v: '2.25', items: ['Invites put the link first with the words under it, and the words no longer go missing.'] },
    { v: '2.24', items: ['Invites show their words again, with the link on the last line.'] },
    { v: '2.23', items: ['The tab bar is back to its normal height, right at the bottom of the screen.'] },
    { v: '2.22', items: ['Invites put the link first, with the goal underneath.'] },
    { v: '2.21', items: ['The header and the tab bar are locked in place. Only the middle of the screen scrolls and bounces.',
      'The top laser line sits clear of the DEADLINE name.',
      'Invites read cleaner, with no stray space or empty line before the link.'] },
    { v: '2.20', items: ['Pulling down past the top keeps the header colour and the laser line going, with no edge showing.',
      'Invite messages show the goal name, then the total and the deadline date.'] },
    { v: '2.19', items: ['The laser lines carry on faintly under the header and the tab bar.'] },
    { v: '2.18', items: ['The soft bounce at the top and bottom of the page is back.'] },
    { v: '2.17', items: ['Share a Goal in Settings: pick one of your goals and tap Invite.'] },
    { v: '2.16', items: ['Fixed: after typing a number on iPhone, the bottom tab bar could stay stuck partway up the screen.'] },
    { v: '2.15', items: ['Invite messages read: (your name) has invited you to join a goal, then the goal and its deadline date.'] },
    { v: '2.14', items: ['Smoother bottom tab bar on iPhone.',
      'Nothing scrolls under the clock and battery at the top anymore.'] },
    { v: '2.13', items: ['Sharing a goal is one Invite button that opens your phone\'s share sheet. The watch-only invite is gone.'] },
    { v: '2.12', items: ['Settings starts with Account, then Notifications, Appearance and Backup. Sharing and Quick-Add Buttons are on each goal\'s page under the Goals tab.',
      'The background lines are reshaped so each one stands on its own.'] },
    { v: '2.11', items: ['A new laser line on the right side of the background, and the straight line across the middle is gone.'] },
    { v: '2.10', items: ['Sub-deadline cards add up: done plus to go always equals the total, and days left and the daily number are from right now.',
      'The Calendar and Goals tabs are all red when selected.'] },
    { v: '2.9', items: ['Titles, labels and buttons are capitalized, and there\'s a new tagline.',
      'Sharing an invite now says who invited you and to which goal.'] },
    { v: '2.8', items: ['Finishing a goal now offers your completion report or Extend the goal, instead of Keep going.',
      'PDFs are named Deadline Completion Certificate and Deadline Data Report, followed by the goal\'s name.',
      'A finished goal, week or month turns its whole progress line green.'] },
    { v: '2.7', items: ['A red dot on the gear when a new version is ready. Tap Update in Settings to get it.',
      'Pictures in the Help Center guides.', 'Delete My Account, under Settings then Account.'] },
    { v: '2.6', items: ['All goals today: one card on Today with every goal you have running.',
      'Cards and buttons are solid, so the background lines stay behind them.'] },
    { v: '2.5', items: ['Three kinds of goal: add it up, train for the day, count the big ones.',
      'Track up to two more numbers on any goal.', 'A completion report and certificate when you finish.'] }
  ];
  var SEEN = 'deadline.seenVersion';
  function newer(a, b) { // is version a newer than b?
    var x = String(a).split('.'), y = String(b).split('.');
    for (var i = 0; i < Math.max(x.length, y.length); i++) { var d = (+x[i] || 0) - (+y[i] || 0); if (d) return d > 0; }
    return false;
  }
  // Call once at start-up. Someone new sees nothing; someone who just updated gets the What's new card.
  function noteVersion(hasGoals) {
    var seen = null;
    try { seen = localStorage.getItem(SEEN); } catch (e) { return; }
    if (!seen && !hasGoals) { markSeen(); return; }
    if (seen && !newer(APP_VERSION, seen)) { if (seen !== APP_VERSION) markSeen(); return; }
    S.ui.whatsNew = seen || '0';
  }
  function markSeen() { S.ui.whatsNew = null; try { localStorage.setItem(SEEN, APP_VERSION); } catch (e) { /* this visit only */ } }
  function newsList(since) {
    return WHATS_NEW.filter(function (n) { return since == null || newer(n.v, since); }).map(function (n) {
      return '<h3 class="news-v">Version ' + n.v + '</h3><ul class="news">' + n.items.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul>';
    }).join('');
  }
  function whatsNewCard() {
    if (!S.ui.whatsNew) return '';
    var since = S.ui.whatsNew, body = newsList(since) || newsList(WHATS_NEW[1] ? WHATS_NEW[1].v : null);
    // Coming from far back: the two newest versions are enough.
    if (WHATS_NEW.filter(function (n) { return newer(n.v, since); }).length > 2) body = newsList(WHATS_NEW[2].v);
    return '<section class="card recap whatsnew"><div class="card-head"><h2>What\'s New</h2>' +
      '<button class="recap-x" data-act="news-close" aria-label="Dismiss">' + V.icon('close') + '</button></div>' + body + '</section>';
  }
  function updateCard() {
    if (!S.ui.update) return '';
    return '<button class="card update-card" data-act="update-now"><span class="update-dot"></span><span class="set-text"><b>Update Ready</b>' +
      '<span>Version ' + esc(S.ui.update) + ' is here. Tap to update.</span></span>' + V.icon('chevron') + '</button>';
  }

  function row(page, iconName, title, subtitle) {
    return '<button class="set-row" data-act="page" data-page="' + page + '"><span class="set-icon">' + V.icon(iconName) + '</span>' +
      '<span class="set-text"><b>' + esc(title) + '</b><span>' + esc(subtitle) + '</span></span>' + V.icon('chevron') + '</button>';
  }
  function group(title, rows) { return '<h2 class="group">' + title + '</h2><section class="rows">' + rows.join('') + '</section>'; }
  function themeName() { return S.THEMES.filter(function (t) { return t.id === S.theme(); })[0].name; }

  // ---------- the Settings list ----------
  function list(goal) {
    // Goal-specific pages (People and Sharing, Quick-Add Buttons) live on the goal's own page under the Goals tab.
    return '<h1 class="page-title">Settings</h1>' + updateCard() +
      group('Preferences', [
        row('account', 'user', 'Account', D.cloud.statusLine()),
        row('notifications', 'bell', 'Notifications', notifyLine()),
        row('share', 'people', 'Share a Goal', 'Invite someone to one of your goals'),
        row('appearance', 'look', 'Appearance', themeName()),
        row('size', 'size', 'Screen Size', sizeName(S.savedSize())),
        row('install', 'home', 'Add to Home Screen', R.installed() ? 'Already on this phone' : 'Open Deadline like any other app'),
        row('backup', 'save', 'Backup', D.cloud.user ? 'Saved in your account' : 'Save or restore a copy')
      ]) +
      group('Support', [
        row('help', 'help', 'Help Center', 'How to use Deadline'),
        row('about', 'info', 'About', 'Version ' + APP_VERSION)
      ]);
  }

  // ---------- pages ----------
  var TITLES = { share: 'Share a Goal', people: 'People and Sharing', notifications: 'Notifications', quick: 'Quick-Add Buttons', account: 'Account',
    appearance: 'Appearance', size: 'Screen Size', install: 'Add to Home Screen', backup: 'Backup', help: 'Help Center', about: 'About' };

  // ---------- quick-add buttons ----------
  var DEFAULT_QUICK = [10, 25, 50, 100];
  function quickButtons(goal) { return goal.quick && goal.quick.length ? goal.quick : DEFAULT_QUICK; }
  function quickPage(goal) {
    var now = quickButtons(goal);
    return '<form class="card form" data-form="quick"><h2>Buttons on the Today Tab</h2>' +
      '<p class="muted small">Up to four amounts you add often. Leave a box empty to drop that button.</p><div class="quick-edit">' +
      [0, 1, 2, 3].map(function (i) {
        return '<label>Button ' + (i + 1) + '<input name="q" type="text" inputmode="decimal" autocomplete="off" class="num" value="' + (now[i] == null ? '' : F.inputNum(now[i])) + '"></label>';
      }).join('') + '</div><div class="btns"><button class="primary" type="submit">Save</button>' +
      '<button class="ghost" type="button" data-act="quick-reset">Reset</button></div></form>';
  }

  // ---------- notifications ----------
  var R = D.reminders;
  function notifyLine() {
    if (D.cloud.pushOn()) return 'On';
    if (R.permitted()) return 'While the app is open';
    return 'Off';
  }
  function pushCard() {
    var h = '<section class="card"><h2>Push Notifications</h2>';
    if (D.cloud.pushOn()) {
      return h + '<p><b class="good-t">On for this phone.</b> They arrive even when Deadline is closed.</p>' +
        '<div class="btns"><button class="ghost" data-act="push-off">Turn Off on This Phone</button></div></section>';
    }
    if (!D.cloud.pushReady() && !D.cloud.enabled) {
      return h + '<p class="muted">Notifications that arrive with the app closed need accounts, which aren\'t switched on yet. ' +
        'For now Deadline can notify you while it\'s open or was just used, and calendar reminders below always work.</p>' +
        (R.permitted() ? '<p class="good-t small">Allowed on this phone.</p>' : '<div class="btns"><button class="ghost" data-act="notify-local"' + (R.supported() ? '' : ' disabled') + '>Allow Notifications</button></div>') + '</section>';
    }
    if (!D.cloud.user) return h + '<p class="muted">Sign in to get notifications when Deadline is closed.</p><div class="btns"><button class="primary" data-cloud="signin">Sign In</button></div></section>';
    if (R.isIos() && !R.installed()) {
      return h + '<p class="muted">On iPhone, notifications work once Deadline is on your Home Screen.</p><ol class="steps">' +
        '<li>Tap the Share button in Safari.</li><li>Tap Add to Home Screen.</li><li>Open Deadline from the new icon and come back here.</li></ol></section>';
    }
    if (R.blocked()) return h + '<p class="muted">Notifications are blocked for Deadline. Allow them in your phone\'s Settings, then come back here.</p></section>';
    if (!D.cloud.pushReady()) return h + '<p class="muted">This browser can\'t receive push notifications.</p></section>';
    return h + '<p class="muted">Get today\'s number in the morning and a nudge in the evening, even with the app closed.</p>' +
      '<div class="btns"><button class="primary" data-act="push-on">Turn On Notifications</button></div></section>';
  }
  function toggle(key, on, title, note, extra) {
    return '<div class="pref"><label class="check"><input type="checkbox" data-change="pref" data-key="' + key + '"' + (on ? ' checked' : '') + '>' +
      '<span><b>' + title + '</b><span class="muted small">' + note + '</span></span></label>' + (extra || '') + '</div>';
  }
  function timeBox(key, value) {
    return '<input type="time" class="pref-time" data-change="pref-time" data-key="' + key + '" value="' + (value || '') + '" aria-label="Time"' + (value ? '' : ' disabled') + '>';
  }
  function notificationsPage(goal) {
    var p = R.prefs(), lastTimes = R.lastTimes();
    var s = D.engine.summary(S.viewedGoal(goal), D.engine.localTodayKey());
    var example = window.DeadlineNotify.morning(D.engine, goal, s, p.checkpoints);
    var days = F.DOW.map(function (name, i) { return '<option value="' + i + '"' + (+p.weeklyDay === i ? ' selected' : '') + '>' + name + '</option>'; }).join('');
    return pushCard() +
      '<section class="card prefs"><h2>What to Send</h2>' +
      toggle('morning', !!p.morning, 'Morning Number', 'Today\'s target, and a heads-up when a sub-deadline ends within 2 days.', timeBox('morning', p.morning || lastTimes.morning)) +
      toggle('evening', !!p.evening, 'Evening Nudge', 'Only if today isn\'t covered yet. Quiet on days off.', timeBox('evening', p.evening || lastTimes.evening)) +
      toggle('weekly', !!p.weekly, 'Weekly Recap', 'Done against planned, streak, best day and next week\'s number.',
        '<div class="pref-row"><select data-change="pref-day" aria-label="Day"' + (p.weekly ? '' : ' disabled') + '>' + days + '</select>' + timeBox('weekly', p.weekly || lastTimes.weekly) + '</div>') +
      toggle('checkpoints', p.checkpoints, 'Sub-Deadline Heads-Up', '"2 days left in Q1, 1,200 to go."') +
      toggle('team', p.team, 'Team Activity', 'One alert after a teammate\'s workout, not one per set. At most one an hour for each goal.') +
      toggle('badge', p.badge, 'Number on the App Icon', 'How many goals still need something today.') +
      (example ? '<p class="example"><span class="muted small">This morning\'s would read</span><br>' + F.esc(example.body) + '</p>' : '') + '</section>' +
      '<section class="card"><h2>Phone Calendar</h2><p class="muted small">Adds repeating reminders at your morning and evening times to your phone\'s calendar, through the deadline date. They ring even without an account.</p>' +
      '<div class="btns"><button class="ghost" data-act="ics"' + (p.morning || p.evening ? '' : ' disabled') + '>Add to Calendar</button></div></section>';
  }

  function appearancePage() {
    var current = S.theme();
    return '<section class="themes">' + S.THEMES.map(function (t) {
      return '<button class="theme-tile' + (t.id === current ? ' on' : '') + '" data-act="theme" data-id="' + t.id + '" aria-pressed="' + (t.id === current) + '">' +
        '<span class="swatch sw-' + t.id + '"><i></i><em></em></span><b>' + t.name + '</b><span>' + t.note + '</span></button>';
    }).join('') + '</section><p class="muted small center">The look is saved on this phone.</p>';
  }

  // ---------- screen size ----------
  function sizeName(n) { return n === 1 ? 'Normal' : Math.round(n * 100) + '%'; }
  function sizePage() {
    var n = S.size(), saved = S.savedSize(), changed = n !== saved;
    return '<section class="card size-card"><h2>Make It Fit Your Phone</h2>' +
      '<p class="muted">Pinch this page with two fingers, or use the buttons. When it looks right, lock it and the whole app stays that size.</p>' +
      '<div class="size-row"><button class="ghost" data-act="size-step" data-step="-1" aria-label="Smaller"' + (n <= S.SIZE_MIN ? ' disabled' : '') + '>−</button>' +
      '<b class="size-now" aria-live="polite">' + Math.round(n * 100) + '%</b>' +
      '<button class="ghost" data-act="size-step" data-step="1" aria-label="Bigger"' + (n >= S.SIZE_MAX ? ' disabled' : '') + '>+</button></div>' +
      '<p class="small center size-state ' + (changed ? 'muted' : 'good-t') + '">' + (changed ? 'Not locked yet' : 'Locked at ' + (n === 1 ? 'the normal size' : sizeName(n))) + '</p>' +
      '<div class="btns"><button class="primary" data-act="size-lock"' + (changed ? '' : ' disabled') + '>Lock This Size</button>' +
      '<button class="ghost" data-act="size-reset"' + (n === 1 ? ' disabled' : '') + '>Normal Size</button></div></section>' +
      '<p class="muted small center">Only changes this phone. Everyone else keeps their own size.</p>';
  }

  // ---------- add to home screen ----------
  var installEvent = null;
  // Android and computers hand over a real install prompt. iPhones have none, so there we open the share page.
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvent = e; });
  window.addEventListener('appinstalled', function () { installEvent = null; });
  function install() {
    if (installEvent) { var ask = installEvent; installEvent = null; ask.prompt(); return true; }
    if (!navigator.share) return false;
    // Only the address goes along: with words added, the phone treats it as a message instead of a web page.
    navigator.share({ url: location.origin + location.pathname }).catch(function () { /* closed */ });
    return true;
  }
  function installPage() {
    if (R.installed()) {
      return '<section class="card"><h2>You\'re All Set</h2><p class="muted">Deadline is already on this phone\'s Home Screen, and you\'re using it from there now.</p>' +
        (navigator.share ? '<p class="muted">Know someone who\'d use it? Send them the app.</p><div class="btns"><button class="primary" data-act="install">Share the App</button></div>' : '') + '</section>';
    }
    var button = navigator.share || installEvent ? '<div class="btns"><button class="primary" data-act="install">' + (installEvent ? 'Install Deadline' : 'Open Share Page') + '</button></div>' : '';
    if (R.isIos()) {
      return '<section class="card"><h2>On Your iPhone</h2><p class="muted">Deadline opens full screen from its own icon, and can send you notifications.</p>' + button +
        '<ol class="steps"><li>Tap Open Share Page.</li><li>Scroll down and tap Add to Home Screen. If you don\'t see it, tap View More first.</li><li>Tap Add.</li></ol></section>' +
        '<section class="card"><h2>Not in the List?</h2><p class="muted">Some iPhones only show it from Safari\'s own Share button.</p>' +
        '<ol class="steps"><li>Open Deadline in Safari.</li><li>Tap Safari\'s Share button at the bottom of the screen. If it isn\'t there, tap the three dots next to the address, then Share.</li><li>Tap Add to Home Screen, then Add.</li></ol></section>';
    }
    return '<section class="card"><h2>On This Device</h2><p class="muted">Deadline opens full screen from its own icon.</p>' + button +
      '<ol class="steps"><li>Open your browser\'s menu, the three dots in Chrome.</li><li>Tap Add to Home screen or Install app.</li></ol></section>';
  }

  function backupPage() {
    if (D.cloud.user) {
      return '<section class="card"><h2>Saved in your account</h2><p class="muted">Your goals sync to your account, so there\'s nothing to back up. Sign in on any phone to see them.</p>' +
        '<p class="muted small">You can still save a copy of what\'s on this phone as a file.</p>' +
        '<div class="btns"><button class="ghost" data-act="export">Save a Copy</button></div></section>';
    }
    return '<section class="card"><h2>Save a Backup</h2><p class="muted">Everything is saved on this phone only. Save a backup file now and then, and use it to move to a new phone.</p>' +
      '<div class="btns"><button class="primary" data-act="export">Save Backup</button></div></section>' +
      '<section class="card"><h2>Restore a Backup</h2><p class="muted">Replaces what\'s on this phone with the goals in a backup file. You can undo right after.</p>' +
      '<div class="btns"><label class="ghost filebtn">Restore Backup<input type="file" accept=".json,application/json" data-change="import" hidden></label></div></section>';
  }

  function aboutPage() {
    return '<section class="card about"><div class="login-logo about-logo">' + V.logoMark() + '</div>' + V.brand() + '<p class="tagline">' + V.tagline + '</p><p class="muted">Version ' + APP_VERSION + '</p>' +
      '<p>' + V.about + '</p>' +
      '<p class="muted small">Works offline. Add it to your home screen from your browser\'s Share menu.</p></section>' +
      '<section class="card"><h2>What\'s New</h2>' + newsList(null) + '</section>';
  }

  // One Settings page with its back button. `goal` is the deadline on screen.
  function page(goal) {
    var name = S.ui.page, inGuide = name === 'help' && S.ui.guide;
    var body = name === 'share' ? D.cloud.sharePage(goal)
      : name === 'people' ? D.cloud.peoplePage(goal)
      : name === 'notifications' ? notificationsPage(goal)
      : name === 'quick' ? quickPage(goal)
      : name === 'account' ? D.cloud.accountPage()
      : name === 'appearance' ? appearancePage()
      : name === 'size' ? sizePage()
      : name === 'install' ? installPage()
      : name === 'backup' ? backupPage()
      : name === 'help' ? (inGuide ? D.help.guide(S.ui.guide) : D.help.list())
      : aboutPage();
    var backTo = inGuide ? 'Help Center' : S.ui.pageFrom === 'goals' ? 'Goal' : 'Settings';
    return '<div class="page-head"><button class="back" data-act="back">' + V.icon('back') + '<span>' + backTo + '</span></button>' +
      (inGuide ? '' : '<h1 class="page-title">' + TITLES[name] + '</h1>') + '</div>' + body;
  }

  function render(goal) { return S.ui.page && TITLES[S.ui.page] ? page(goal) : list(goal); }

  D.settings = { render: render, install: install, APP_VERSION: APP_VERSION, WHATS_NEW: WHATS_NEW, noteVersion: noteVersion, markSeen: markSeen, whatsNewCard: whatsNewCard, newer: newer, quickButtons: quickButtons, DEFAULT_QUICK: DEFAULT_QUICK };
})();
