// Deadline app UI. All data stays on this device (localStorage), with JSON backup/restore.
(function () {
  'use strict';
  var E = window.DeadlineEngine;
  var KEY = 'deadline.v1';
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var CADENCE_TYPES = ['days', 'weekly', 'biweekly', 'monthly', 'quarterly', 'half', 'yearly'];

  var state = load();
  var ui = { tab: 'today', calMonth: null, sheet: null, toast: null, editing: null };
  var $app = document.getElementById('app');

  // ---------- storage ----------
  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.goals)) return s; } catch (e) { /* fresh start */ }
    return { goals: [], currentId: null };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable: keep working in memory */ } }
  function current() {
    var g = state.goals.filter(function (x) { return x.id === state.currentId; })[0] || state.goals[0] || null;
    if (g) state.currentId = g.id;
    return g;
  }
  function uid() { return Cloud.enabled && Cloud.user ? Cloud.uuid() : 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  var Cloud = window.DeadlineCloud || { enabled: false, queue: function () {}, needsAuth: function () { return false; }, renderAccount: function () { return ''; }, renderPeople: function () { return ''; }, nameOf: function () { return ''; } };
  function me() { return Cloud.user ? Cloud.user.id : null; }
  function shared(g) { return !!(me() && g && g.ownerId); }
  function canEdit(g) { return !shared(g) || g.ownerId === me(); }
  function doer(g) { return !shared(g) || g.role === 'owner' || g.role === 'participant'; }
  // Whose progress is on screen: yours, or a teammate's you tapped on the team board.
  function whoFor(g) {
    if (!shared(g)) return null;
    if (ui.who && g.people && g.people[ui.who] && ui.whoGoal === g.id) return ui.who;
    return doer(g) ? me() : g.ownerId;
  }
  function viewGoal(g) {
    var w = whoFor(g);
    if (!w || w === me()) return g;
    var p = (g.people || {})[w] || {};
    return Object.assign({}, g, { logs: p.logs || {}, restDays: p.restDays || {} });
  }
  function canLog(g) { return doer(g) && (!shared(g) || whoFor(g) === me()); }
  function sync(op) { if (shared(current())) Cloud.queue(op); }

  // A new deadline starts completely blank: no dates, sub-deadlines, reminders or suggestions.
  function newGoal() {
    return {
      id: uid(), name: '', unit: '', target: '', start: '', end: '',
      cadences: [], weekStart: null, custom: [], offDays: [],
      restDays: {}, logs: {}, catchUp: null, reminders: [], created: Date.now(), isNew: true
    };
  }

  // ---------- brand ----------
  function brand() {
    return '<div class="brand"><svg class="brand-ico" viewBox="0 0 200 200" aria-hidden="true"><rect width="200" height="200" rx="44" fill="#060608"/>' +
      '<circle cx="100" cy="100" r="62" fill="none" stroke="#3a1015" stroke-width="12"/>' +
      '<path d="M100 38 A62 62 0 1 1 47 132" fill="none" stroke="#ff2a3a" stroke-width="12" stroke-linecap="round"/>' +
      '<circle cx="47" cy="132" r="9" fill="#fff"/><text x="101" y="128" font-family="Chakra Petch, sans-serif" font-weight="700" font-size="80" fill="#fff" stroke="#fff" stroke-width="2" text-anchor="middle">D</text></svg>' +
      '<span class="wordmark">DEAD<b>LINE</b></span></div>';
  }
  window.deadlineBrand = brand;

  // ---------- formatting ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n, dec) {
    if (n == null || !isFinite(n)) return '0';
    var d = dec == null ? (Math.abs(n - Math.round(n)) > 1e-9 ? 1 : 0) : dec;
    return Number(n).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: d });
  }
  function shortDate(key) { var p = E.parts(E.keyToDay(key)); return MON[p.m] + ' ' + p.d; }
  function longDate(key) { var p = E.parts(E.keyToDay(key)); return DOW[p.dow] + ', ' + MON[p.m] + ' ' + p.d + ', ' + p.y; }
  function dayLabel(key, today) {
    var d = E.keyToDay(key), t = E.keyToDay(today);
    if (d === t) return 'Today'; if (d === t + 1) return 'Tomorrow'; if (d === t - 1) return 'Yesterday';
    var p = E.parts(d); return DOW[p.dow] + ' ' + MON[p.m] + ' ' + p.d;
  }
  function unit(g) { return g.unit || 'done'; }
  function plural(n, w) { return fmt(n) + ' ' + w + (Math.round(n) === 1 ? '' : 's'); }

  // ---------- render ----------
  function render() {
    var rail = document.getElementById('rail');
    if (Cloud.enabled && !Cloud.ready) { $app.innerHTML = '<main class="view"><p class="muted center">Loading…</p></main>'; return; }
    if (Cloud.needsAuth()) { if (rail) rail.hidden = true; $app.innerHTML = Cloud.renderAuth(); return; }
    var g = current();
    if (!g || ui.tab === 'edit') { if (rail) rail.hidden = true; $app.innerHTML = renderEditor(ui.editing || (ui.editing = g ? clone(g) : newGoal()), !g); bindEditor(); return; }
    var today = E.localTodayKey();
    var owner = g;
    g = viewGoal(owner);
    var s = E.summary(g, today);
    if (rail) { rail.hidden = s.status === 'before'; rail.firstChild.style.setProperty('--p', s.percent.toFixed(2) + '%'); }
    var body = ui.tab === 'calendar' ? renderCalendar(g, s) : ui.tab === 'plan' ? renderPlan(g, s) : ui.tab === 'more' ? renderMore(owner, s) : renderToday(g, s, owner);
    $app.innerHTML =
      '<header class="top">' + brand() + '<button class="goal-switch" data-act="tab" data-tab="more" aria-label="Goals and settings">' +
      '<span class="goal-name">' + esc(g.name || 'My deadline') + '</span><span class="goal-sub">' + fmt(+g.target) + ' ' + esc(unit(g)) + ' by ' + esc(shortDate(g.end)) + ', ' + E.parts(E.keyToDay(g.end)).y + '</span></button></header>' +
      (whoFor(owner) && whoFor(owner) !== me() && ui.tab !== 'more' ? '<div class="viewing">Viewing <b>' + esc(Cloud.nameOf(whoFor(owner))) + '</b>\'s progress' + (doer(owner) ? ' <button class="link" data-act="who" data-u="">Back to mine</button>' : '') + '</div>' : '') +
      '<main class="view">' + body + '</main>' + renderNav() +
      (ui.period != null && s.periods[ui.period] ? renderPeriodSheet(g, s, s.periods[ui.period]) : ui.sheet ? renderSheet(g, s) : '') + (ui.toast ? '<div class="toast">' + esc(ui.toast.text) + (ui.toast.undo ? ' <button data-act="undo">Undo</button>' : '') + '</div>' : '');
    var inp = document.getElementById('amount');
    if (inp && ui.focusAmount) { inp.focus(); ui.focusAmount = false; }
  }

  function renderNav() {
    var tabs = [['today', 'Today', '◎'], ['calendar', 'Calendar', '▦'], ['plan', 'Plan', '⚑'], ['more', 'Goals', '☰']];
    return '<nav class="tabs">' + tabs.map(function (t) {
      return '<button class="' + (ui.tab === t[0] ? 'on' : '') + '" data-act="tab" data-tab="' + t[0] + '"><span class="ico">' + t[2] + '</span>' + t[1] + '</button>';
    }).join('') + '</nav>';
  }

  function ring(pct, inner) {
    var r = 54, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(1, pct)));
    return '<div class="ring"><svg viewBox="0 0 128 128"><circle cx="64" cy="64" r="' + r + '" class="ring-bg"/>' +
      '<circle cx="64" cy="64" r="' + r + '" class="ring-fg" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '"/></svg><div class="ring-in">' + inner + '</div></div>';
  }
  function bar(pct, cls, extra) { return '<div class="bar ' + (cls || '') + ' ' + (extra || '') + '"><i style="width:' + Math.max(0, Math.min(100, pct)).toFixed(1) + '%"></i></div>'; }

  function renderToday(g, s, owner) {
    var u = esc(unit(g)), h = '', logOK = canLog(owner);
    if (s.status === 'before') {
      return '<section class="hero"><div class="kicker">Starts ' + esc(longDate(g.start)) + '</div><div class="big">' + fmt(s.daysUntilStart) + '</div><div class="big-sub">' + (s.daysUntilStart === 1 ? 'day' : 'days') + ' to go</div></section>' +
        '<section class="card"><p>Your first day\'s target will be <b>' + fmt(E.summary(g, g.start).todayTarget) + ' ' + u + '</b>. Check the Plan tab to see the checkpoints ahead, or set reminders under Goals.</p></section>';
    }
    h += '<section class="hero"><div class="kicker">Day ' + fmt(Math.min(s.dayNum, s.totalDays)) + ' of ' + fmt(s.totalDays) + '</div>' +
      '<div class="big">' + fmt(s.done) + '</div><div class="big-sub">' + u + ' completed</div>' +
      bar(s.percent, 'thick') + '<div class="hero-foot"><span>' + fmt(s.percent, 1) + '%</span><span>' + fmt(s.remaining) + ' to go</span></div></section>';
    if (s.status === 'after') {
      return h + '<section class="card"><h3>' + (s.remaining <= 0 ? 'You made it. 🎉' : 'Deadline passed') + '</h3><p>' + fmt(s.done) + ' of ' + fmt(s.target) + ' ' + u + '. Start a new goal from the Goals tab.</p></section>';
    }
    var pct = s.todayTarget ? s.doneToday / s.todayTarget : (s.doneToday ? 1 : 0), inner;
    if (s.isRest) inner = '<div class="ring-big">Rest</div><div class="ring-sub">' + (s.doneToday ? fmt(s.doneToday) + ' logged anyway' : 'day off') + '</div>';
    else if (s.todayLeft <= 0) inner = '<div class="ring-big">✓</div><div class="ring-sub">' + fmt(s.doneToday) + ' of ' + fmt(s.todayTarget) + '</div>';
    else inner = '<div class="ring-big">' + fmt(s.todayLeft) + '</div><div class="ring-sub">left of ' + fmt(s.todayTarget) + '</div>';
    var pace = Math.abs(s.aheadBy) < 0.5 ? '<span class="pill">Right on plan</span>' :
      s.aheadBy > 0 ? '<span class="pill good">' + fmt(Math.round(s.aheadBy)) + ' ahead of plan</span>' : '<span class="pill bad">' + fmt(Math.round(-s.aheadBy)) + ' behind plan</span>';
    h += '<section class="card today"><div class="today-head"><h2>Today</h2>' + (s.dayNum > 1 ? pace : '') + '</div>' + ring(s.isRest ? 1 : pct, inner) +
      (!logOK ? '' : '<form class="log" data-act="log"><input id="amount" type="number" inputmode="decimal" min="0" step="any" placeholder="How many?" aria-label="How many did you do">' +
      '<button class="primary" type="submit">Add</button></form><div class="chips">' +
      [10, 25, 50, 100].map(function (n) { return '<button data-act="quick" data-n="' + n + '">+' + n + '</button>'; }).join('') + '</div>' +
      '<div class="row-links"><button class="link" data-act="day" data-key="' + s.todayKey + '">Edit today</button>' +
      (s.offStanding ? '' : '<button class="link" data-act="rest-toggle" data-key="' + s.todayKey + '">' + (s.isRest ? 'Cancel day off' : 'Take today off') + '</button>') + '</div>') + '</section>';
    h += renderTeam(owner, s.todayKey);
    s.periods.forEach(function (p, i) { h += renderPeriod(g, s, p, i); });
    if (canEdit(owner)) h += '<button class="add-sub" data-act="add-sub">+ Add a sub-deadline</button>';
    if (s.projected != null && s.dayNum > 1) {
      h += '<section class="card soft"><p>At your average of <b>' + fmt(s.avgPerActiveDay, 0) + '</b> per active day, you\'d finish with about <b>' + fmt(Math.round(s.projected)) + '</b> ' + u + '.</p></section>';
    }
    return h;
  }

  // Everyone doing this deadline, side by side.
  function renderTeam(g, todayKey) {
    if (!shared(g) || !g.people) return '';
    var ids = Object.keys(g.people).filter(function (u) { return g.people[u].role !== 'viewer'; });
    if (ids.length < 2 && doer(g)) return '';
    var rows = ids.map(function (u) {
      var p = g.people[u];
      return { u: u, s: E.summary(Object.assign({}, g, { logs: p.logs || {}, restDays: p.restDays || {} }), todayKey) };
    }).sort(function (a, b) { return b.s.done - a.s.done; });
    var cur = whoFor(g);
    return '<section class="card team"><h2>Team</h2><ul class="list">' + rows.map(function (r) {
      var sx = r.s, today = sx.status !== 'active' ? '' : sx.isRest ? 'Day off' : fmt(sx.doneToday) + ' / ' + fmt(sx.todayTarget) + ' today';
      var pace = sx.status !== 'active' || sx.dayNum < 2 ? '' : Math.abs(sx.aheadBy) < 0.5 ? 'on plan' : sx.aheadBy > 0 ? fmt(Math.round(sx.aheadBy)) + ' ahead' : fmt(Math.round(-sx.aheadBy)) + ' behind';
      return '<li><button class="li-btn mate' + (r.u === cur ? ' cur' : '') + '" data-act="who" data-u="' + r.u + '"><span class="mate-top"><b>' + esc(Cloud.nameOf(r.u)) + '</b><span class="n">' + fmt(sx.done) + '</span></span>' +
        bar(sx.percent, sx.percent >= 100 ? 'done' : '') + '<span class="mate-sub muted small"><span>' + today + '</span><span class="' + (sx.aheadBy < -0.5 ? 'bad-t' : sx.aheadBy > 0.5 ? 'good-t' : '') + '">' + pace + '</span></span></button></li>';
    }).join('') + '</ul><p class="muted small">Tap someone to see their days.</p></section>';
  }

  function renderPeriod(g, s, p, i) {
    var range = p.kind === 'final' ? 'by ' + longDate(p.endKey) : shortDate(p.startKey) + ' – ' + shortDate(p.endKey);
    var line;
    if (p.met) line = '<b class="good-t">Covered.</b> Anything extra counts toward what\'s next.';
    else if (p.activeLeft <= 0) line = fmt(p.need) + ' still owed. It rolls into the next checkpoint.';
    else line = '<b>' + fmt(p.need) + '</b> to go · ' + plural(p.activeLeft, 'active day') + ' left · <b>' + fmt(p.pace) + '/day</b>';
    var shown = p.kind === 'final' ? s.done : p.doneIn;
    var of = p.kind === 'final' ? p.cum : p.planned;
    return '<section class="card period" data-act="period" data-i="' + i + '" role="button" tabindex="0"><div class="period-head"><h3>' + esc(p.name) + '</h3><span class="muted">' + esc(range) + '<span class="chev">›</span></span></div>' +
      '<div class="period-nums"><span class="n">' + fmt(shown) + '</span><span class="muted"> / ' + fmt(Math.round(of)) + (p.kind === 'final' ? '' : ' this period') + '</span></div>' +
      bar(of ? shown / of * 100 : 100, p.met ? 'done' : '') + '<p class="period-line">' + line + '</p></section>';
  }

  // ---------- calendar ----------
  function renderCalendar(g, s) {
    var p = s.plan, today = s.today;
    if (!ui.calMonth) { var tp = E.parts(Math.min(Math.max(today, p.s), p.e)); ui.calMonth = [tp.y, tp.m]; }
    var y = ui.calMonth[0], m = ui.calMonth[1];
    var first = E.keyToDay(y + '-' + String(m + 1).padStart(2, '0') + '-01');
    var days = E.parts(Math.round(Date.UTC(y, m + 1, 0) / 86400000)).d;
    var targets = E.dayTargets(p, today);
    var lead = (E.parts(first).dow - (g.weekStart == null ? 1 : g.weekStart) + 7) % 7;
    var h = '<section class="card cal"><div class="cal-head"><button data-act="cal" data-d="-1" aria-label="Previous month">‹</button><h2>' + E.monthName(first) + ' ' + y + '</h2><button data-act="cal" data-d="1" aria-label="Next month">›</button></div><div class="cal-grid">';
    for (var i = 0; i < 7; i++) h += '<div class="dow">' + DOW[(i + (g.weekStart == null ? 1 : g.weekStart)) % 7].slice(0, 2) + '</div>';
    for (i = 0; i < lead; i++) h += '<div></div>';
    var cpDays = {}; p.cps.forEach(function (c) { cpDays[c.day] = c; });
    for (var d = first; d < first + days; d++) {
      var key = E.dayToKey(d), inRange = d >= p.s && d <= p.e, logged = +(g.logs[key] || 0), t = targets[d] || 0, cls = 'day';
      if (!inRange) cls += ' out';
      else if (!E.isActive(p, d)) cls += ' rest';
      else if (d < today) cls += logged >= t - 1e-9 ? ' met' : logged > 0 ? ' part' : ' miss';
      else if (d === today) cls += logged >= t - 1e-9 && t > 0 ? ' met' : '';
      else cls += ' future';
      if (d === today) cls += ' now';
      if (cpDays[d]) cls += ' cp';
      var val = !inRange ? '' : d <= today ? (logged ? fmt(logged) : (E.isActive(p, d) ? '0' : '')) : (E.isActive(p, d) ? fmt(t) : '');
      h += '<button class="' + cls + '" data-act="day" data-key="' + key + '"' + (inRange ? '' : ' disabled') + '><span class="dn">' + E.parts(d).d + '</span><span class="dv">' + val + '</span></button>';
    }
    h += '</div><div class="legend"><span class="lg met">Hit</span><span class="lg part">Partial</span><span class="lg miss">Missed</span><span class="lg rest">Off</span><span class="lg cp">Checkpoint</span></div>' +
      '<p class="muted small">Past days show what you logged. Future days show the target if you hit every day from today. Tap a day to log it or take it off.</p></section>';
    return h;
  }

  // ---------- plan ----------
  function renderPlan(g, s) {
    var p = s.plan, u = esc(unit(g)), today = s.today;
    var targets = E.dayTargets(p, today);
    var h = '<section class="card"><h2>Next 7 days</h2><ul class="list">';
    for (var d = Math.max(today, p.s), n = 0; d <= p.e && n < 7; d++, n++) {
      var k = E.dayToKey(d), act = E.isActive(p, d);
      h += '<li><button class="li-btn" data-act="day" data-key="' + k + '"><span>' + esc(dayLabel(k, s.todayKey)) + '</span><span class="' + (act ? '' : 'muted') + '">' + (act ? fmt(targets[d]) + ' ' + u : 'Day off') + '</span></button></li>';
    }
    h += '</ul></section>';
    h += '<section class="card"><h2>Plan days off</h2><p class="muted small">Pick the days you\'ll be busy. Their share moves onto the other days before the same checkpoint, so each week, month and the final goal still add up.</p>' +
      '<form class="offform" data-act="offrange"><label>From<input type="date" name="from" value="' + esc(E.dayToKey(Math.max(today, p.s))) + '" min="' + g.start + '" max="' + g.end + '"></label>' +
      '<label>To<input type="date" name="to" value="' + esc(E.dayToKey(Math.max(today, p.s))) + '" min="' + g.start + '" max="' + g.end + '"></label>' +
      '<div class="btns"><button class="primary" type="submit" name="mode" value="off">Take off</button><button type="submit" name="mode" value="on" class="ghost">Back on</button></div></form>';
    var upcomingRest = Object.keys(g.restDays || {}).filter(function (k) { return g.restDays[k] && E.keyToDay(k) >= today; }).sort();
    if (upcomingRest.length) h += '<p class="small">Days off ahead: ' + upcomingRest.slice(0, 12).map(function (k) { return '<span class="tag">' + esc(shortDate(k)) + '</span>'; }).join(' ') + (upcomingRest.length > 12 ? ' +' + (upcomingRest.length - 12) + ' more' : '') + '</p>';
    h += '</section>';
    var sim = {}; var cum = E.doneThrough(p, today - 1);
    for (d = Math.max(today, p.s); d <= p.e; d++) { cum += d === today ? Math.max(targets[d] || 0, +(g.logs[E.dayToKey(d)] || 0)) : (targets[d] || 0); sim[d] = cum; }
    var up = p.cps.filter(function (c) { return c.day >= today; });
    h += '<section class="card"><h2>Checkpoints ahead</h2><ul class="list cps">';
    var prevDay = Math.max(today, p.s) - 1;
    up.slice(0, 24).forEach(function (c, i) {
      var names = c.labels.slice();
      c.cadences.forEach(function (ci) { names.push(E.cadenceLabel(g.cadences[ci])); });
      var act = E.activeBetween(p, prevDay + 1, c.day);
      var need = Math.max(0, c.cum - (i === 0 ? E.doneThrough(p, today - 1) : Math.max(up[i - 1].cum, sim[up[i - 1].day] || 0)));
      h += '<li><div class="cp-row"><div><b>' + esc(shortDate(c.key)) + '</b> <span class="muted small">' + esc(names.join(' · ')) + '</span></div><div class="cp-n">' + fmt(Math.round(c.cum)) + '</div></div>' +
        '<div class="muted small">' + (act ? fmt(Math.round(need)) + ' over ' + plural(act, 'active day') + ' ≈ ' + fmt(E.roundUp(p, need / act)) + '/day' : 'No active days in this stretch') + '</div></li>';
      prevDay = c.day;
    });
    if (up.length > 24) h += '<li class="muted small">…and ' + (up.length - 24) + ' more through ' + esc(shortDate(g.end)) + '</li>';
    h += '</ul><p class="muted small">The big number is the running total you need by that date.</p></section>';
    return h;
  }

  // ---------- goals / settings ----------
  function renderMore(g, s) {
    var h = '<section class="card"><h2>Your deadlines</h2><ul class="list">';
    state.goals.forEach(function (x) {
      var sx = E.summary(x, E.localTodayKey());
      h += '<li><button class="li-btn' + (x.id === g.id ? ' cur' : '') + '" data-act="pick" data-id="' + x.id + '"><span>' + esc(x.name || 'Untitled') + (shared(x) && x.ownerId !== me() ? ' <span class="muted small">· ' + esc(Cloud.nameOf(x.ownerId)) + '\'s</span>' : '') + '</span><span class="muted">' + fmt(sx.percent, 0) + '%</span></button></li>';
    });
    h += '</ul><div class="btns">' + (canEdit(g) ? '<button class="primary" data-act="edit">Edit this deadline</button>' : '') + '<button class="ghost" data-act="new">New deadline</button></div></section>';
    h += Cloud.renderPeople(g);
    var rem = g.reminders || [];
    h += '<section class="card"><h2>Reminders</h2><p class="muted small">Add the times you want a nudge. "Add to calendar" puts a repeating reminder in your phone\'s calendar through your deadline, which rings even when the app is closed.</p>' +
      '<ul class="list">' + rem.map(function (t, i) { return '<li class="rem"><input type="time" value="' + esc(t) + '" data-act="rem-set" data-i="' + i + '"><button class="link danger" data-act="rem-del" data-i="' + i + '">Remove</button></li>'; }).join('') + '</ul>' +
      '<div class="btns"><button class="ghost" data-act="rem-add">Add a time</button><button class="primary" data-act="ics"' + (rem.length ? '' : ' disabled') + '>Add to calendar</button></div>' +
      '<div class="btns"><button class="ghost" data-act="notif">' + notifLabel() + '</button></div>' +
      '<p class="muted small">App notifications show today\'s number but only arrive while Deadline is open or recently used. The calendar reminders are the dependable ones.</p></section>';
    h += '<section class="card"><h2>Backup</h2><p class="muted small">Everything is saved on this phone only. Save a backup file now and then, and use it to move to a new phone.</p>' +
      '<div class="btns"><button class="ghost" data-act="export">Save backup</button><label class="ghost filebtn">Restore backup<input type="file" accept=".json,application/json" data-act="import" hidden></label></div></section>';
    h += Cloud.renderAccount();
    if (canEdit(g)) h += '<section class="card"><button class="link danger" data-act="delete">Delete this deadline' + (shared(g) && Object.keys(g.people || {}).length > 1 ? ' for everyone' : '') + '</button></section>';
    h += '<p class="muted small center">Deadline · works offline · Add to Home Screen from your browser\'s Share menu</p>';
    return h;
  }
  function notifLabel() {
    if (!('Notification' in window)) return 'Notifications not supported here';
    return Notification.permission === 'granted' ? 'App notifications are on' : 'Turn on app notifications';
  }

  function renderEditor(g, first) {
    var cad = {}; (g.cadences || []).forEach(function (c) { cad[c.type] = c; });
    var h = '<main class="view editor"><section class="hero slim">' + brand() + '<div class="kicker">' + (first ? 'New deadline' : 'Edit deadline') + '</div><h1>' + (first ? 'Set your deadline' : esc(g.name || 'Goal')) + '</h1></section>' +
      '<form id="ed" class="card form">' +
      '<label>Goal name<input name="name" value="' + esc(g.name) + '" required></label>' +
      '<div class="two"><label>Total<input name="target" type="number" inputmode="decimal" min="0" step="any" value="' + esc(g.target) + '" required></label>' +
      '<label>Counting<input name="unit" value="' + esc(g.unit) + '"></label></div>' +
      '<div class="two"><label>Start<input name="start" type="date" value="' + esc(g.start) + '" required></label>' +
      '<label>Deadline<input name="end" type="date" value="' + esc(g.end) + '" required></label></div>' +
      '<fieldset id="subs"><legend>Sub-deadlines</legend><p class="muted small">Pick any mix. Each one gets its own target, and your daily number works toward the nearest one.</p>' +
      '<label class="check"><input type="checkbox" name="cad" value="days"' + (cad.days ? ' checked' : '') + '> Every <input class="inline" name="cadN" type="number" min="1" value="' + esc(cad.days ? cad.days.n : '') + '"> days</label>' +
      [['weekly', 'Every week'], ['biweekly', 'Every 2 weeks'], ['monthly', 'Every month'], ['quarterly', 'Every quarter'], ['half', 'Halfway (Jun 30 & Dec 31)'], ['yearly', 'Every year (Dec 31)']].map(function (c) {
        return '<label class="check"><input type="checkbox" name="cad" value="' + c[0] + '"' + (cad[c[0]] ? ' checked' : '') + '> ' + c[1] + '</label>';
      }).join('') +
      '<label class="row">Weeks start on <select name="weekStart">' + (g.weekStart == null ? '<option value="" selected></option>' : '') + '<option value="1"' + (g.weekStart === 1 ? ' selected' : '') + '>Monday</option><option value="0"' + (g.weekStart === 0 ? ' selected' : '') + '>Sunday</option></select></label></fieldset>' +
      '<fieldset><legend>Your own checkpoints</legend><p class="muted small">A date and, if you want, the total you want to have reached by then. Leave the total blank to use the even split.</p><div id="customs">' +
      (g.custom || []).map(customRow).join('') + '</div><button type="button" class="ghost" data-ed="add-custom">Add checkpoint</button></fieldset>' +
      '<fieldset><legend>Always off</legend><p class="muted small">Days you never plan to do it. You can also take single days off any time.</p><div class="dows">' +
      DOW.map(function (d, i) { return '<label class="dowbox"><input type="checkbox" name="off" value="' + i + '"' + ((g.offDays || []).indexOf(i) >= 0 ? ' checked' : '') + '><span>' + d + '</span></label>'; }).join('') + '</div></fieldset>' +
      '<fieldset><legend>When I fall short</legend>' +
      '<label class="check"><input type="radio" name="catchUp" value="spread"' + (g.catchUp === 'spread' ? ' checked' : '') + '> Spread it over the rest of the period</label>' +
      '<label class="check"><input type="radio" name="catchUp" value="next"' + (g.catchUp === 'next' ? ' checked' : '') + '> Add it all to my next day</label></fieldset>' +
      '<div class="btns"><button class="primary" type="submit">' + (first ? 'Start' : 'Save') + '</button>' + (first ? '' : '<button type="button" class="ghost" data-ed="cancel">Cancel</button>') + '</div>' +
      '<p class="err" id="ed-err"></p></form></main>';
    return h;
  }
  function customRow(c) {
    c = c || {};
    return '<div class="custom"><input type="date" name="cdate" value="' + esc(c.date || '') + '" aria-label="Checkpoint date"><input name="ctarget" type="number" inputmode="decimal" step="any" min="0" value="' + esc(c.target == null ? '' : c.target) + '"><input name="clabel" value="' + esc(c.label || '') + '"><button type="button" class="link danger" data-ed="del-custom" aria-label="Remove">✕</button></div>';
  }
  function bindEditor() {
    var f = document.getElementById('ed');
    f.addEventListener('click', function (e) {
      var b = e.target.closest('[data-ed]'); if (!b) return;
      var a = b.getAttribute('data-ed');
      if (a === 'add-custom') document.getElementById('customs').insertAdjacentHTML('beforeend', customRow());
      if (a === 'del-custom') b.closest('.custom').remove();
      if (a === 'cancel') { ui.editing = null; ui.tab = 'more'; render(); }
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var g = ui.editing, fd = new FormData(f), err = document.getElementById('ed-err');
      g.name = fd.get('name').trim(); g.unit = fd.get('unit').trim();
      g.target = +fd.get('target'); g.start = fd.get('start'); g.end = fd.get('end');
      if (!(g.target > 0)) { err.textContent = 'Enter a total above zero.'; return; }
      if (!g.start || !g.end || g.end < g.start) { err.textContent = 'The deadline has to be on or after the start date.'; return; }
      var n = Math.max(1, Math.floor(+fd.get('cadN') || 1));
      g.cadences = fd.getAll('cad').map(function (t) { return t === 'days' ? { type: 'days', n: n } : { type: t }; })
        .sort(function (a, b) { return CADENCE_TYPES.indexOf(a.type) - CADENCE_TYPES.indexOf(b.type); });
      g.weekStart = fd.get('weekStart') === '0' ? 0 : 1;
      delete g.isNew;
      g.offDays = fd.getAll('off').map(Number);
      g.catchUp = fd.get('catchUp') === 'next' ? 'next' : 'spread';
      if (fd.getAll('cad').indexOf('days') >= 0 && !(+fd.get('cadN') >= 1)) { err.textContent = 'Enter how many days for "Every _ days".'; return; }
      var ds = fd.getAll('cdate'), ts = fd.getAll('ctarget'), ls = fd.getAll('clabel');
      g.custom = ds.map(function (d, i) { return { date: d, target: ts[i] === '' ? null : +ts[i], label: ls[i].trim() }; }).filter(function (c) { return c.date; });
      var i = state.goals.findIndex(function (x) { return x.id === g.id; });
      if (i >= 0) state.goals[i] = g; else state.goals.push(g);
      if (Cloud.user && canEdit(g)) {
        if (!g.ownerId) { g.ownerId = me(); g.role = 'owner'; g.people = {}; g.people[me()] = { role: 'owner', logs: g.logs, restDays: g.restDays }; }
        Cloud.queue({ t: 'deadline', id: g.id, row: Cloud.toRow(g) });
      }
      state.currentId = g.id; ui.editing = null; ui.tab = 'today'; ui.calMonth = null;
      save(); render(); scheduleNotifications();
    });
  }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  // ---------- sub-deadline detail ----------
  function renderPeriodSheet(g, s, p) {
    var pl = s.plan, a = E.keyToDay(p.startKey), b = p.endDay, targets = E.dayTargets(pl, s.today);
    var shown = p.kind === 'final' ? s.done : p.doneIn, of = p.kind === 'final' ? p.cum : p.planned;
    var rows = '';
    for (var d = a; d <= b; d++) {
      var k = E.dayToKey(d), act = E.isActive(pl, d), lg = +(g.logs[k] || 0), t = targets[d] || 0;
      var past = d <= s.today, val = past ? fmt(lg) + (act ? '<span class="muted">/' + fmt(t) + '</span>' : '') : act ? '<span class="muted">' + fmt(t) + '</span>' : '';
      rows += '<li class="' + (act ? '' : 'off') + (d === s.today ? ' now' : '') + '"><span>' + esc(dayLabel(k, s.todayKey)) + '</span>' +
        (act ? (past ? bar(t ? lg / t * 100 : 100, lg >= t ? 'done' : '') : '<span class="muted small">planned</span>') : '<span class="small">Day off</span>') + '<span class="v">' + val + '</span></li>';
    }
    return '<div class="sheet-bg" data-act="close"></div><div class="sheet" role="dialog" aria-label="' + esc(p.name) + '">' +
      '<div class="period-head"><h2>' + esc(p.name) + '</h2><span class="muted small">' + esc(shortDate(p.startKey)) + ' – ' + esc(shortDate(p.endKey)) + '</span></div>' +
      '<div class="period-nums"><span class="n">' + fmt(shown) + '</span><span class="muted"> / ' + fmt(Math.round(of)) + ' ' + esc(unit(g)) + '</span></div>' + bar(of ? shown / of * 100 : 100, p.met ? 'done' : '', 'thick') +
      '<div class="pd-stats"><div><b>' + fmt(p.need) + '</b><span>still to go</span></div><div><b>' + fmt(p.activeLeft) + '</b><span>active days left</span></div><div><b>' + (p.met ? '✓' : fmt(p.pace)) + '</b><span>' + (p.met ? 'covered' : 'per day') + '</span></div></div>' +
      '<ul class="pd-days">' + rows + '</ul><div class="btns"><button class="link" data-act="close">Close</button></div></div>';
  }

  // ---------- day sheet ----------
  function renderSheet(g, s) {
    var logOK = canLog(current());
    var key = ui.sheet, d = E.keyToDay(key), p = s.plan;
    var targets = E.dayTargets(p, s.today), t = targets[d] || 0, logged = +(g.logs[key] || 0);
    var standing = (g.offDays || []).indexOf(E.parts(d).dow) >= 0, rest = !!(g.restDays || {})[key];
    var future = d > s.today;
    return '<div class="sheet-bg" data-act="close"></div><div class="sheet" role="dialog" aria-label="' + esc(longDate(key)) + '">' +
      '<h2>' + esc(longDate(key)) + '</h2><p class="muted">Day ' + fmt(d - p.s + 1) + ' · ' +
      (standing ? 'Always off' : rest ? 'Day off' : (future ? 'Planned target ' : 'Target ') + fmt(t) + ' ' + esc(unit(g))) + '</p>' +
      (future || !logOK ? '' : '<form data-act="setday" data-key="' + key + '"><label>Total for this day<input id="dayval" type="number" inputmode="decimal" min="0" step="any" value="' + (logged || '') + '" placeholder="0"></label><div class="btns"><button class="primary" type="submit">Save</button></div></form>') +
      (standing || !logOK ? '' : '<div class="btns"><button class="ghost" data-act="rest-toggle" data-key="' + key + '">' + (rest ? 'Put this day back on' : 'Take this day off') + '</button></div>') +
      '<div class="btns"><button class="link" data-act="close">Close</button></div></div>';
  }

  // ---------- actions ----------
  function addToday(n) {
    var g = current(), k = E.localTodayKey();
    if (!(n > 0)) return;
    var before = g.logs[k];
    if (!canLog(g)) return;
    g.logs[k] = Math.round(((+before || 0) + n) * 100) / 100;
    save(); sync({ t: 'log', id: g.id, day: k, amount: g.logs[k] });
    toast('Added ' + fmt(n) + ' ' + unit(g), function () { if (before == null) delete g.logs[k]; else g.logs[k] = before; save(); sync({ t: 'log', id: g.id, day: k, amount: +before || 0 }); });
    render(); scheduleNotifications();
  }
  function toast(text, undo) {
    clearTimeout(ui.toastTimer);
    ui.toast = { text: text, undo: undo };
    ui.toastTimer = setTimeout(function () { ui.toast = null; render(); }, 5000);
  }
  function setRest(g, key, on) {
    g.restDays = g.restDays || {};
    if (on) g.restDays[key] = true; else delete g.restDays[key];
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b || b.tagName === 'FORM' || b.tagName === 'INPUT') return;
    var a = b.getAttribute('data-act'), g = current();
    if (a === 'tab') { ui.tab = b.getAttribute('data-tab'); ui.sheet = null; ui.period = null; if (ui.tab !== 'calendar') ui.calMonth = null; render(); window.scrollTo(0, 0); }
    else if (a === 'quick') addToday(+b.getAttribute('data-n'));
    else if (a === 'undo') { if (ui.toast && ui.toast.undo) ui.toast.undo(); ui.toast = null; render(); }
    else if (a === 'day') { ui.sheet = b.getAttribute('data-key'); render(); }
    else if (a === 'close') { ui.sheet = null; ui.period = null; render(); }
    else if (a === 'period') { ui.period = +b.getAttribute('data-i'); render(); }
    else if (a === 'add-sub') { ui.editing = clone(g); ui.tab = 'edit'; render(); var fs = document.getElementById('subs'); if (fs) fs.scrollIntoView({ block: 'start' }); }
    else if (a === 'rest-toggle') { if (!canLog(g)) return; var k = b.getAttribute('data-key'); setRest(g, k, !g.restDays[k]); save(); sync({ t: 'rest', id: g.id, rest: g.restDays }); render(); }
    else if (a === 'who') { ui.who = b.getAttribute('data-u') || null; ui.whoGoal = g.id; ui.calMonth = null; render(); window.scrollTo(0, 0); }
    else if (a === 'cal') { var m = ui.calMonth[1] + +b.getAttribute('data-d'), y = ui.calMonth[0]; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } ui.calMonth = [y, m]; render(); }
    else if (a === 'pick') { state.currentId = b.getAttribute('data-id'); ui.who = null; save(); ui.tab = 'today'; render(); }
    else if (a === 'edit') { ui.editing = clone(g); ui.tab = 'edit'; render(); }
    else if (a === 'new') { ui.editing = newGoal(); ui.tab = 'edit'; render(); }
    else if (a === 'delete') {
      if (ui.armDelete !== g.id) { ui.armDelete = g.id; b.textContent = 'Tap again to delete "' + (g.name || 'this goal') + '" and all its logs'; return; }
      ui.armDelete = null;
      if (shared(g)) Cloud.queue({ t: 'delete', id: g.id });
      state.goals = state.goals.filter(function (x) { return x.id !== g.id; }); state.currentId = null; ui.tab = 'today'; save(); render();
    }
    else if (a === 'rem-add') { g.reminders = (g.reminders || []).concat(['12:00']); save(); render(); }
    else if (a === 'rem-del') { g.reminders.splice(+b.getAttribute('data-i'), 1); save(); render(); scheduleNotifications(); }
    else if (a === 'ics') downloadIcs(g);
    else if (a === 'notif') enableNotifications();
    else if (a === 'export') exportBackup();
  });
  document.addEventListener('change', function (e) {
    var t = e.target, a = t.getAttribute('data-act'), g = current();
    if (a === 'rem-set') { g.reminders[+t.getAttribute('data-i')] = t.value; g.reminders.sort(); save(); scheduleNotifications(); }
    if (a === 'import' && t.files[0]) importBackup(t.files[0]);
  });
  document.addEventListener('submit', function (e) {
    var f = e.target, a = f.getAttribute('data-act'), g = current();
    if (!a) return;
    e.preventDefault();
    if (a === 'log') { var v = parseFloat(document.getElementById('amount').value); if (v > 0) { addToday(v); ui.focusAmount = false; } }
    if (a === 'setday') {
      var k = f.getAttribute('data-key'), val = parseFloat(document.getElementById('dayval').value);
      if (!canLog(g)) return;
      if (val > 0) g.logs[k] = val; else delete g.logs[k];
      sync({ t: 'log', id: g.id, day: k, amount: val > 0 ? val : 0 });
      ui.sheet = null; save(); toast('Saved ' + shortDate(k)); render(); scheduleNotifications();
    }
    if (a === 'offrange') {
      var fd = new FormData(f), mode = e.submitter ? e.submitter.value : 'off';
      var from = E.keyToDay(fd.get('from')), to = E.keyToDay(fd.get('to'));
      if (to < from) { var x = from; from = to; to = x; }
      if (!canLog(g)) return;
      for (var d = from; d <= to; d++) setRest(g, E.dayToKey(d), mode === 'off');
      sync({ t: 'rest', id: g.id, rest: g.restDays });
      save(); toast((mode === 'off' ? 'Took off ' : 'Put back ') + plural(to - from + 1, 'day')); render();
    }
  });

  // ---------- reminders ----------
  function icsDate(key) { return key.replace(/-/g, ''); }
  function downloadIcs(g) {
    var url = location.href.split('#')[0];
    var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    var start = E.localTodayKey() > g.start ? E.localTodayKey() : g.start;
    var days = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].filter(function (d, i) { return (g.offDays || []).indexOf(i) < 0; });
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Deadline//Reminders//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    (g.reminders || []).forEach(function (t, i) {
      var hm = t.replace(':', '') + '00';
      lines.push('BEGIN:VEVENT', 'UID:deadline-' + g.id + '-' + i + '@deadline.app', 'DTSTAMP:' + stamp,
        'DTSTART:' + icsDate(start) + 'T' + hm, 'DURATION:PT5M',
        'RRULE:FREQ=DAILY;UNTIL=' + icsDate(g.end) + 'T235959' + (days.length < 7 ? ';BYDAY=' + days.join(',') : ''),
        'SUMMARY:' + icsText('Deadline: ' + (g.name || 'log today')), 'DESCRIPTION:' + icsText('Open Deadline to see today\'s number and log it. ' + url),
        'URL:' + url, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(g.name || 'Deadline'), 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    saveFile(lines.join('\r\n'), 'deadline-reminders.ics', 'text/calendar');
  }
  function icsText(s) { return String(s).replace(/[\\;,]/g, function (c) { return '\\' + c; }).replace(/\n/g, '\\n'); }
  var framed = (function () { try { return window.top !== window.self; } catch (e) { return true; } })();
  function saveFile(text, name, type) {
    if (framed) { showText(name, text); return; }
    var blob = new Blob([text], { type: type });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  // Inside a sandboxed preview downloads are blocked, so show the file's text with a Copy button instead.
  function showText(name, text) {
    var wrap = document.createElement('div');
    wrap.innerHTML = '<div class="sheet-bg"></div><div class="sheet"><h2>' + esc(name) + '</h2><p class="muted small">Downloads are blocked in this preview. In the installed app this saves a file. You can copy the contents here.</p>' +
      '<textarea readonly rows="8" style="width:100%;background:var(--card2);color:var(--text);border:1px solid var(--line);border-radius:12px;padding:10px;font:12px ui-monospace,monospace"></textarea>' +
      '<div class="btns"><button class="primary" type="button">Copy</button><button class="ghost" type="button">Close</button></div></div>';
    wrap.querySelector('textarea').value = text;
    var bs = wrap.querySelectorAll('button');
    bs[0].onclick = function () { navigator.clipboard.writeText(text).then(function () { bs[0].textContent = 'Copied'; }, function () { wrap.querySelector('textarea').select(); }); };
    bs[1].onclick = wrap.querySelector('.sheet-bg').onclick = function () { wrap.remove(); };
    document.body.appendChild(wrap);
  }
  function enableNotifications() {
    if (!('Notification' in window)) { toast('This browser can\'t show notifications. Use Add to calendar.'); render(); return; }
    Promise.resolve(Notification.requestPermission()).catch(function () {}).then(function () { render(); scheduleNotifications(); });
  }
  var timers = [];
  function scheduleNotifications() {
    timers.forEach(clearTimeout); timers = [];
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    var g = current(); if (!g) return;
    var now = new Date();
    (g.reminders || []).forEach(function (t) {
      var hm = t.split(':'), at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), +hm[0], +hm[1]);
      if (at <= now) return;
      timers.push(setTimeout(function () { notifyNow(); }, at - now));
    });
  }
  function notifyNow() {
    var g = current(); if (!g) return;
    var s = E.summary(g, E.localTodayKey());
    if (s.status !== 'active' || s.isRest || s.todayLeft <= 0) return;
    var body = fmt(s.todayLeft) + ' ' + unit(g) + ' left today · Day ' + s.dayNum + ' · ' + fmt(s.done) + ' done so far';
    var opts = { body: body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'deadline-today' };
    if (navigator.serviceWorker && navigator.serviceWorker.ready) navigator.serviceWorker.ready.then(function (r) { r.showNotification(g.name || 'Deadline', opts); });
    else new Notification(g.name || 'Deadline', opts);
  }

  // ---------- backup ----------
  function exportBackup() { saveFile(JSON.stringify(state, null, 2), 'deadline-backup-' + E.localTodayKey() + '.json', 'application/json'); }
  function importBackup(file) {
    file.text().then(function (txt) {
      var s = JSON.parse(txt);
      if (!s || !Array.isArray(s.goals)) throw new Error('bad');
      var prev = state;
      state = s; save(); ui.tab = 'today'; toast('Backup restored', function () { state = prev; save(); }); render();
    }).catch(function () { toast('That file isn\'t a Deadline backup.'); render(); });
  }

  // ---------- boot ----------
  // Re-render when the day rolls over or the app comes back to the foreground.
  var lastKey = E.localTodayKey();
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !ui.sheet && ui.period == null && ui.tab !== 'edit') { render(); scheduleNotifications(); } });
  setInterval(function () { var k = E.localTodayKey(); if (k !== lastKey) { lastKey = k; if (ui.tab !== 'edit' && !ui.sheet) render(); scheduleNotifications(); } }, 60000);
  if (navigator.storage && navigator.storage.persist && !framed) navigator.storage.persist().catch(function () {});
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && !framed) navigator.serviceWorker.register('sw.js').catch(function () {});
  if (window.DeadlineCloud) window.DeadlineCloud.init({
    state: function () { return state; }, save: save, render: function () { if (ui.tab !== 'edit') render(); }, toast: function (t) { toast(t); },
    replaceGoals: function (goals) { state.goals = goals; if (!goals.some(function (x) { return x.id === state.currentId; })) state.currentId = goals[0] ? goals[0].id : null; save(); },
    pick: function (id) { state.currentId = id; ui.tab = 'today'; ui.who = null; save(); render(); }
  });
  render(); scheduleNotifications();
})();
