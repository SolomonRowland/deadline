// Deadline screens: Today, Calendar, Plan, the deadline form and the slide-up sheets.
// Every function here returns an HTML string and changes nothing; app.js handles the taps.
(function () {
  'use strict';
  var D = window.Deadline, E = D.engine, S = D.store, F = D.fmt;
  var esc = F.esc, num = F.num;

  // ---------- small pieces ----------
  // Line icons, drawn on a 24x24 grid.
  var ICONS = {
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    award: '<circle cx="12" cy="9" r="5.5"/><path class="hi" d="M8.6 13.6L7 21l5-2.6 5 2.6-1.6-7.4"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18"/><path class="hi" d="M8 3v4M16 3v4"/><rect class="hi-fill" x="13.5" y="13.5" width="4" height="4" rx=".6"/>',
    flag: '<path d="M5 21V4h11l-2 4 2 4H5"/>',
    settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4"/>',
    people: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14a4.5 4.5 0 0 1 4.5 4.5"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 21h4"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    size: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>',
    home: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>',
    look: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
    save: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    chevron: '<path d="M9 5l7 7-7 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle class="hi" cx="12" cy="12" r="4.8"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'
  };
  function icon(name) {
    return '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>';
  }
  // The app mark: the DL monogram inside a closing laser ring (same drawing as the app icon, icons/logo.svg).
  function logoMark() {
    return '<svg class="icon mark" viewBox="128 128 768 768" aria-hidden="true">' +
      '<path d="M161.2 593A360 360 0 0 1 512 152" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="44"/>' +
      '<path d="M512 152A360 360 0 1 1 161.2 593" fill="none" stroke="currentColor" stroke-width="44"/>' +
      '<path class="mark-core" d="M512 152A360 360 0 1 1 161.2 593" fill="none" stroke-width="15"/>' +
      '<circle class="mark-tip" cx="161.2" cy="593" r="34"/>' +
      '<g class="mark-d"><path fill-rule="evenodd" d="M269.2 346.8H482.8L546.8 410.8V546.8L482.8 610.8H269.2ZM330 407.6V550H457.6L486 521.6V436L457.6 407.6Z"/>' +
      '<path d="M567.6 405.2H628.4V580.6L592.6 616.4H754.8L694 677.2H445.8L567.6 555.4Z"/></g></svg>';
  }
  function brand() { return '<div class="brand"><span class="wordmark">DEAD<b>LINE</b></span></div>'; }

  // A thin laser progress line. `percent` is 0-100.
  function bar(percent, done, thick) {
    var width = Math.max(0, Math.min(100, percent)).toFixed(1);
    return '<div class="bar' + (done ? ' done' : '') + (thick ? ' thick' : '') + '"><i style="width:' + width + '%"></i></div>';
  }
  function ring(fraction, inner) {
    var r = 54, around = 2 * Math.PI * r;
    var gap = around * (1 - Math.max(0, Math.min(1, fraction)));
    return '<div class="ring"><svg viewBox="0 0 128 128"><circle class="ring-bg" cx="64" cy="64" r="' + r + '"/>' +
      '<circle class="ring-fg" cx="64" cy="64" r="' + r + '" stroke-dasharray="' + around.toFixed(1) + '" stroke-dashoffset="' + gap.toFixed(1) + '"/></svg>' +
      '<div class="ring-in">' + inner + '</div></div>';
  }
  // Ahead or behind, from a summary. Today's number done with a shortfall still being spread out: On Track.
  function paceText(s) {
    var aheadBy = s.aheadBy;
    if (s.done >= s.target) return { text: 'Goal Reached', cls: 'good' };
    // Counting big ones: only "is the next one overdue" matters, not a fraction of a summit.
    if (s.kind === 'count') return s.overdue ? { text: 'Behind', cls: 'bad' } : { text: 'On pace', cls: '' };
    var near = s.plan.decimals ? 0.05 : 0.5, show = function (n) { return num(s.plan.decimals ? Math.round(n * 10) / 10 : Math.round(n)); };
    if (s.onPlanToday && aheadBy < near) return { text: 'On Track', cls: 'good' };
    if (Math.abs(aheadBy) < near) return { text: 'On pace', cls: '' };
    return aheadBy > 0 ? { text: show(aheadBy) + ' ahead', cls: 'good' } : { text: show(-aheadBy) + ' behind', cls: 'bad' };
  }

  // ---------- frame ----------
  function header(goal) {
    var endYear = E.parts(E.keyToDay(goal.end)).y;
    return '<header class="top"><div class="chrome-clip">' + laserCopy() + '</div><div class="top-row">' + brand() +
      '<button class="gear' + (S.ui.tab === 'settings' ? ' on' : '') + '" data-act="tab" data-tab="settings" aria-label="' + (S.ui.update ? 'Settings, update ready' : 'Settings') + '">' + icon('gear') + (S.ui.update ? '<span class="gear-dot"></span>' : '') + '</button></div>' +
      '<button class="goal-switch" data-act="switch" aria-label="Switch goal">' +
      '<span class="goal-name">' + esc(goal.name || 'My deadline') + ' <span class="caret">▾</span></span>' +
      '<span class="goal-sub">' + num(+goal.target) + (goal.unit ? ' ' + esc(F.unit(goal, +goal.target)) : '') + ' by ' + esc(F.shortDate(goal.end)) + ', ' + endYear + '</span>' +
      '</button></header>';
  }
  // A copy of the background laser lines for the header and tab bar (see .chrome-fx in the styles).
  // The bars are plain now: no copy of the laser lines inside them.
  function laserCopy() { return ''; }
  function nav(tab) {
    var tabs = [['today', 'Today', logoMark()], ['calendar', 'Calendar', icon('calendar')], ['goals', 'Goals', icon('target')]];
    return '<nav class="tabs">' + laserCopy() + tabs.map(function (t) {
      return '<button class="' + (tab === t[0] ? 'on' : '') + '" data-act="tab" data-tab="' + t[0] + '">' + t[2] + '<span>' + t[1] + '</span></button>';
    }).join('') + '</nav>';
  }
  // Shown while looking at a teammate's progress instead of your own.
  function viewingBanner(goal) {
    var who = S.viewedUser(goal);
    if (!who || who === S.me()) return '';
    return '<div class="viewing"><span>Viewing <b>' + esc(D.cloud.nameOf(who)) + '</b>\'s progress</span>' +
      (S.takesPart(goal) ? '<button class="link" data-act="who" data-user="">Back to Mine</button>' : '') + '</div>';
  }
  function toast(t) {
    if (!t) return '';
    return '<div class="toast" role="status">' + esc(t.text) + (t.undo ? ' <button data-act="undo">Undo</button>' : '') + '</div>';
  }

  // ---------- Today ----------
  // `goal` is the deadline as stored; `view` is the same deadline with the viewed person's numbers.
  // With two or more goals running, Today opens with one line per goal: what each still needs today.
  // Tapping a line switches to that goal; everything below is that goal's own Today, as before.
  function allToday(goal) {
    if (S.ui.who) return '';
    var todayKey = E.localTodayKey(), rows = [], need = 0;
    S.state.goals.forEach(function (g) {
      if (!S.takesPart(g)) return;
      var s = E.summary(g, todayKey);
      if (s.status !== 'active' || s.done >= s.target) return;
      var owes = !s.isRest && s.todayLeft > 0, line, frac;
      if (s.kind === 'count') { line = (s.overdue ? '<span class="bad-t">Next One Overdue</span>' : 'Next One Due ' + esc(F.shortDate(s.nextDue))) + ' · ' + num(s.done) + ' of ' + num(s.target); frac = s.target ? s.done / s.target : 0; }
      else if (s.isRest) { line = 'Day Off'; frac = 1; }
      else if (owes) { line = '<b>' + num(s.todayLeft) + '</b> left of ' + num(s.todayTarget) + ' ' + esc(F.unit(g, s.todayTarget)); frac = s.todayTarget ? s.doneToday / s.todayTarget : 0; }
      else { line = (s.todayTarget > 0 ? num(s.doneToday) + ' of ' + num(s.todayTarget) + ' ' + esc(F.unit(g, s.todayTarget)) : 'Nothing due today'); frac = 1; }
      if (owes) need++;
      rows.push('<li><button class="all-row' + (g.id === goal.id ? ' cur' : '') + (s.kind === 'count' ? ' loose' : owes ? '' : ' ok') + '" data-act="pick" data-id="' + esc(g.id) + '">' +
        '<span class="all-mark">' + (owes || s.kind === 'count' ? '' : '✓') + '</span>' +
        '<span class="all-text"><b>' + esc(g.name || 'Untitled') + '</b><span class="small">' + line + '</span>' +
        '<span class="all-bar"><i style="width:' + Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%"></i></span></span>' + icon('chevron') + '</button></li>');
    });
    if (rows.length < 2) return '';
    return '<section class="card all-today"><div class="card-head"><h2>All Goals Today</h2><span class="pill' + (need ? '' : ' good') + '">' +
      (need ? num(need) + ' of ' + num(rows.length) + ' to do' : 'All covered') + '</span></div><ul class="list">' + rows.join('') + '</ul></section>';
  }
  function today(goal, view, s) { return (D.settings ? D.settings.whatsNewCard() : '') + allToday(goal) + todayOne(goal, view, s); }
  function todayOne(goal, view, s) {
    if (s.status === 'before') {
      return '<section class="hero"><div class="kicker">Starts ' + esc(F.longDate(view.start)) + '</div>' +
        '<div class="big">' + num(s.daysUntilStart) + '</div><div class="big-sub">' + (s.daysUntilStart === 1 ? 'day' : 'days') + ' to go</div></section>' +
        '<section class="card"><p>' + firstTarget(view, s) + ' Open it on the Goals tab to see ' + (s.kind === 'count' ? 'it all.' : 'the checkpoints ahead.') + '</p></section>';
    }
    var h = '<section class="hero"><div class="kicker">' + (s.train && s.status === 'active' ? 'Week ' + num(s.train.n) + ' of ' + num(s.train.of) + ' · ' + PHASES[s.train.phase]
      : 'Day ' + num(Math.min(s.dayNum, s.totalDays)) + ' of ' + num(s.totalDays)) + '</div>' +
      '<div class="big">' + num(s.done) + '</div><div class="big-sub">' + (view.unit ? esc(F.unit(view, s.done)) + ' ' : '') + 'completed</div>' +
      bar(s.percent, s.percent >= 100, true) +
      '<div class="hero-foot"><span>' + F.percent(s.percent, 1) + '</span><span>' + num(s.remaining) + ' to go</span></div></section>';
    if (s.status === 'after') {
      return h + '<section class="card"><h2>' + (s.remaining <= 0 ? 'You Made It' : 'Deadline Passed') + '</h2>' +
        '<p>' + num(s.done) + ' of ' + num(s.target) + ' ' + esc(F.unit(view, s.target)) + '. Add your next goal on the Goals tab.</p></section>' + reportCard(view, s) + statsCard(s);
    }
    h += recapCard(view, s) + reportCard(view, s) + todayCard(goal, s) + D.views.team(goal, s.todayKey, true);
    s.periods.forEach(function (p, i) { h += periodCard(s, p, i); });
    if (S.canEdit(goal) && s.kind !== 'event') h += '<button class="add-sub" data-act="add-sub">+ Add a Sub-Deadline</button>';
    return h + statsCard(s);
  }

  // Before a goal starts: what the first working day asks for.
  function firstTarget(view, s) {
    if (s.kind === 'count') return '<b>' + num(s.target) + ' ' + esc(F.unit(view, s.target)) + '</b> to do by ' + esc(F.longDate(view.end)) + '.';
    var day = s.plan.start;
    while (day < s.plan.end && !E.isActive(s.plan, day)) day++;
    return 'Your first ' + (day === s.plan.start ? 'day\'s target' : 'target, on ' + esc(F.longDate(E.dayToKey(day))) + ',') + ' will be <b>' + num(s.targets[day]) + ' ' + esc(F.unit(view, s.targets[day])) + '</b>.';
  }

  // On the first day of each week: how last week went and what this week asks for. Dismissed per goal per week.
  var RECAP_KEY = 'deadline.recapSeen';
  function recapCard(goal, s) {
    var p = s.plan, dow = E.parts(s.today).dow, weekStart = goal.weekStart === 0 ? 0 : 1;
    if (dow !== weekStart || s.status !== 'active' || s.today - 1 < p.start || s.kind === 'count' || s.done >= s.target) return '';
    var seen = {};
    try { seen = JSON.parse(localStorage.getItem(RECAP_KEY) || '{}'); } catch (e) { /* show it */ }
    if (seen[goal.id] === s.todayKey) return '';
    var from = Math.max(p.start, s.today - 7), to = s.today - 1;
    var done = E.doneThrough(p, to) - E.doneThrough(p, from - 1);
    var planned = E.paceThrough(p, to) - E.paceThrough(p, from - 1);
    if (!p.decimals) planned = Math.round(planned);
    var best = 0, bestDay = null, d;
    for (d = from; d <= to; d++) { var v = +(goal.logs || {})[E.dayToKey(d)] || 0; if (v > best) { best = v; bestDay = d; } }
    var next = 0;
    for (d = s.today; d <= Math.min(s.today + 6, p.end); d++) next += s.targets[d] || 0;
    var made = done >= planned - (p.decimals ? 0.05 : 0.5);
    // Where a short week goes: nowhere if they're still ahead overall, else by the goal's own setting.
    var then = E.doneThrough(p, to) >= E.paceThrough(p, to) - 0.5 ? 'You\'re still on pace overall.' : p.mode === 'next' ? 'It\'s added to your next day.' : 'It\'s spread over the days ahead.';
    var line = [];
    if (best > 0) line.push('Best Day ' + num(best) + ' on ' + F.DOW[E.parts(bestDay).dow]);
    if (s.stats.streak > 1) line.push(num(s.stats.streak) + '-day streak');
    return '<section class="card recap"><div class="card-head"><h2>Last Week</h2>' +
      '<button class="recap-x" data-act="recap-close" data-id="' + esc(goal.id) + '" aria-label="Dismiss">' + icon('close') + '</button></div>' +
      '<p class="muted small">' + esc(F.shortDate(E.dayToKey(from))) + ' – ' + esc(F.shortDate(E.dayToKey(to))) + '</p>' +
      '<div class="period-nums"><span class="n">' + num(done) + '</span> / ' + num(planned) + ' ' + esc(F.unit(goal, planned)) + '</div>' +
      '<p class="small">' + (made ? '<b class="good-t">On plan.</b> ' : '<b class="bad-t">' + num(planned - done) + ' short.</b> ' + then + ' ') +
      (line.length ? esc(line.join(' · ')) + '.' : '') + '</p>' +
      (next > 0 ? '<p class="small">This week: <b>' + num(next) + ' ' + esc(F.unit(goal, next)) + '</b>.</p>' : '') + '</section>';
  }
  function todayCard(goal, s) {
    var inner, fraction = s.todayTarget ? s.doneToday / s.todayTarget : (s.doneToday ? 1 : 0);
    if (s.isRest) {
      inner = '<div class="ring-big">Rest</div><div class="ring-sub">' + (s.doneToday ? num(s.doneToday) + ' logged anyway' : 'day off') + '</div>';
      fraction = 1;
    } else if (s.done >= s.target) {
      inner = '<div class="ring-big ring-word">Goal Reached</div><div class="ring-sub">' + num(s.done) + ' of ' + num(s.target) + '</div>';
      fraction = 1;
    } else if (s.kind === 'count') {
      inner = '<div class="ring-big">' + num(s.remaining) + '</div><div class="ring-sub">to go</div>';
      fraction = s.target ? s.done / s.target : 0;
    } else if (!(s.todayTarget > 0)) {
      inner = '<div class="ring-big ring-word">All Clear</div><div class="ring-sub">Nothing due today</div>';
    } else if (s.todayLeft <= 0) {
      inner = '<div class="ring-big ring-word">Completed</div><div class="ring-sub">' + num(s.doneToday) + ' of ' + num(s.todayTarget) + '</div>';
    } else {
      inner = '<div class="ring-big">' + num(s.todayLeft) + '</div><div class="ring-sub">left of ' + num(s.todayTarget) + '</div>';
    }
    var count = s.kind === 'count', pace = paceText(s);
    var h = '<section class="card today"><div class="card-head"><h2>' + (count ? 'So Far' : 'Today') + '</h2>' +
      (s.dayNum > 1 ? '<span class="pill ' + pace.cls + '">' + pace.text + '</span>' : '') + '</div>' + ring(fraction, inner);
    if (count && s.nextDue) {
      h += '<p class="next-due' + (s.overdue ? ' bad-t' : '') + '">' + (s.overdue ? 'The next one was due ' : 'Next one due by ') + '<b>' + esc(F.longDate(s.nextDue)) + '</b></p>';
    }
    if (S.canLog(goal)) {
      h += '<form class="log' + (count ? ' log-count' : '') + '" data-form="log">' +
        (count ? '<input id="winname" class="win-name" maxlength="60" autocomplete="off" placeholder="Which one? (optional)" aria-label="Name of this one">' : '') +
        '<input id="amount" type="text" inputmode="decimal" autocomplete="off" class="num" ' + (count ? 'value="1"' : 'placeholder="How many?"') + ' aria-label="How many did you do">' +
        '<button class="primary" type="submit">Add</button>' + extraInputs(goal, null) + '</form>' +
        (count ? '' : '<div class="chips">' + D.settings.quickButtons(goal).map(function (n) { return '<button data-act="quick" data-n="' + n + '">+' + num(n) + '</button>'; }).join('') + '</div>') +
        '<div class="row-links"><button class="link" data-act="day" data-key="' + s.todayKey + '">Edit Today</button>' +
        (s.offStanding || count ? '' : '<button class="link" data-act="rest-toggle" data-key="' + s.todayKey + '">' + (s.isRest ? 'Cancel Day Off' : 'Take Today Off') + '</button>') + '</div>';
    }
    return h + '</section>';
  }
  // Inputs for the extra things a goal tracks (minutes, weight). `values` fills them in for a day being edited.
  function extraInputs(goal, values) {
    var xs = (goal.extras || []).filter(function (x) { return x && x.name; });
    if (!xs.length) return '';
    return '<div class="extras-row">' + xs.map(function (x) {
      return '<label>' + esc(x.name) + '<input type="text" inputmode="decimal" autocomplete="off" class="num" data-extra="' + esc(x.id) + '" value="' +
        (values && values[x.id] ? esc(F.inputNum(values[x.id])) : '') + '" placeholder="Optional"></label>';
    }).join('') + '</div>';
  }

  // "3 active days left after today" once today's number is done, "4 active days left, counting today" before.
  function periodDays(p) {
    return F.plural(p.leftNow, 'active day') + ' left' + (p.todayCounts ? ', counting today' : ' after today');
  }
  function periodCard(s, p, index) {
    // The deadline and your own checkpoints are running totals from day one; the rest cover their own dates.
    var running = p.kind === 'final' || p.kind === 'custom';
    var shown = p.doneIn, outOf = p.planned;
    var range = running ? 'by ' + F.longDate(p.endKey) : F.shortDate(p.startKey) + ' – ' + F.shortDate(p.endKey);
    var line;
    if (s.done >= s.target) line = '<b class="good-t">Goal reached.</b>';
    else if (p.met) line = '<b class="good-t">Covered.</b> Anything extra counts toward what\'s next.';
    else if (p.activeLeft <= 0) line = num(p.need) + ' still owed' + (E.activeBetween(s.plan, s.today, s.plan.end) > 0 ? '. It rolls into the next checkpoint.' : ', with no active days left before the deadline.');
    else if (s.kind === 'count') line = '<b>' + num(p.need) + '</b> to go by ' + esc(F.shortDate(p.endKey));
    else line = '<b>' + num(p.need) + '</b> to go · ' + periodDays(p) + ' · <b>' + num(p.paceNow) + ' a day</b>' +
      (p.carried > 0 ? '<span class="carried">Includes ' + num(p.carried) + ' carried over from earlier.</span>' : '');
    return '<section class="card period" data-act="period" data-index="' + index + '" role="button" tabindex="0">' +
      '<div class="card-head"><h3>' + esc(p.name) + '</h3><span class="muted small">' + esc(range) + ' ›</span></div>' +
      '<div class="period-nums"><span class="n">' + num(shown) + '</span><span class="muted"> of ' + num(outOf) + '</span></div>' +
      bar(outOf ? shown / outOf * 100 : 100, p.met) + '<p class="period-line">' + line + '</p></section>';
  }

  function statsCard(s) {
    if (s.dayNum < 2 || !s.stats.daysCounted || s.kind === 'count') return '';
    var st = s.stats;
    var h = '<section class="card"><h2>So Far</h2><div class="stats">' +
      '<div><b>' + F.short(st.streak) + '</b><span>day streak</span></div>' +
      '<div><b>' + F.short(st.bestDay) + '</b><span>best day</span></div>' +
      '<div><b>' + F.short(st.daysHit) + '/' + F.short(st.daysCounted) + '</b><span>days hit</span></div></div>';
    if (s.projected != null && s.status === 'active' && s.done < s.target) {
      h += '<p class="muted small">At your average of ' + num(s.avgPerActiveDay, s.plan.decimals) + ' per active day you\'d finish with about <b>' + num(Math.round(s.projected)) + '</b>.</p>';
    }
    return h + '</section>';
  }

  // Everyone taking part in a shared deadline, side by side.
  // On Today a big team shows its top five (plus you and whoever you're viewing); the goal page lists everyone.
  var TEAM_SHORT = 5;
  function team(goal, todayKey, short) {
    if (!S.shared(goal) || !goal.people) return '';
    var ids = Object.keys(goal.people).filter(function (id) { return goal.people[id].role !== 'viewer'; });
    if (ids.length < 2 && S.takesPart(goal)) return '';
    var viewed = S.viewedUser(goal);
    var rows = ids.map(function (id) {
      var person = goal.people[id];
      return { id: id, s: E.summary(Object.assign({}, goal, { logs: person.logs || {}, restDays: person.restDays || {} }), todayKey) };
    }).sort(function (a, b) { return b.s.done - a.s.done; });
    var shown = rows, hidden = 0;
    if (short && rows.length > TEAM_SHORT + 1) {
      shown = rows.filter(function (row, i) { return i < TEAM_SHORT || row.id === S.me() || row.id === viewed; });
      hidden = rows.length - shown.length;
    }
    return '<section class="card team"><h2>Team</h2><ul class="list">' + shown.map(function (row) {
      var s = row.s, live = s.status === 'active';
      var todayText = !live ? '' : s.kind === 'count' ? num(s.done) + ' of ' + num(s.target) : s.isRest ? 'Day Off' : s.done >= s.target ? (s.doneToday ? num(s.doneToday) + ' today' : '') : num(s.doneToday) + ' / ' + num(s.todayTarget) + ' today';
      var pace = live && s.dayNum > 1 ? paceText(s) : { text: '', cls: '' };
      return '<li><button class="mate' + (row.id === viewed ? ' cur' : '') + '" data-act="who" data-user="' + row.id + '">' +
        '<span class="mate-row"><b>' + esc(D.cloud.nameOf(row.id)) + '</b><span class="mate-go"><span class="n">' + num(s.done) + '</span>' + icon('chevron') + '</span></span>' +
        bar(s.percent, s.percent >= 100) +
        '<span class="mate-row muted small"><span>' + todayText + '</span><span class="' + (pace.cls ? pace.cls + '-t' : '') + '">' + pace.text + '</span></span></button></li>';
    }).join('') + '</ul>' +
      (hidden ? '<button class="ghost team-all" data-act="team-all">See All ' + num(rows.length) + '</button>' : '') +
      '<p class="muted small">Tap someone to see their days.</p></section>';
  }

  // ---------- Calendar ----------
  function calendar(view, s) {
    var plan = s.plan, ui = S.ui, weekStart = view.weekStart === 0 ? 0 : 1;
    if (!ui.calMonth) {
      var shown = E.parts(Math.min(Math.max(s.today, plan.start), plan.end));
      ui.calMonth = [shown.y, shown.m];
    }
    var year = ui.calMonth[0], month = ui.calMonth[1];
    var first = E.keyToDay(year + '-' + (month < 9 ? '0' : '') + (month + 1) + '-01');
    var daysInMonth = E.parts(first + 31 - E.parts(first + 31).d).d;
    var lastOfMonth = first + daysInMonth - 1;
    var reminders = D.reminders.prefs().reminders, hasReminder = {};
    reminders.forEach(function (r) { hasReminder[r.date] = true; });
    var h = '<section class="card cal"><div class="cal-top"><button class="add-btn" data-act="rem-new">' + icon('plus') + 'Add Reminder</button></div><div class="cal-head">' +
      '<button data-act="cal" data-step="-1" aria-label="Previous month"' + (first <= plan.start ? ' disabled' : '') + '>‹</button>' +
      '<h2>' + E.monthName(first) + ' ' + year + '</h2>' +
      '<button data-act="cal" data-step="1" aria-label="Next month"' + (lastOfMonth >= plan.end ? ' disabled' : '') + '>›</button></div><div class="cal-grid">';
    for (var i = 0; i < 7; i++) h += '<div class="dow">' + F.DOW[(i + weekStart) % 7].slice(0, 2) + '</div>';
    for (i = (E.parts(first).dow - weekStart + 7) % 7; i > 0; i--) h += '<div></div>';
    var isCheckpoint = {};
    plan.checkpoints.forEach(function (cp) { isCheckpoint[cp.day] = true; });
    for (var day = first; day <= lastOfMonth; day++) {
      var key = E.dayToKey(day), inRange = day >= plan.start && day <= plan.end;
      var active = E.isActive(plan, day), logged = +(view.logs[key] || 0), target = s.targets[day] || 0;
      var cls = 'day', value = '';
      if (!inRange) cls += ' out';
      else if (!active) { cls += ' rest'; value = logged ? num(logged) : ''; }
      else if (day > s.today) { cls += ' future'; value = s.kind === 'count' || s.done >= s.target ? '' : num(target); }
      else {
        var made = logged > 0 && logged >= target - 1e-9;
        if (day < s.today) cls += made ? ' met' : logged > 0 ? ' part' : target > 0 ? ' miss' : '';
        else if (made) cls += ' met';
        value = s.kind === 'count' && !logged ? '' : num(logged);
      }
      if (day === s.today) cls += ' now';
      if (isCheckpoint[day]) cls += ' cp';
      if (hasReminder[key]) cls += ' has-rem';
      h += '<button class="' + cls + '" data-act="day" data-key="' + key + '"' + (inRange ? '' : ' disabled') + '>' +
        '<span class="dn">' + E.parts(day).d + '</span><span class="dv">' + value + '</span></button>';
    }
    var count = s.kind === 'count', mine = S.canLog(S.current());
    return h + '</div><div class="legend"><span class="lg met">' + (count ? 'Done' : 'Hit') + '</span>' +
      (count ? '' : '<span class="lg part">Partial</span><span class="lg miss">Missed</span><span class="lg rest">Off</span>') + '<span class="lg cp">Checkpoint</span></div>' +
      '<p class="muted small">Past days show what was logged. ' + (count || s.done >= s.target ? '' : 'Future days show the target if every day from today is hit. ') +
      (mine ? 'Tap a day to log it' + (count ? '.' : ' or take it off.') : 'Tap a day to see it.') + '</p></section>' +
      reminderList(reminders, s.todayKey);
  }
  // Upcoming one-time reminders.
  function reminderList(reminders, todayKey) {
    var ahead = reminders.filter(function (r) { return r.date >= todayKey; }).sort(function (a, b) { return (a.date + a.time) < (b.date + b.time) ? -1 : 1; });
    if (!ahead.length) return '';
    return '<section class="card"><h2>Reminders</h2><ul class="list">' + ahead.map(reminderRow).join('') + '</ul></section>';
  }
  function reminderRow(r) {
    return '<li class="rem-row"><span class="rem-bell">' + icon('bell') + '</span><span class="rem-text"><b>' + esc(F.shortDate(r.date)) + ', ' + esc(timeLabel(r.time)) + '</b>' +
      (r.note ? '<span class="muted small">' + esc(r.note) + '</span>' : '') + '</span>' +
      '<button class="link" data-act="rem-ics" data-id="' + esc(r.id) + '">Calendar</button>' +
      '<button class="link danger" data-act="rem-del" data-id="' + esc(r.id) + '">Remove</button></li>';
  }
  function timeLabel(hhmm) {
    var p = String(hhmm).split(':'), h = +p[0];
    return (h % 12 || 12) + ':' + p[1] + (h < 12 ? ' AM' : ' PM');
  }
  function reminderSheet(date) {
    return sheet('Add Reminder', '<h2>Add Reminder</h2><form class="form" data-form="reminder">' +
      '<div class="two"><label>Date<input type="date" name="date" value="' + esc(date || E.localTodayKey()) + '" required></label>' +
      '<label>Time<input type="time" name="time" required></label></div>' +
      '<label>Note<input name="note" maxlength="120" placeholder="What should it say?"></label>' +
      '<p class="muted small">Arrives as a notification. Tap Calendar next to it afterwards to also add it to your phone\'s calendar.</p>' +
      '<div class="btns"><button class="ghost" type="button" data-act="close">Close</button><button class="primary" type="submit">Save</button></div></form>', true);
  }

  // ---------- Goals ----------
  function goalsList() {
    var todayKey = E.localTodayKey(), goals = S.state.goals;
    var h = '<div class="page-head row"><h1 class="page-title">Goals</h1><button class="add-btn" data-act="new">' + icon('plus') + 'Add Goal</button></div>';
    if (!goals.length) return h + '<section class="card"><p class="muted">No goals yet. Tap Add Goal to set one.</p></section>';
    // Active on top (soonest deadline first), then ones that haven't started, then finished ones (newest first).
    var groups = { active: [], upcoming: [], finished: [] };
    goals.forEach(function (g) {
      var s = E.summary(g, todayKey);
      var where = s.status === 'before' ? 'upcoming' : s.status === 'after' || s.done >= s.target ? 'finished' : 'active';
      groups[where].push({ g: g, s: s });
    });
    groups.active.sort(function (a, b) { return a.g.end < b.g.end ? -1 : a.g.end > b.g.end ? 1 : 0; });
    groups.upcoming.sort(function (a, b) { return a.g.start < b.g.start ? -1 : a.g.start > b.g.start ? 1 : 0; });
    groups.finished.sort(function (a, b) { return a.g.end > b.g.end ? -1 : a.g.end < b.g.end ? 1 : 0; });
    [['active', 'Active'], ['upcoming', 'Upcoming'], ['finished', 'Finished']].forEach(function (grp) {
      var list = groups[grp[0]];
      if (!list.length) return;
      h += '<h2 class="group">' + grp[1] + ' <span class="group-count">' + list.length + '</span></h2>' + list.map(function (x) { return goalCard(x.g, x.s); }).join('');
    });
    return h;
  }
  function goalCard(g, s) {
    var theirs = S.shared(g) && g.ownerId !== S.me();
    var foot = s.status === 'before' ? 'Starts ' + F.shortDate(g.start)
      : s.done >= s.target ? 'Goal Reached' + (s.status === 'after' ? '' : ' · ' + F.plural(E.keyToDay(g.end) - E.keyToDay(E.localTodayKey()), 'day') + ' to spare')
      : s.status === 'after' ? 'Ended ' + F.shortDate(g.end) + ' · ' + num(s.target - s.done) + ' short'
      : 'Day ' + num(s.dayNum) + ' of ' + num(s.totalDays) + (s.kind === 'count' ? (s.overdue ? ' · Next one overdue' : ' · Next one due ' + F.shortDate(s.nextDue)) : s.isRest ? ' · Day off' : s.todayLeft > 0 ? ' · ' + num(s.todayLeft) + ' left today' : ' · Today covered');
    return '<button class="card goal-card' + (g.id === S.state.currentId ? ' cur' : '') + (s.done >= s.target ? ' done' : '') + '" data-act="open-goal" data-id="' + esc(g.id) + '">' +
      '<span class="goal-card-top"><b>' + esc(g.name || 'Untitled') + '</b><span class="goal-pct">' + F.percent(s.percent) + '</span></span>' +
      '<span class="muted small">' + num(s.done) + ' of ' + num(s.target) + ' ' + esc(F.unit(g, s.target)) + ' by ' + esc(F.shortDate(g.end)) + ', ' + E.parts(E.keyToDay(g.end)).y +
      (theirs ? ' · ' + esc(D.cloud.nameOf(g.ownerId)) + '\'s' : '') + '</span>' +
      bar(s.percent, s.percent >= 100) + '<span class="small">' + foot + '</span>' + V_chev() + '</button>';
  }
  function V_chev() { return '<span class="goal-chev">' + icon('chevron') + '</span>'; }

  // One goal's page: progress, sub-deadlines, the chart, the days ahead, days off and checkpoints.
  function goalPage(goal, view, s) {
    var pace = paceText(s);
    var h = '<div class="page-head"><div class="page-bar"><button class="back" data-act="goals-back">' + icon('back') + '<span>Goals</span></button>' +
      (S.canEdit(goal) ? '<button class="edit-btn" data-act="edit">Edit</button>' : '') + '</div>' +
      '<h1 class="page-title">' + esc(goal.name || 'Untitled') + '</h1></div>' +
      '<section class="card"><div class="card-head"><span class="kicker">' + (s.status === 'before' ? 'Starts ' + esc(F.longDate(view.start))
        : s.status === 'after' ? 'Ended ' + esc(F.longDate(view.end)) : 'Day ' + num(s.dayNum) + ' of ' + num(s.totalDays)) + '</span>' +
      (s.status === 'active' && s.dayNum > 1 ? '<span class="pill ' + pace.cls + '">' + pace.text + '</span>' : '') + '</div>' +
      '<div class="period-nums"><span class="n">' + num(s.done) + '</span><span class="muted"> / ' + num(s.target) + ' ' + esc(F.unit(view, s.target)) + '</span></div>' +
      bar(s.percent, s.percent >= 100, true) + '<div class="hero-foot"><span>' + F.percent(s.percent, 1) + '</span><span>' + num(s.remaining) + ' to go · by ' + esc(F.shortDate(view.end)) + '</span></div></section>';
    h += reportCard(view, s);
    h += team(goal, s.todayKey);
    s.periods.forEach(function (p, i) { if (p.kind !== 'final') h += periodCard(s, p, i); });
    h += plan(goal, view, s);
    h += '<section class="rows">' +
      '<button class="set-row" data-act="page" data-page="people"><span class="set-icon">' + icon('people') + '</span><span class="set-text"><b>People and Sharing</b><span>' + esc(D.cloud.peopleLine(goal)) + '</span></span>' + icon('chevron') + '</button>' +
      (S.canLog(goal) && s.kind !== 'count' ? '<button class="set-row" data-act="page" data-page="quick"><span class="set-icon">' + icon('plus') + '</span><span class="set-text"><b>Quick-Add Buttons</b><span>' +
        D.settings.quickButtons(goal).map(function (n) { return '+' + num(n); }).join('  ') + '</span></span>' + icon('chevron') + '</button>' : '') + '</section>';
    return h;
  }

  // Every week of a training goal: what it asks for and what was done.
  function trainingCard(view, s) {
    var p = s.plan, weeks = E.trainingWeeks(view);
    if (!weeks.length) return '';
    return '<section class="card"><h2>Training Weeks</h2><ul class="list week-list">' + weeks.map(function (w) {
      var done = E.doneThrough(p, w.endDay) - E.doneThrough(p, w.startDay - 1), near = p.decimals ? 0.05 : 0.5, past = w.endDay < s.today, now = !past && w.startDay <= s.today;
      return '<li class="' + (now ? 'now' : past ? 'past' : '') + '"><span class="span-name"><b>Week ' + w.n + (now ? ' · this week' : '') + '</b><span class="muted small">' +
        esc(F.shortDate(E.dayToKey(w.startDay))) + ' to ' + esc(F.shortDate(E.dayToKey(w.endDay))) + ' · ' + PHASES[w.phase] + '</span></span>' +
        '<span class="span-nums"><b' + (past && done < w.amount - near ? ' class="short"' : '') + '>' + (past || now ? num(done) + ' / ' : '') + num(w.amount) + '</b><span class="muted small">' + esc(F.unit(view, w.amount)) + '</span></span></li>';
    }).join('') + '</ul><p class="muted small">Weeks climb to your biggest week, then ease off before the day. Each day\'s number is that week\'s amount shared over the days you train.</p></section>';
  }
  // Each one logged on a count goal, newest first.
  function winsCard(view, s) {
    var keys = Object.keys(view.logs || {}).filter(function (k) { return +view.logs[k] > 0; }).sort().reverse();
    var h = '<section class="card"><h2>The Ones You\'ve Done</h2>';
    if (!keys.length) return h + '<p class="muted">Nothing logged yet. Add your first on the Today tab, or tap a day on the Calendar.</p></section>';
    return h + '<ul class="list">' + keys.map(function (k) {
      var note = ((view.more || {})[k] || {}).note;
      return '<li><button class="li-btn" data-act="day" data-key="' + k + '"><span>' + esc(note || F.unit(view, +view.logs[k])) + ' <span class="muted small">· ' + esc(F.longDate(k)) + '</span></span>' +
        '<span>' + num(view.logs[k]) + '</span></button></li>';
    }).join('') + '</ul></section>';
  }
  function plan(goal, view, s) {
    var p = s.plan;
    var from = Math.max(s.today, p.start), day, i;
    var h = history(view, s);
    if (s.kind === 'event') h += trainingCard(view, s);
    if (s.kind === 'count') return h + winsCard(view, s);
    if (s.status === 'after' || s.done >= s.target) return h;   // nothing left to plan
    h += '<section class="card"><h2>Next 7 Days</h2><ul class="list">';
    for (day = from, i = 0; day <= p.end && i < 7; day++, i++) {
      var key = E.dayToKey(day), active = E.isActive(p, day);
      h += '<li><button class="li-btn" data-act="day" data-key="' + key + '"><span>' + esc(F.dayLabel(key, s.todayKey)) + '</span>' +
        '<span class="' + (active ? '' : 'muted') + '">' + (active ? num(s.targets[day]) + ' ' + esc(F.unit(view, s.targets[day])) : 'Day Off') + '</span></button></li>';
    }
    h += '</ul></section>';

    if (S.canLog(goal) && s.status !== 'after') {
      var fromKey = E.dayToKey(from);
      h += '<section class="card"><h2>Plan Days Off</h2>' +
        '<p class="muted small">Pick the days you\'ll be busy. Their share moves to the other days before the same checkpoint, so every week, month and the final total still add up.</p>' +
        '<form class="offform" data-form="offrange">' +
        '<label>From<input type="date" name="from" value="' + fromKey + '" min="' + esc(view.start) + '" max="' + esc(view.end) + '" required></label>' +
        '<label>To<input type="date" name="to" value="' + fromKey + '" min="' + esc(view.start) + '" max="' + esc(view.end) + '" required></label>' +
        '<div class="btns"><button class="primary" type="submit" name="mode" value="off">Take Off</button>' +
        '<button class="ghost" type="submit" name="mode" value="on">Back On</button></div></form>';
      var ahead = Object.keys(view.restDays || {}).filter(function (k) { return view.restDays[k] && E.keyToDay(k) >= s.today; }).sort();
      if (ahead.length) {
        h += '<p class="small">Days off ahead: ' + ahead.slice(0, 12).map(function (k) { return '<span class="tag">' + esc(F.shortDate(k)) + '</span>'; }).join(' ') +
          (ahead.length > 12 ? ' +' + (ahead.length - 12) + ' more' : '') + '</p>';
      }
      h += '</section>';
    }

    // Each upcoming checkpoint with what the stretch leading up to it asks for.
    var whole = function (x) { return p.decimals ? Math.round(x * 10) / 10 : Math.round(x); };
    var upcoming = p.checkpoints.filter(function (cp) { return cp.day >= s.today; });
    var stretchStart = from;
    h += '<section class="card"><h2>Checkpoints Ahead</h2><ul class="list">';
    upcoming.slice(0, 24).forEach(function (cp) {
      var names = cp.labels.concat(cp.cadences.map(function (index) { return E.cadenceLabel(view.cadences[index]); }));
      if (cp.isFinal) names.unshift('Deadline');
      var owed = 0;
      for (var d = stretchStart; d <= cp.day; d++) owed += d === s.today ? s.todayLeft : (s.targets[d] || 0);
      var activeDays = E.activeBetween(p, stretchStart, cp.day);
      h += '<li><div class="cp-row"><span><b>' + esc(F.shortDate(cp.key)) + '</b> <span class="muted small">' + esc(names.join(' · ')) + '</span></span>' +
        '<span class="cp-n">' + num(whole(cp.cum)) + '</span></div><div class="muted small">' +
        (activeDays ? num(whole(owed)) + ' over ' + F.plural(activeDays, 'active day') + ', about ' + num(E.roundUp(p, owed / activeDays)) + ' a day' : 'No active days in this stretch') +
        '</div></li>';
      stretchStart = cp.day + 1;
    });
    if (upcoming.length > 24) h += '<li class="muted small">and ' + (upcoming.length - 24) + ' more through ' + esc(F.shortDate(view.end)) + '</li>';
    return h + '</ul><p class="muted small">The number on the right is the running total needed by that date.</p></section>';
  }

  // ---------- last 30 days ----------
  // Running total against the pace line. One axis, two lines named at their ends, tap for a day's numbers.
  var CHART = { w: 340, h: 170, left: 8, right: 84, top: 14, bottom: 24 };
  function history(view, s) {
    var p = s.plan, last = Math.min(s.today, p.end), first = Math.max(p.start, last - 29);
    if (last - first < 1) return '';
    var points = [];
    for (var day = first; day <= last; day++) points.push({ day: day, you: E.doneThrough(p, day), pace: E.paceThrough(p, day) });
    var low = Math.min(points[0].you, points[0].pace), high = Math.max(points[points.length - 1].you, points[points.length - 1].pace);
    points.forEach(function (pt) { low = Math.min(low, pt.you, pt.pace); high = Math.max(high, pt.you, pt.pace); });
    if (high - low < 1) high = low + 1;
    var c = CHART, plotW = c.w - c.left - c.right, plotH = c.h - c.top - c.bottom;
    function x(day) { return c.left + (day - first) / (last - first) * plotW; }
    function y(v) { return c.top + (1 - (v - low) / (high - low)) * plotH; }
    function line(key) { return points.map(function (pt, i) { return (i ? 'L' : 'M') + x(pt.day).toFixed(1) + ' ' + y(pt[key]).toFixed(1); }).join(''); }
    var end = points[points.length - 1];
    // Keep the two end labels apart.
    var youY = y(end.you), paceY = y(end.pace);
    if (Math.abs(youY - paceY) < 26) { var mid = (youY + paceY) / 2, up = end.you >= end.pace; youY = mid + (up ? -13 : 13); paceY = mid + (up ? 13 : -13); }
    var data = points.map(function (pt) { return [pt.day, Math.round(pt.you), Math.round(pt.pace)].join(','); }).join(';');
    return '<section class="card"><h2>Last ' + points.length + ' Days</h2>' +
      '<div class="chart" data-first="' + first + '" data-points="' + data + '" data-unit="' + esc(F.unit(view)) + '">' +
      '<svg viewBox="0 0 ' + c.w + ' ' + c.h + '" role="img" aria-label="Running Total ' + num(Math.round(end.you)) + ' against a pace of ' + num(Math.round(end.pace)) + ' over the last ' + points.length + ' days">' +
      '<line class="grid" x1="' + c.left + '" x2="' + (c.w - c.right) + '" y1="' + y(low) + '" y2="' + y(low) + '"/>' +
      '<line class="grid" x1="' + c.left + '" x2="' + (c.w - c.right) + '" y1="' + y(high) + '" y2="' + y(high) + '"/>' +
      '<path class="pace" d="' + line('pace') + '"/><path class="you" d="' + line('you') + '"/>' +
      '<circle class="you-end" cx="' + x(end.day) + '" cy="' + y(end.you) + '" r="4"/>' +
      '<text class="end-label" x="' + (c.w - c.right + 8) + '" y="' + (youY + 4) + '">You ' + num(Math.round(end.you)) + '</text>' +
      '<text class="end-label muted-label" x="' + (c.w - c.right + 8) + '" y="' + (paceY + 4) + '">Pace ' + num(Math.round(end.pace)) + '</text>' +
      '<text class="axis" x="' + c.left + '" y="' + (c.h - 6) + '">' + esc(F.shortDate(E.dayToKey(first))) + '</text>' +
      '<text class="axis" x="' + (c.w - c.right) + '" y="' + (c.h - 6) + '" text-anchor="end">' + (last === s.today ? 'Today' : esc(F.shortDate(E.dayToKey(last)))) + '</text>' +
      '<line class="cursor" visibility="hidden" y1="' + c.top + '" y2="' + (c.h - c.bottom) + '" x1="-10" x2="-10"/></svg>' +
      '<div class="chart-tip" hidden></div></div>' +
      '<p class="muted small">Your running total against the steady pace to the deadline. Touch the chart to see a day.</p></section>';
  }
  // Where something is on the screen, whatever the Screen Size setting. Older iPhones report positions inside a
  // resized area in that area's own units, newer ones in screen units; the full-width middle tells which.
  // `inner` is the width in the resized area's own units, for placing things inside it.
  function trueBox(el) {
    var b = el.getBoundingClientRect(), app = document.getElementById('app'), view = document.querySelector('main.view');
    var k = app && view ? app.getBoundingClientRect().width / view.getBoundingClientRect().width || 1 : 1;
    return { left: b.left * k, width: b.width * k, inner: b.width * k / S.size() };
  }
  // Touch or hover: the day under the finger.
  function chartTip(chart, clientX) {
    var svg = chart.querySelector('svg'), box = trueBox(svg), c = CHART;
    var rows = chart.getAttribute('data-points').split(';').map(function (r) { return r.split(',').map(Number); });
    var frac = ((clientX - box.left) / box.width * c.w - c.left) / (c.w - c.left - c.right);
    var row = rows[Math.max(0, Math.min(rows.length - 1, Math.round(frac * (rows.length - 1))))];
    var cx = c.left + (row[0] - rows[0][0]) / Math.max(1, rows[rows.length - 1][0] - rows[0][0]) * (c.w - c.left - c.right);
    var cursor = svg.querySelector('.cursor');
    cursor.setAttribute('visibility', 'visible'); cursor.setAttribute('x1', cx); cursor.setAttribute('x2', cx);
    var tip = chart.querySelector('.chart-tip'), diff = row[1] - row[2];
    tip.hidden = false;
    tip.innerHTML = '<b>' + esc(F.shortDate(E.dayToKey(row[0]))) + '</b> You ' + num(row[1]) + ' · Pace ' + num(row[2]) +
      ' <span class="' + (diff >= 0 ? 'good-t' : 'bad-t') + '">' + (diff >= 0 ? '+' : '−') + num(Math.abs(diff)) + '</span>';
    tip.style.left = '0';
    tip.style.left = Math.max(0, Math.min(box.inner - tip.offsetWidth, cx / c.w * box.inner - tip.offsetWidth / 2)) + 'px';
  }

  // ---------- moments ----------
  // A short celebration when a milestone or a sub-deadline is reached.
  function moment(m) {
    var big = m.kind === 'milestone';
    return '<div class="moment-bg" data-act="moment-close"></div><div class="moment' + (big ? ' milestone' : '') + '" role="status">' +
      (big ? ring(m.percent / 100, '<div class="ring-big">' + m.percent + '%</div>') : '<div class="moment-line"><i></i></div>') +
      '<h2>' + esc(m.title) + '</h2>' +
      (m.kind === 'record' ? '<div class="moment-big">' + esc(m.big) + '</div><p class="moment-unit">' + esc(m.unit) + (m.sets ? '' : ' in one go') + '</p>' : '') +
      '<p>' + esc(m.text) + '</p>' + (m.record ? '<p class="good-t"><b>' + esc(m.record) + '</b></p>' : '') +
      (m.done
        // The whole goal is done: offer what comes next instead of "Keep Going".
        ? '<div class="moment-next"><button class="primary" data-act="moment-report">See Completion Report</button>' +
          (m.canExtend ? '<button class="ghost" data-act="moment-extend">Extend the Goal</button>' : '') +
          '<button class="link" data-act="moment-close">Close</button></div>'
        : '<div class="btns"><button class="primary" data-act="moment-close">Keep Going</button></div>') + '</div>';
  }

  // ---------- deadline form ----------
  var CADENCE_CHOICES = [['weekly', 'Every Week'], ['biweekly', 'Every 2 Weeks'], ['monthly', 'Every Month'], ['quarterly', 'Every Quarter'],
    ['half', 'Every Half-Year (Jun 30, Dec 31)'], ['yearly', 'Every Year (Dec 31)']];

  var KINDS = [
    ['total', 'Add It Up', 'A big number, built a little every day.', '100,000 push-ups · 1,000 miles · 50 books'],
    ['event', 'Train for the Day', 'One big day at the end. Build up to it week by week.', 'A marathon · a century ride · a big climb'],
    ['count', 'Count the Big Ones', 'A handful of big wins, with no daily number.', '14 summits · 12 races · 6 personal records']];
  var PHASES = { build: 'Build Week', easy: 'Lighter Week', peak: 'Biggest Week', taper: 'Easing Off', event: 'Week of the Day' };
  function kindOf(goal) { return goal.kind === 'event' || goal.kind === 'count' ? goal.kind : 'total'; }
  function kindPicker() {
    return '<main class="view editor"><section class="hero slim">' + brand() + '<h1>New Goal</h1><p class="muted">What kind of goal is it?</p></section>' +
      KINDS.map(function (k) {
        return '<button class="card kind-card" data-act="kind" data-kind="' + k[0] + '"><b>' + k[1] + '</b><span>' + k[2] + '</span><span class="muted small">' + k[3] + '</span>' + V_chev() + '</button>';
      }).join('') + (S.state.goals.length ? '<div class="btns"><button class="ghost" data-act="edit-cancel">Close</button></div>' : '') + '</main>';
  }
  function editor(goal) {
    var isNew = !!goal.isNew, chosen = {};
    if (isNew && !goal.kind) return kindPicker();
    var kind = kindOf(goal), K = KINDS.filter(function (k) { return k[0] === kind; })[0], t = goal.train || {};
    (goal.cadences || []).forEach(function (c) { chosen[c.type] = c; });
    function check(name, value, on, label) {
      return '<label class="check"><input type="checkbox" name="' + name + '" value="' + value + '"' + (on ? ' checked' : '') + '> ' + label + '</label>';
    }
    function numField(label, name, value, hint) {
      return '<label>' + label + '<input name="' + name + '" type="text" inputmode="decimal" autocomplete="off" class="num" value="' + esc(F.inputNum(value == null ? '' : value)) + '" placeholder="' + hint + '" required></label>';
    }
    var weekStartRow = '<label class="row">Weeks Start On <select name="weekStart">' + (goal.weekStart == null ? '<option value="" selected></option>' : '') +
      '<option value="1"' + (goal.weekStart === 1 ? ' selected' : '') + '>Monday</option>' +
      '<option value="0"' + (goal.weekStart === 0 ? ' selected' : '') + '>Sunday</option></select></label>';
    var dates = '<div class="two"><label>Start<input name="start" type="date" value="' + esc(goal.start) + '" required></label>' +
      '<label>' + (kind === 'event' ? 'The Big Day' : 'Deadline') + '<input name="end" type="date" value="' + esc(goal.end) + '" required></label></div>';
    var h = '<main class="view editor"><section class="hero slim">' + brand() + '<h1>' + (isNew ? 'New Goal' : 'Edit Goal') + '</h1></section>' +
      '<form id="ed" class="card form" data-form="editor">' +
      '<p class="kind-line"><span><span class="kicker">' + K[1] + '</span><span class="muted small">' + K[2] + '</span></span>' +
      (isNew ? '<button type="button" class="link" data-act="kind" data-kind="">Change</button>' : '') + '</p>';

    if (kind === 'event') {
      var weeks = t.peak > 0 && goal.start && goal.end && goal.end >= goal.start ? E.trainingWeeks(goal) : [], sum = 0;
      h += '<label>Name<input name="name" value="' + esc(goal.name) + '" maxlength="120" placeholder="What are you training for?" required></label>' +
        '<label>Unit<input name="unit" value="' + esc(goal.unit) + '" maxlength="40" placeholder="Miles, hours, laps"></label>' +
        '<div class="two">' + numField('A Week Right Now', 'from', t.from, 'Like 10') + numField('Biggest Week', 'peak', t.peak, 'Like 40') + '</div>' + dates +
        '<fieldset><legend>The Build-Up</legend>' +
        '<p class="muted small">Your weeks climb from where you are now to your biggest week, then ease off so you arrive fresh.</p>' +
        '<label class="row">Ease Off Before the Day <select name="taper">' + [['auto', 'Automatic'], ['0', 'Not at All'], ['1', '1 week'], ['2', '2 weeks'], ['3', '3 weeks']].map(function (o) {
          return '<option value="' + o[0] + '"' + (String(t.taper == null ? 'auto' : t.taper) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select></label>' +
        check('cutback', '1', t.cutback !== false, 'Make Every Fourth Week Lighter') + weekStartRow +
        (weeks.length ? '<ul class="list week-list preview">' + weeks.map(function (w) {
          sum += w.amount;
          return '<li><span class="span-name"><b>Week ' + w.n + '</b><span class="muted small">' + esc(F.shortDate(E.dayToKey(w.startDay))) + ' · ' + PHASES[w.phase] + '</span></span><span class="span-nums"><b>' + num(w.amount) + '</b></span></li>';
        }).join('') + '</ul><p class="small"><b>' + num(sum) + ' ' + esc(goal.unit || '') + '</b> in all over ' + F.plural(weeks.length, 'week') + '.</p>' : '') +
        '<button type="button" class="ghost" data-act="ed-refresh">' + (weeks.length ? 'Update the Weeks' : 'Show the Weeks') + '</button></fieldset>';
    } else {
      h += '<label>Name<input name="name" value="' + esc(goal.name) + '" maxlength="120" placeholder="What\'s the goal?" required></label>' +
        '<label>Unit<input name="unit" value="' + esc(goal.unit) + '" maxlength="40" placeholder="' + (kind === 'count' ? 'What counts as one: summits, races' : 'Describe what you are counting') + '"></label>' +
        numField('Total', 'target', goal.target, kind === 'count' ? 'How many?' : 'How many in all?') + dates +
        '<fieldset id="subs"><legend>Sub-deadlines</legend>' +
        '<p class="muted small">' + (kind === 'count' ? 'Pick any mix. Each one shows how many you should have by then.' : 'Pick any mix. Each one gets its own target, and the daily number works toward the nearest one.') + '</p>' +
        '<label class="check"><input type="checkbox" name="cad" value="days"' + (chosen.days ? ' checked' : '') + '> Every ' +
        '<input class="inline" name="cadN" type="number" inputmode="numeric" min="1" value="' + esc(chosen.days ? chosen.days.n : '') + '" aria-label="Number of days"> Days</label>' +
        CADENCE_CHOICES.map(function (c) { return check('cad', c[0], chosen[c[0]], c[1]); }).join('') + weekStartRow + '</fieldset>' +
        '<fieldset><legend>Your Own Checkpoints</legend>' +
        '<p class="muted small">Add a date. If you also enter a total to reach by then, the plan bends to hit it. Leave the total empty for an even split.</p>' +
        '<div id="customs">' + (goal.custom || []).filter(function (c) { return c && !c.auto; }).map(customRow).join('') + '</div>' +
        '<button type="button" class="ghost" data-act="custom-add">Add Checkpoint</button></fieldset>';
    }

    if (kind !== 'count') {
      h += '<fieldset><legend>Always Off</legend><p class="muted small">Weekdays you never plan to do it. Single days off can be taken any time.</p><div class="dows">' +
        F.DOW.map(function (name, dow) {
          return '<label class="dowbox"><input type="checkbox" name="off" value="' + dow + '"' + ((goal.offDays || []).indexOf(dow) >= 0 ? ' checked' : '') + '><span>' + name + '</span></label>';
        }).join('') + '</div></fieldset>' +
        '<fieldset><legend>When I Fall Short</legend>' +
        '<label class="check"><input type="radio" name="catchUp" value="spread"' + (goal.catchUp === 'spread' ? ' checked' : '') + '> Spread it over the rest of the ' + (kind === 'event' ? 'week' : 'period') + '</label>' +
        '<label class="check"><input type="radio" name="catchUp" value="next"' + (goal.catchUp === 'next' ? ' checked' : '') + '> Add it all to my next day</label></fieldset>';
    }
    var xs = goal.extras || [];
    h += '<fieldset><legend>Also Track</legend><p class="muted small">Up to two more numbers to log alongside it, like minutes, weight or elevation. They show in your report. Leave empty to skip.</p>' +
      [0, 1].map(function (i) {
        var x = xs[i] || {};
        return '<div class="two extra-def"><label>Name<input name="xname" value="' + esc(x.name || '') + '" maxlength="24" placeholder="' + (i ? 'elevation (ft)' : 'minutes') + '"></label>' +
          '<label>In the Report<select name="xagg">' + [['total', 'Add It Up'], ['average', 'Average'], ['best', 'Best']].map(function (o) {
            return '<option value="' + o[0] + '"' + ((x.agg || 'total') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
          }).join('') + '</select></label></div>';
      }).join('') + '</fieldset>';

    return h + '<p class="err" id="ed-err" role="alert"></p>' +
      '<div class="savebar">' + (S.state.goals.length ? '<button type="button" class="ghost" data-act="edit-cancel">Close</button>' : '') +
      '<button class="primary" type="submit">' + (isNew ? 'Start' : 'Save') + '</button></div></form>' +
      (isNew ? '' : '<section class="card"><button class="link danger" data-act="delete">Delete This Goal' +
        (S.shared(goal) && Object.keys(goal.people || {}).length > 1 ? ' for Everyone' : '') + '</button></section>') + '</main>';
  }
  function customRow(c) {
    c = c || {};
    return '<div class="custom">' +
      '<label>Date<input type="date" name="cdate" value="' + esc(c.date || '') + '"></label>' +
      '<label>Total by Then<input name="ctarget" type="text" inputmode="decimal" autocomplete="off" class="num" value="' + esc(c.target == null ? '' : F.inputNum(c.target)) + '" placeholder="Optional"></label>' +
      '<label>Name<input name="clabel" value="' + esc(c.label || '') + '" maxlength="40" placeholder="Optional"></label>' +
      '<button type="button" class="link danger" data-act="custom-remove" aria-label="Remove checkpoint">Remove</button></div>';
  }

  // ---------- sheets ----------
  function sheet(title, body, ownButtons) {
    return '<div class="sheet-bg" data-act="close"></div><div class="sheet" role="dialog" aria-label="' + esc(title) + '">' + body +
      (ownButtons ? '' : '<div class="btns"><button class="link" data-act="close">Close</button></div>') + '</div>';
  }

  // One day: log its total or take it off.
  function daySheet(goal, view, s, key) {
    var day = E.keyToDay(key), logged = +(view.logs[key] || 0);
    var standing = (view.offDays || []).indexOf(E.parts(day).dow) >= 0, rest = !!(view.restDays || {})[key];
    var future = day > s.today, canLog = S.canLog(goal);
    var status = s.kind === 'count' ? num(s.done) + ' of ' + num(s.target) + ' ' + esc(F.unit(view, s.target)) + ' so far'
      : standing ? 'Always Off' : rest ? 'Day Off' : (future ? 'Planned Target ' : 'Target ') + num(s.targets[day] || 0) + ' ' + esc(F.unit(view, s.targets[day] || 0));
    var h = '<h2>' + esc(F.longDate(key)) + '</h2><p class="muted">Day ' + num(day - s.plan.start + 1) + ' · ' + status + '</p>';
    if (canLog && !future) {
      h += '<form data-form="setday" data-key="' + key + '"><label>Total for This Day' +
        '<input id="dayval" type="text" inputmode="decimal" autocomplete="off" class="num" value="' + (logged ? F.inputNum(logged) : '') + '"></label>' +
        (s.kind === 'count' ? '<label>Which One?<input id="daynote" maxlength="200" autocomplete="off" value="' + esc(((view.more || {})[key] || {}).note || '') + '" placeholder="Optional"></label>' : '') +
        (s.kind === 'count' ? '' : '<label>' + window.DeadlineReport.recordName(view) + '<input id="daytop" type="text" inputmode="decimal" autocomplete="off" class="num" placeholder="Optional" value="' +
          (((view.more || {})[key] || {}).top > 0 ? F.inputNum(view.more[key].top) : '') + '"></label>') +
        extraInputs(view, (view.more || {})[key]) +
        '<div class="btns"><button class="primary" type="submit">Save</button></div></form>';
    } else if (!future) {
      h += '<p><b>' + num(logged) + '</b> logged</p>';
    }
    if (canLog && !standing && s.kind !== 'count') {
      h += '<div class="btns"><button class="ghost" data-act="rest-toggle" data-key="' + key + '">' + (rest ? 'Put This Day Back On' : 'Take This Day Off') + '</button></div>';
    }
    var todays = D.reminders.prefs().reminders.filter(function (r) { return r.date === key; });
    if (todays.length) h += '<ul class="list">' + todays.map(reminderRow).join('') + '</ul>';
    if (day >= s.today) h += '<div class="btns"><button class="ghost" data-act="rem-new" data-key="' + key + '">' + icon('plus') + ' Add Reminder</button></div>';
    return sheet(F.longDate(key), h);
  }

  // One sub-deadline: its laser bar, the numbers, and a bar for each day.
  var MAX_DAY_ROWS = 35;
  function periodSheet(view, s, p) {
    var shown = p.doneIn, outOf = p.planned;
    // Long periods show the two weeks around today instead of hundreds of rows.
    var from = p.startDay, to = p.endDay, trimmed = to - from + 1 > MAX_DAY_ROWS;
    if (trimmed) { from = Math.max(p.startDay, s.today - 6); to = Math.min(p.endDay, from + 13); }
    var rows = '';
    for (var day = from; day <= to; day++) {
      var key = E.dayToKey(day), active = E.isActive(s.plan, day);
      var logged = +(view.logs[key] || 0), target = s.targets[day] || 0, past = day <= s.today;
      var middle = !active ? '<span class="small">Day Off</span>' : past ? bar(target ? logged / target * 100 : 100, logged >= target) : '<span class="muted small">planned</span>';
      var value = past ? num(logged) + (active ? '<span class="muted">/' + num(target) + '</span>' : '') : active ? '<span class="muted">' + num(target) + '</span>' : '';
      rows += '<li class="' + (active ? '' : 'off') + (day === s.today ? ' now' : '') + '"><span>' + esc(F.dayLabel(key, s.todayKey)) + '</span>' + middle + '<span class="v">' + value + '</span></li>';
    }
    return sheet(p.name,
      '<div class="card-head"><h2>' + esc(p.name) + '</h2><span class="muted small">' + esc(F.shortDate(p.startKey)) + ' – ' + esc(F.shortDate(p.endKey)) + '</span></div>' +
      '<div class="period-nums"><span class="n">' + num(shown) + '</span><span class="muted"> / ' + num(outOf) + ' ' + esc(F.unit(view, outOf)) + '</span></div>' +
      bar(outOf ? shown / outOf * 100 : 100, p.met, true) +
      '<div class="stats"><div><b>' + F.short(p.need) + '</b><span>still to go</span></div>' +
      '<div><b>' + num(p.leftNow) + '</b><span>active days left' + (p.todayCounts ? ', with today' : ' after today') + '</span></div>' +
      '<div><b>' + (p.met ? '✓' : num(p.paceNow)) + '</b><span>' + (p.met ? 'covered' : 'a day') + '</span></div></div>' +
      '<ul class="day-rows">' + rows + '</ul>' + (trimmed ? '<p class="muted small">Showing the days around today. The Calendar tab has every day.</p>' : ''));
  }

  // Pick another deadline or start a new one.
  function switchSheet(goal) {
    var todayKey = E.localTodayKey();
    return sheet('Your Goals', '<h2>Your Goals</h2><ul class="list">' + S.state.goals.map(function (g) {
      var theirs = S.shared(g) && g.ownerId !== S.me();
      return '<li><button class="li-btn' + (g.id === goal.id ? ' cur' : '') + '" data-act="pick" data-id="' + esc(g.id) + '">' +
        '<span>' + esc(g.name || 'Untitled') + (theirs ? ' <span class="muted small">· ' + esc(D.cloud.nameOf(g.ownerId)) + '\'s</span>' : '') + '</span>' +
        '<span class="muted">' + F.percent(E.summary(g, todayKey).percent) + '</span></button></li>';
    }).join('') + '</ul><div class="btns"><button class="primary" data-act="new">' + icon('plus') + ' Add Goal</button></div>');
  }

  // ---------- completion report ----------
  var TAGLINE = 'Achieving big goals, one day at a time.';
  var ABOUT = 'Built for people who set hard goals. Pick a total and a date. Deadline gives you one number a day and adjusts when life happens, until the work is done.';
  function finished(view, s) { return window.DeadlineReport.isFinished(E, view, s.todayKey); }
  // The way in, shown on Today and on the goal's page once the goal is reached or its deadline has passed.
  function reportCard(view, s) {
    if (!finished(view, s)) return '';
    var event = s.kind === 'event', reached = event ? !!view.completed : s.done >= s.target;
    return '<section class="rows report-row"><button class="set-row" data-act="report"><span class="set-icon">' + icon('award') + '</span>' +
      '<span class="set-text"><b>' + (event && !reached ? 'The big day is here' : reached ? 'See Your Completion Report' : 'See Your Final Report') + '</b><span>' +
      (event && !reached ? 'Tell us how it went and get your certificate' : reached ? 'How every day went, and your certificate' : 'How every day went, and a copy to keep') + '</span></span>' + icon('chevron') + '</button></section>';
  }
  // The ring is the goal itself: full when it was finished. Good and bad days are plain numbers beside it.
  function donut(percent, label) {
    var p = Math.max(0, Math.min(100, percent));
    return '<svg class="donut" viewBox="0 0 42 42" role="img" aria-label="' + num(p, 0) + '% ' + label + '">' +
      '<circle class="donut-track" cx="21" cy="21" r="15.915"/><g transform="rotate(-90 21 21)">' +
      (p > 0 ? '<circle class="donut-hit" cx="21" cy="21" r="15.915" pathLength="100" stroke-dasharray="' + p.toFixed(2) + ' ' + (100 - p).toFixed(2) + '"/>' : '') + '</g>' +
      '<text x="21" y="21.5" class="donut-n">' + num(Math.floor(p + 1e-6), 0) + '%</text><text x="21" y="26.6" class="donut-l">' + label + '</text></svg>';
  }
  function spanList(spans, kind, near) {
    return '<ul class="list span-list">' + spans.map(function (p) {
      var made = p.done >= p.planned - near;
      return '<li><span class="span-name"><b>' + esc(p.label) + '</b><span class="muted small">' + esc(F.shortDate(p.startKey)) + (p.endKey === p.startKey ? '' : ' to ' + esc(F.shortDate(p.endKey))) +
        (kind === 'count' ? '' : ' · ' + num(p.hit) + ' hit, ' + num(p.missed) + ' missed' + (p.off ? ', ' + num(p.off) + ' off' : '')) + '</span></span>' +
        '<span class="span-nums"><b' + (made ? '' : ' class="short"') + '>' + num(p.done) + '</b><span class="muted small">of ' + num(p.planned) + '</span></span></li>';
    }).join('') + '</ul>';
  }
  function report(goal, view, s) {
    var r = window.DeadlineReport.build(E, view, s.todayKey), c = r.counts, kind = r.kind;
    var fmt = { num: function (n, dec) { return n >= 100000 ? F.short(n) : num(n, dec); }, date: F.shortDate, short: F.shortDate };
    var words = kind === 'event'
      ? (r.reached ? 'You trained ' + F.plural(r.weeks.length, 'week') + ' for this, logged ' + num(r.done) + ' ' + esc(F.unit(view, r.done)) + ' along the way, and did it.'
        : 'Your plan was ' + num(r.target) + ' ' + esc(F.unit(view, r.target)) + ' over ' + F.plural(r.weeks.length, 'week') + '. You logged ' + num(r.done) + '.')
      : r.reached ? 'You set out to do ' + num(r.target) + ' ' + esc(F.unit(view, r.target)) + ' by ' + esc(F.shortDate(r.endKey)) + ' and finished on ' + esc(F.longDate(r.finishedKey)) + '. It took ' + F.plural(r.daysTaken, 'day') + '.'
      : 'You set out to do ' + num(r.target) + ' ' + esc(F.unit(view, r.target)) + ' by ' + esc(F.shortDate(r.endKey)) + ' and got to ' + num(r.done) + ', which is ' + num(r.short) + ' short.';
    var h = '<div class="page-head"><div class="page-bar"><button class="back" data-act="report-back">' + icon('back') + '<span>Back</span></button></div>' +
      '<h1 class="page-title">' + (r.reached ? 'Completion Report' : 'Final Report') + '</h1></div>' +
      '<section class="hero report-hero"><div class="kicker">' + esc(view.name || 'Untitled') + '</div>' +
      '<div class="big">' + num(r.done) + '</div><div class="big-sub">' + (view.unit ? esc(F.unit(view, r.done)) + ' ' : '') + (kind === 'event' ? 'trained' : 'completed') + '</div>' +
      '<div class="report-head">' + esc(r.headline) + '</div>' +
      '<div class="hero-foot"><span>' + esc(F.shortDate(r.startKey)) + ' to ' + esc(F.shortDate(r.endKey)) + '</span><span>' + F.percent(r.percent) + ' of ' + num(r.target) + '</span></div></section>';
    // Only the person can say whether the day itself happened.
    if (kind === 'event' && S.canEdit(goal)) {
      h += r.completed
        ? '<section class="card"><div class="card-head"><h2>The Big Day</h2><button class="link" data-act="event-undo">Change</button></div><p><b class="good-t">Done.</b> ' + (r.result ? 'Result: ' + esc(r.result) : 'No result entered.') + '</p></section>'
        : '<section class="card recap"><h2>Did You Do It?</h2><p class="muted small">Say so and your report becomes a certificate. Add a result if you have one, like a finish time.</p>' +
          '<form class="form" data-form="eventdone"><label>Result<input name="result" maxlength="60" autocomplete="off" placeholder="Optional, like 3:58:12"></label>' +
          '<div class="btns"><button class="primary" type="submit">Yes, I Did It</button></div></form></section>';
    }
    h += '<section class="card"><h2>How You Did</h2><p>' + words + '</p>' +
      '<div class="donut-row">' + donut(r.ring, kind === 'event' && r.reached ? 'done' : 'of the goal') + '<ul class="donut-key">' +
      (kind === 'count' ? '<li><b>' + num(r.done) + '</b> ' + esc(F.unit(view, r.done)) + '</li><li><b>' + num(r.wins.length) + '</b> days out</li><li><b>' + num(r.totalDays) + '</b> days in all</li>'
        : '<li><b>' + num(c.hit) + '</b> days hit</li><li><b>' + num(c.partial) + '</b> partial days</li><li><b>' + num(c.missed) + '</b> missed days</li><li><b>' + num(c.off) + '</b> days off</li>') +
      '</ul></div><div class="stats six">' + window.DeadlineReport.tiles(r, fmt).map(function (t) {
        return '<div><b>' + esc(t[1]) + '</b><span>' + esc(t[0].toLowerCase()) + (t[2] ? '<br>' + esc(t[2]) : '') + '</span></div>';
      }).join('') + '</div>' +
      (r.extras.length ? '<ul class="list extra-list">' + r.extras.map(function (x) {
        return '<li><span>' + esc(x.name) + ' <span class="muted small">· ' + (x.agg === 'average' ? 'average' : x.agg === 'best' ? 'best' : 'total') + ' over ' + F.plural(x.days, 'day') + '</span></span><b>' + num(x.value, x.agg === 'average' ? 1 : undefined) + '</b></li>';
      }).join('') + '</ul>' : '') + '</section>' +
      '<section class="card"><h2>' + (r.reached ? 'Your Certificate' : 'Keep a Copy') + '</h2>' +
      '<p class="muted small">' + (r.reached ? 'A one-page certificate of completion, and a separate full record with every day, week and month.'
        : 'A one-page final report, and a separate full record with every day, week and month.') + '</p>' +
      '<div class="btns stack"><button class="primary" data-act="pdf" data-kind="certificate">' + (r.reached ? 'Download Certificate (PDF)' : 'Download Final Report (PDF)') + '</button>' +
      '<button class="ghost" data-act="pdf" data-kind="record">Download Data Report (PDF)</button></div></section>';
    if (kind === 'count' && r.wins.length) {
      h += '<section class="card"><h2>Each One</h2><ul class="list span-list">' + r.wins.map(function (w, i) {
        return '<li><span class="span-name"><b>' + esc(w.note || F.unit(view, 1) + ' ' + (i + 1)) + '</b><span class="muted small">' + esc(F.longDate(w.key)) + '</span></span>' +
          '<span class="span-nums"><b>' + num(w.cum) + '</b><span class="muted small">so far</span></span></li>';
      }).join('') + '</ul></section>';
    }
    h += '<section class="card"><h2>By Month</h2>' + spanList(r.months, kind, r.decimals ? 0.05 : 0.5) + '</section>' +
      '<section class="card"><details class="weeks"><summary><h2>By Week</h2><span class="muted small">' + F.plural(r.weeks.length, 'week') + '</span></summary>' + spanList(r.weeks, kind, r.decimals ? 0.05 : 0.5) + '</details></section>';
    return h;
  }

  D.views = {
    tagline: TAGLINE, about: ABOUT, reportCard: reportCard, report: report, finished: finished,
    icon: icon, logoMark: logoMark, brand: brand, bar: bar, header: header, nav: nav, viewingBanner: viewingBanner, toast: toast,
    today: today, team: team, calendar: calendar, plan: plan, goalsList: goalsList, goalPage: goalPage, reminderSheet: reminderSheet, editor: editor, customRow: customRow,
    daySheet: daySheet, periodSheet: periodSheet, switchSheet: switchSheet, chartTip: chartTip, moment: moment
  };
})();
