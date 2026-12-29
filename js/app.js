// Deadline app: draws the current screen, handles every tap, and starts things up.
(function () {
  'use strict';
  var D = window.Deadline, E = D.engine, S = D.store, F = D.fmt, V = D.views, R = D.reminders;
  var state = S.state, ui = S.ui;
  var $app = document.getElementById('app'), $toast = document.getElementById('toast'), $rail = document.getElementById('rail');
  var CADENCE_ORDER = ['days', 'weekly', 'biweekly', 'monthly', 'quarterly', 'half', 'yearly'];

  // ---------- drawing ----------
  // Redraw. Staying on the same screen, only what changed is touched, so typing, focus, scroll and
  // animations carry on undisturbed. Moving to another screen redraws it fresh.
  var lastScreen = null;
  // The goal form is on screen: either editing, or someone's very first goal, which shows on Today. Redrawing it from
  // the background (a sync, coming back to the app) would clear the boxes they've ticked.
  function formOpen() { return ui.tab === 'edit' || (!!document.getElementById('ed') && !S.current()); }
  function onSizePage() { return ui.tab === 'settings' && ui.page === 'size'; }
  function render() {
    if (S.size() !== S.savedSize() && !onSizePage()) S.trySize(null); // left without locking: back to the saved size
    var key = screenKey(), html = screen();
    if (key !== lastScreen || !$app.firstChild) $app.innerHTML = html;
    else { var next = document.createElement('div'); next.innerHTML = html; morphChildren($app, next); }
    lastScreen = key;
    scheduleBadge();
  }
  function morphChildren(from, to) {
    var a = from.childNodes, b = to.childNodes, i;
    for (i = 0; i < b.length; i++) {
      if (i >= a.length) { from.appendChild(b[i].cloneNode(true)); continue; }
      morph(a[i], b[i]);
    }
    while (a.length > b.length) from.removeChild(from.lastChild);
  }
  function morph(el, to) {
    if (el.nodeType !== to.nodeType || el.nodeName !== to.nodeName || (el.nodeType === 1 && el.id !== to.id)) {
      el.parentNode.replaceChild(to.cloneNode(true), el); return;
    }
    if (el.nodeType !== 1) { if (el.nodeValue !== to.nodeValue) el.nodeValue = to.nodeValue; return; }
    var attrs = to.attributes, k;
    for (k = el.attributes.length - 1; k >= 0; k--) { var name = el.attributes[k].name; if (!to.hasAttribute(name)) el.removeAttribute(name); }
    for (k = 0; k < attrs.length; k++) {
      var old = el.getAttribute(attrs[k].name);
      if (old === attrs[k].value) continue;
      el.setAttribute(attrs[k].name, attrs[k].value);
      // A field's typed value only changes when the app itself changed what it should show.
      if (attrs[k].name === 'value' && 'value' in el) el.value = attrs[k].value;
      if (attrs[k].name === 'checked') el.checked = true;
    }
    if ((el.type === 'checkbox' || el.type === 'radio') && el.checked !== to.hasAttribute('checked')) el.checked = to.hasAttribute('checked');
    if (el.nodeName === 'SELECT') { morphChildren(el, to); var sel = to.querySelector('option[selected]'); if (sel) el.value = sel.value; return; }
    if (el.nodeName === 'TEXTAREA') return;
    morphChildren(el, to);
  }
  function screen() {
    if (D.cloud.enabled && !D.cloud.ready) { showRail(null); return '<main class="view"><p class="muted center">Loading</p></main>'; }
    if (D.cloud.needsAuth()) { showRail(null); return D.cloud.renderAuth(); }
    var goal = S.current();
    if (!goal || ui.tab === 'edit') {
      showRail(null);
      if (!ui.editing) ui.editing = goal ? S.clone(goal) : S.newGoal();
      return V.editor(ui.editing);
    }
    var view = S.viewedGoal(goal), s = E.summary(view, E.localTodayKey());
    showRail(s.status === 'before' ? null : s.percent);
    var body = ui.tab === 'calendar' ? V.calendar(view, s)
      : ui.report && ui.tab !== 'settings' && V.finished(view, s) ? openReport(view, s)
      : ui.tab === 'goals' ? (ui.goalPage ? V.goalPage(goal, view, s) : V.goalsList())
      : ui.tab === 'settings' ? D.settings.render(goal)
      : V.today(goal, view, s);
    return V.header(view) + (ui.tab === 'settings' || (ui.tab === 'goals' && !ui.goalPage && !ui.report) ? '' : V.viewingBanner(goal)) +
      '<main class="view">' + body + '</main>' + V.nav(ui.tab) + sheet(goal, view, s);
  }
  // The report page. Opening it starts fetching the PDF maker, so the download buttons answer quickly.
  function openReport(view, s) {
    if (!R.framed && D.pdf) D.pdf.ready().catch(function () { /* the button will say so */ });
    return V.report(S.current(), view, s);
  }
  var pdfBusy = false;
  function makePdf(kind, goal) {
    if (R.framed) { toast('PDFs download from the real app at deadline.roveloper.com'); return; }
    if (pdfBusy) return;
    var view = S.viewedGoal(goal), who = S.viewedUser(goal);
    var r = window.DeadlineReport.build(E, view, E.localTodayKey());
    pdfBusy = true; toast('Making your PDF...');
    D.pdf.make(kind, r, { owner: D.cloud.enabled ? D.cloud.realName(who) : '' }).then(function (file) {
      pdfBusy = false; clearToast(); return D.pdf.save(file);
    }).catch(function () { pdfBusy = false; toast('Could not make the PDF. Check your connection and try again.'); });
  }
  function sheet(goal, view, s) {
    var open = ui.sheet;
    if (!open) return '';
    if (open.type === 'day') return V.daySheet(goal, view, s, open.key);
    if (open.type === 'period' && s.periods[open.index]) return V.periodSheet(view, s, s.periods[open.index]);
    if (open.type === 'switch') return V.switchSheet(goal);
    if (open.type === 'reminder') return V.reminderSheet(open.key);
    return '';
  }
  // The thin laser on the left edge that fills as the whole deadline fills.
  function showRail(percent) {
    if (!$rail) return;
    $rail.hidden = percent == null;
    if (percent != null) $rail.firstChild.style.setProperty('--p', percent.toFixed(2) + '%');
  }

  // The middle of the app is the only part that scrolls; the page itself stays put.
  function scroller() { return document.querySelector('#app > main.view'); }
  function scrollTop(y) { var m = scroller(); if (m) m.scrollTop = y; }
  function scrolled() { var m = scroller(); return m ? m.scrollTop : 0; }
  D.scroller = scroller;

  function screenKey() {
    return [D.cloud.needsAuth() ? 'auth' : ui.tab, ui.goalPage, ui.report, ui.page, ui.guide, ui.sheet ? ui.sheet.type + (ui.sheet.key || ui.sheet.index || '') : '', state.currentId].join('|');
  }
  // Go to a different screen: redraw from the top with nothing carried over.
  function go(changes) {
    Object.keys(changes || {}).forEach(function (k) { ui[k] = changes[k]; });
    clearToast();
    lastScreen = null;
    render();
    scrollTop(0);
  }

  var badgeTimer = 0;
  function scheduleBadge() { clearTimeout(badgeTimer); badgeTimer = setTimeout(R.updateBadge, 400); }

  // ---------- moments ----------
  var MILESTONES = [10, 25, 50, 75, 90, 100];
  // Compare before and after a change: a milestone crossed, or a sub-deadline just covered.
  // The most logged in one go on this goal so far: { n, key (the day), days (how many days have one) }.
  function oneGo(goal) {
    var best = { n: 0, key: null, days: 0 };
    Object.keys(goal.more || {}).forEach(function (k) {
      var n = Math.min(+(goal.more[k] || {}).top || 0, +(goal.logs || {})[k] || 0);
      if (n > 0) best.days++;
      if (n > best.n) { best.n = n; best.key = k; }
    });
    return best;
  }
  // `record` is set when this entry beat the most in one go: { n, was, wasKey }.
  function celebrate(goal, before, record) {
    var unit = record && F.unit(goal, record.n), sets = window.DeadlineReport.inSets(goal);
    var after = E.summary(goal, E.localTodayKey()), crossed = null;
    MILESTONES.forEach(function (m) { if (before.percent < m && after.percent >= m) crossed = m; });
    if (crossed) {
      return showMoment({ kind: 'milestone', percent: crossed, title: crossed === 100 ? 'Goal Complete' : crossed + '% done',
        done: crossed === 100, canExtend: crossed === 100 && S.canEdit(goal) && after.kind !== 'event',
        record: record ? 'New record: ' + F.num(record.n) + ' ' + unit + (sets ? ' in a single set.' : ' in one go.') : '',
        text: F.num(after.done) + ' of ' + F.num(after.target) + ' ' + F.unit(goal, after.target) + (crossed === 100 ? '. You did it.' : '. ' + F.num(after.remaining) + ' to go.') });
    }
    if (record) return showMoment({ kind: 'record', title: sets ? 'New Single Set Record' : 'New Record', sets: sets, big: F.num(record.n), unit: unit, text: 'Your last best was ' + F.num(record.was) + ' on ' + F.shortDate(record.wasKey) + '.' });
    after.periods.forEach(function (p, i) {
      var was = before.periods[i];
      if (crossed || p.kind === 'final' || !was || was.name !== p.name || was.met || !p.met) return;
      crossed = true;
      showMoment({ kind: 'period', title: p.name + ' covered', text: 'Anything extra counts toward what\'s next.' });
    });
  }
  var $moment = document.getElementById('moment');
  function showMoment(m) { $moment.innerHTML = V.moment(m); }
  function closeMoment() { $moment.innerHTML = ''; }

  // ---------- messages ----------
  var toastTimer = 0, undoAction = null;
  function toast(text, undo) {
    clearTimeout(toastTimer);
    undoAction = undo || null;
    $toast.innerHTML = V.toast({ text: text, undo: !!undo });
    toastTimer = setTimeout(clearToast, undo ? 6000 : 3500);
  }
  function clearToast() { clearTimeout(toastTimer); undoAction = null; $toast.innerHTML = ''; }

  // ---------- changing data ----------
  // Send a change to the account too, when this deadline lives in one.
  function sync(goal, op) { if (S.shared(goal)) D.cloud.queue(op); }
  function changed() { S.save(); render(); R.schedule(); }

  // `more` is the day's extras ({ a: 45, note: 'Mt. Elbert', top: 40 }, top being the most added in one go); leave it out to keep what's there.
  function setLog(goal, key, amount, more) {
    if (amount > 0) goal.logs[key] = Math.round(amount * 100) / 100; else delete goal.logs[key];
    goal.more = goal.more || {};
    if (more !== undefined) { if (more && Object.keys(more).length && amount > 0) goal.more[key] = more; else delete goal.more[key]; }
    if (!(amount > 0)) delete goal.more[key];
    sync(goal, { t: 'log', id: goal.id, day: key, amount: +goal.logs[key] || 0, more: goal.more[key] || null });
  }
  // The extra numbers typed next to an amount, as { id: value }.
  function readExtras(form) {
    var out = {};
    Array.prototype.forEach.call(form.querySelectorAll('[data-extra]'), function (el) {
      var v = F.parseNum(el.value);
      if (v > 0) out[el.getAttribute('data-extra')] = Math.round(v * 100) / 100;
    });
    return out;
  }
  // Adding to a day that already has extras: totals add up, a best keeps the higher, an average takes the newer.
  // `amount` is this one entry: the day keeps its biggest, for the certificate and the data report.
  function mergeMore(goal, old, extras, note, amount) {
    var m = Object.assign({}, old || {});
    if (goal.kind !== 'count') m.top = Math.max(+m.top || 0, Math.round(amount * 100) / 100);
    (goal.extras || []).forEach(function (x) {
      var v = extras && extras[x.id];
      if (!(v > 0)) return;
      m[x.id] = x.agg === 'best' ? Math.max(+m[x.id] || 0, v) : x.agg === 'average' ? v : Math.round(((+m[x.id] || 0) + v) * 100) / 100;
    });
    if (note) m.note = ((m.note ? m.note + ', ' : '') + note).slice(0, 200);
    return m;
  }
  function addToday(amount, extras, note) {
    var goal = S.current(), key = E.localTodayKey();
    if (!goal || !(amount > 0) || !S.canLog(goal)) return;
    var id = goal.id, before = +goal.logs[key] || 0, was = E.summary(goal, key);
    var moreBefore = goal.more && goal.more[key] ? JSON.parse(JSON.stringify(goal.more[key])) : null;
    // A record needs something to beat: a best from an earlier day. The first day's sets just set the mark.
    var best = oneGo(goal), size = Math.round(amount * 100) / 100;
    var beat = goal.kind !== 'count' && size > best.n && best.days > (moreBefore && moreBefore.top > 0 ? 1 : 0);
    setLog(goal, key, before + amount, mergeMore(goal, moreBefore, extras, note, amount));
    changed();
    celebrate(goal, was, beat ? { n: size, was: best.n, wasKey: best.key } : null);
    D.cloud.teamPing(goal, amount, key);
    toast('Added ' + F.num(amount) + ' ' + F.unit(goal, amount), function () {
      var g = S.goalById(id);   // look it up again: a sync may have replaced the object
      if (g) { setLog(g, key, Math.max(0, (+g.logs[key] || 0) - amount), moreBefore); changed(); }
    });
  }
  function setRest(goal, from, to, off) {
    goal.restDays = goal.restDays || {};
    for (var day = from; day <= to; day++) {
      if (off) goal.restDays[E.dayToKey(day)] = true; else delete goal.restDays[E.dayToKey(day)];
    }
    sync(goal, { t: 'rest', id: goal.id, rest: goal.restDays });
  }
  function deleteGoal(goal) {
    if (S.shared(goal)) D.cloud.queue({ t: 'delete', id: goal.id });
    S.replaceGoals(state.goals.filter(function (g) { return g.id !== goal.id; }));
    ui.editing = null;
    go({ tab: 'today', page: null, sheet: null });
    toast('Deleted ' + (goal.name || 'goal'));
  }

  // ---------- the deadline form ----------
  function saveSettings(goal) {
    if (S.shared(goal) && S.canEdit(goal)) D.cloud.queue({ t: 'deadline', id: goal.id, row: D.cloud.toRow(goal) });
    S.save(); render();
  }
  function trainFrom(fd) {
    var taper = fd.get('taper');
    return { from: F.parseNum(fd.get('from')), peak: F.parseNum(fd.get('peak')), taper: taper === 'auto' || taper == null ? 'auto' : +taper, cutback: fd.get('cutback') === '1' };
  }
  // Keep what's typed so far (no checks) when the form is redrawn.
  function captureEditor() {
    var form = document.getElementById('ed'), goal = ui.editing;
    if (!form || !goal) return;
    var fd = new FormData(form);
    goal.name = String(fd.get('name') || ''); goal.unit = String(fd.get('unit') || '');
    goal.start = fd.get('start') || ''; goal.end = fd.get('end') || '';
    if (fd.get('weekStart')) goal.weekStart = fd.get('weekStart') === '0' ? 0 : 1;
    if (fd.has('target')) { var t = F.parseNum(fd.get('target')); goal.target = isNaN(t) ? '' : t; }
    var names = fd.getAll('xname'), aggs = fd.getAll('xagg');
    goal.extras = names.map(function (n, i) { return { id: i ? 'b' : 'a', name: String(n).trim(), agg: aggs[i] }; });
    if (document.getElementById('subs')) {
      goal.cadences = fd.getAll('cad').map(function (type) { return type === 'days' ? { type: 'days', n: Math.floor(+fd.get('cadN')) || '' } : { type: type }; });
      var totals = fd.getAll('ctarget'), labels = fd.getAll('clabel');
      goal.custom = fd.getAll('cdate').map(function (date, i) { var n = F.parseNum(totals[i]); return { date: date, target: isNaN(n) ? null : n, label: labels[i] }; });
    }
    goal.offDays = fd.getAll('off').map(Number);
    if (fd.get('catchUp')) goal.catchUp = fd.get('catchUp');
    if (fd.has('peak')) { var tr = trainFrom(fd); if (isNaN(tr.from)) tr.from = ''; if (isNaN(tr.peak)) tr.peak = ''; goal.train = tr; }
  }
  function saveEditor(form) {
    var goal = ui.editing, fd = new FormData(form), error = document.getElementById('ed-err');
    function fail(message) { error.textContent = message; error.scrollIntoView({ block: 'center' }); }
    var kind = goal.kind === 'event' || goal.kind === 'count' ? goal.kind : 'total', train = kind === 'event' ? trainFrom(fd) : null;
    var target = kind === 'event' ? 1 : F.parseNum(fd.get('target')), start = fd.get('start'), end = fd.get('end');
    var types = fd.getAll('cad'), everyN = Math.floor(+fd.get('cadN'));
    if (!String(fd.get('name') || '').trim()) return fail('Give the goal a name.');
    if (kind === 'event') {
      if (!(train.from >= 0)) return fail('Enter what you do in a week right now. Zero is fine.');
      if (!(train.peak > 0)) return fail('Enter your biggest week.');
      if (train.peak < train.from) return fail('Your biggest week has to be at least what you do now.');
    } else if (!(target > 0)) return fail('Enter a total above zero.');
    if (kind === 'count' && target !== Math.floor(target)) return fail('Enter a whole number.');
    if (!start || !end) return fail(kind === 'event' ? 'Pick a start date and the date of the big day.' : 'Pick a start date and a deadline date.');
    if (end < start) return fail((kind === 'event' ? 'The big day' : 'The deadline') + ' has to be on or after the start date.');
    if (kind === 'event' && E.keyToDay(end) - E.keyToDay(start) > 730) return fail('A training plan can run up to two years.');
    if (types.indexOf('days') >= 0 && !(everyN >= 1)) return fail('Enter how many days for "Every _ days".');
    var offDays = fd.getAll('off').map(Number);
    if (offDays.length === 7) return fail('Leave at least one weekday on.');
    var dates = fd.getAll('cdate'), totals = fd.getAll('ctarget'), labels = fd.getAll('clabel');
    var custom = dates.map(function (date, i) { return { date: date, target: isNaN(F.parseNum(totals[i])) ? null : F.parseNum(totals[i]), label: labels[i].trim() }; })
      .filter(function (c) { return c.date; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    for (var i = 0; i < custom.length; i++) {
      if (custom[i].date < start || custom[i].date > end) return fail('Checkpoints have to fall between the start and the deadline.');
      if (custom[i].target != null && (custom[i].target < 0 || custom[i].target > target)) return fail('A checkpoint total can\'t be more than the final total.');
    }

    goal.name = String(fd.get('name')).trim(); goal.unit = String(fd.get('unit')).trim();
    goal.target = target; goal.start = start; goal.end = end;
    goal.cadences = types.map(function (type) { return type === 'days' ? { type: 'days', n: everyN } : { type: type }; })
      .sort(function (a, b) { return CADENCE_ORDER.indexOf(a.type) - CADENCE_ORDER.indexOf(b.type); });
    goal.weekStart = fd.get('weekStart') === '0' ? 0 : 1;
    goal.offDays = kind === 'count' ? [] : offDays; goal.custom = custom;
    goal.catchUp = fd.get('catchUp') === 'next' ? 'next' : 'spread';
    goal.kind = kind; goal.train = train;
    if (kind === 'event') E.applyTraining(goal);   // sets the total and one checkpoint per week
    var names = fd.getAll('xname'), aggs = fd.getAll('xagg');
    goal.extras = names.map(function (n, i) { return { id: i ? 'b' : 'a', name: String(n).trim().slice(0, 24), agg: aggs[i] === 'average' || aggs[i] === 'best' ? aggs[i] : 'total' }; })
      .filter(function (x) { return x.name; });
    delete goal.isNew;

    var index = state.goals.findIndex(function (g) { return g.id === goal.id; });
    if (index >= 0) {
      // Keep anything logged while the form was open.
      goal.logs = state.goals[index].logs; goal.restDays = state.goals[index].restDays; goal.more = state.goals[index].more || {};
      goal.people = state.goals[index].people;
      state.goals[index] = goal;
    } else state.goals.push(goal);
    if (D.cloud.user && S.canEdit(goal)) {
      if (!goal.ownerId) {
        goal.ownerId = S.me(); goal.role = 'owner'; goal.people = {};
        goal.people[S.me()] = { role: 'owner', logs: goal.logs, restDays: goal.restDays, more: goal.more };
      }
      D.cloud.queue({ t: 'deadline', id: goal.id, row: D.cloud.toRow(goal) });
    }
    state.currentId = goal.id; ui.editing = null;
    S.save(); R.schedule();
    go({ tab: ui.editFrom === 'goals' ? 'goals' : 'today', goalPage: ui.editFrom === 'goals', page: null, calMonth: null, who: null });
  }
  function openEditor(goal, scrollTo) {
    ui.editing = goal;
    ui.editFrom = ui.tab === 'edit' ? ui.editFrom : ui.tab;
    go({ tab: 'edit', sheet: null });
    var target = scrollTo && document.getElementById(scrollTo);
    if (target) target.scrollIntoView({ block: 'start' });
  }
  function closeEditor() {
    ui.editing = null;
    go({ tab: ui.editFrom || 'today', page: null });
  }

  // ---------- taps ----------
  var armedDelete = null;
  var ACTIONS = {
    tab: function (b) {
      var tab = b.getAttribute('data-tab');
      go({ tab: tab, sheet: null, page: null, pageFrom: null, guide: null, calMonth: null, goalPage: false, report: false });
    },
    page: function (b) { go({ pageFrom: ui.tab, tab: 'settings', page: b.getAttribute('data-page'), guide: null }); },
    'open-goal': function (b) { state.currentId = b.getAttribute('data-id'); S.save(); R.schedule(); go({ goalPage: true, report: false, who: null, calMonth: null }); },
    'team-all': function () { go({ tab: 'goals', goalPage: true, report: false, calMonth: null }); },
    'goals-back': function () { go({ goalPage: false, report: false }); },
    report: function () { go({ report: true, sheet: null }); },
    'report-back': function () { go({ report: false }); },
    'event-undo': function (b, goal) { if (S.canEdit(goal)) { goal.completed = false; goal.result = ''; saveSettings(goal); } },
    // Picking the type of a new goal, and redrawing the form without losing what's typed.
    kind: function (b) { captureEditor(); ui.editing.kind = b.getAttribute('data-kind') || null; go({}); },
    'ed-refresh': function () { captureEditor(); go({}); var list = document.querySelector('.week-list.preview'); if (list) list.scrollIntoView({ block: 'center' }); },
    pdf: function (b, goal) { makePdf(b.getAttribute('data-kind'), goal); },
    edit: function (b, goal) { openEditor(S.clone(goal)); },
    'rem-new': function (b) { ui.sheet = { type: 'reminder', key: b.getAttribute('data-key') }; render(); },
    'rem-del': function (b) {
      var id = b.getAttribute('data-id'), list = R.prefs().reminders, gone = list.filter(function (r) { return r.id === id; })[0];
      R.setPrefs({ reminders: list.filter(function (r) { return r.id !== id; }) }); render();
      toast('Reminder removed', function () { R.setPrefs({ reminders: R.prefs().reminders.concat([gone]) }); render(); });
    },
    'rem-ics': function (b) { var r = R.prefs().reminders.filter(function (x) { return x.id === b.getAttribute('data-id'); })[0]; if (r) R.downloadReminder(r); },
    guide: function (b) { go({ guide: b.getAttribute('data-id') }); },
    back: function () {
      if (ui.guide) go({ guide: null });
      else if (ui.pageFrom === 'goals') go({ tab: 'goals', page: null, pageFrom: null });
      else go({ page: null });
    },
    'switch': function () { ui.sheet = { type: 'switch' }; render(); },
    day: function (b) { ui.sheet = { type: 'day', key: b.getAttribute('data-key') }; render(); },
    period: function (b) { ui.sheet = { type: 'period', index: +b.getAttribute('data-index') }; render(); },
    close: function () { ui.sheet = null; render(); },
    quick: function (b) { addToday(+b.getAttribute('data-n')); },
    undo: function () { var undo = undoAction; clearToast(); if (undo) undo(); },
    'rest-toggle': function (b, goal) {
      if (!S.canLog(goal)) return;
      var key = b.getAttribute('data-key'), day = E.keyToDay(key);
      setRest(goal, day, day, !(goal.restDays || {})[key]);
      changed();
    },
    who: function (b, goal) { go({ who: b.getAttribute('data-user') || null, whoGoal: goal.id, calMonth: null }); },
    cal: function (b) {
      var month = ui.calMonth[1] + +b.getAttribute('data-step'), year = ui.calMonth[0];
      if (month < 0) { month = 11; year--; }
      if (month > 11) { month = 0; year++; }
      ui.calMonth = [year, month]; render();
    },
    pick: function (b) { state.currentId = b.getAttribute('data-id'); S.save(); R.schedule(); go({ tab: ui.tab === 'goals' ? 'goals' : 'today', page: null, sheet: null, who: null, calMonth: null, report: false }); },
    'new': function () { ui.page = null; ui.sheet = null; openEditor(S.newGoal()); },
    'add-sub': function (b, goal) { ui.page = null; openEditor(S.clone(goal), 'subs'); },
    'edit-cancel': closeEditor,
    'custom-add': function () { document.getElementById('customs').insertAdjacentHTML('beforeend', V.customRow()); },
    'custom-remove': function (b) { b.closest('.custom').remove(); },
    'delete': function (b, goal) {
      if (armedDelete !== goal.id) { armedDelete = goal.id; b.textContent = 'Tap again to delete "' + (goal.name || 'this goal') + '" and everything logged'; return; }
      armedDelete = null; deleteGoal(goal);
    },
    theme: function (b) { S.setTheme(b.getAttribute('data-id')); render(); },
    'size-step': function (b) { S.trySize(S.size() + 0.05 * +b.getAttribute('data-step')); render(); },
    'size-reset': function () { S.trySize(1); render(); },
    'size-lock': function () { S.lockSize(); render(); toast('Size locked'); },
    install: function () { if (!D.settings.install()) toast('Use your browser\'s menu to add it'); },
    ics: function (b, goal) { R.downloadCalendar(goal); },
    'notify-local': function () { R.askPermission().then(function (on) { R.schedule(); render(); if (!on) toast('Notifications are off. Add to Calendar still works.'); }); },
    'push-on': function (b) {
      b.disabled = true; b.textContent = 'Turning on';
      D.cloud.enablePush(R.prefs()).then(function () { R.schedule(); toast('Notifications are on'); }, function (e) { toast(e.message || 'Couldn\'t turn on notifications'); }).then(render);
    },
    'push-off': function () { D.cloud.disablePush().then(function () { R.schedule(); toast('Notifications are off on this phone'); render(); }); },
    'quick-reset': function (b, goal) { delete goal.quick; S.save(); ACTIONS.back(); toast('Quick-add buttons reset'); },
    'moment-close': closeMoment,
    'moment-report': function () { closeMoment(); go({ report: true, sheet: null }); },
    'moment-extend': function (b, goal) { closeMoment(); ACTIONS.edit(b, goal); toast('Raise the total or move the deadline, then save.'); },
    'recap-close': function (b) {
      var seen = {};
      try { seen = JSON.parse(localStorage.getItem('deadline.recapSeen') || '{}'); } catch (e) { /* start over */ }
      seen[b.getAttribute('data-id')] = E.localTodayKey();
      try { localStorage.setItem('deadline.recapSeen', JSON.stringify(seen)); } catch (e) { /* this visit only */ }
      render();
    },
    'news-close': function () { D.settings.markSeen(); render(); },
    'update-now': function (b) { b.disabled = true; var t = b.querySelector('.set-text span'); if (t) t.textContent = 'Updating…'; updateNow(); },
    'export': function () { R.saveBackup(); }
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var action = ACTIONS[b.getAttribute('data-act')];
    if (b.getAttribute('data-act') !== 'delete') armedDelete = null;
    if (action) action(b, S.current());
  });
  // The chart: touch or hover shows that day's numbers.
  ['pointerdown', 'pointermove'].forEach(function (type) {
    document.addEventListener(type, function (e) {
      var chart = e.target.closest && e.target.closest('.chart');
      if (chart && (type === 'pointerdown' || e.pointerType === 'mouse' || e.buttons)) V.chartTip(chart, e.clientX);
    });
  });
  // Cards that act as buttons also respond to Enter and Space.
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.getAttribute && e.target.getAttribute('role') === 'button') { e.preventDefault(); e.target.click(); }
    if (e.key === 'Escape' && $moment.innerHTML) closeMoment();
    else if (e.key === 'Escape' && ui.sheet) { ui.sheet = null; render(); }
  });

  document.addEventListener('change', function (e) {
    var el = e.target, act = el.getAttribute('data-change'), goal = S.current();
    var key = el.getAttribute('data-key'), change = {};
    if (act === 'pref') {
      if (key === 'morning' || key === 'evening' || key === 'weekly') {
        var time = el.closest('.pref').querySelector('input[type=time]');
        change[key] = el.checked ? (time.value || R.lastTimes()[key]) : null;
      } else change[key] = el.checked;
      R.setPrefs(change); render();
    }
    if (act === 'pref-time' && el.value) { change[key] = el.value; R.rememberTime(key, el.value); R.setPrefs(change); }
    if (act === 'pref-day') R.setPrefs({ weeklyDay: +el.value });
    if (act === 'import' && el.files[0]) restoreBackup(el.files[0]);
  });
  function restoreBackup(file) {
    R.readBackup(file).then(function (goals) {
      var before = state.goals.slice(), beforeId = state.currentId;
      S.replaceGoals(goals); R.schedule();
      go({ tab: 'today', page: null });
      toast('Backup restored', function () { S.replaceGoals(before); state.currentId = beforeId; S.save(); render(); });
    }).catch(function () { toast('That file isn\'t a Deadline backup.'); });
  }

  var FORMS = {
    log: function (form) {
      var input = document.getElementById('amount'), amount = F.parseNum(input.value), name = document.getElementById('winname');
      if (!(amount > 0)) { input.focus(); return; }
      var extras = readExtras(form), note = name ? name.value.trim() : '';
      input.value = name ? '1' : ''; if (name) name.value = '';
      Array.prototype.forEach.call(form.querySelectorAll('[data-extra]'), function (el) { el.value = ''; });
      addToday(amount, extras, note);
    },
    setday: function (form, goal) {
      if (!S.canLog(goal)) return;
      var key = form.getAttribute('data-key'), amount = F.parseNum(document.getElementById('dayval').value);
      var was = E.summary(goal, E.localTodayKey());
      var more = readExtras(form), noteEl = document.getElementById('daynote');
      if (noteEl && noteEl.value.trim()) more.note = noteEl.value.trim().slice(0, 200);
      // The total for a day isn't one set, so only what's typed in its own box counts as the most in one go.
      var topEl = document.getElementById('daytop'), top = topEl ? F.parseNum(topEl.value) : NaN;
      if (top > 0 && amount > 0) more.top = Math.round(Math.min(top, amount) * 100) / 100;
      setLog(goal, key, amount > 0 ? amount : 0, more);
      ui.sheet = null;
      changed();
      celebrate(goal, was);
      toast('Saved ' + F.shortDate(key));
    },
    offrange: function (form, goal, e) {
      if (!S.canLog(goal)) return;
      var fd = new FormData(form), off = !(e.submitter && e.submitter.value === 'on');
      if (!fd.get('from') || !fd.get('to')) return;
      var plan = E.buildPlan(goal), from = E.keyToDay(fd.get('from')), to = E.keyToDay(fd.get('to'));
      if (to < from) { var swap = from; from = to; to = swap; }
      from = Math.max(from, plan.start); to = Math.min(to, plan.end);
      if (to < from) { toast('Those dates are outside this deadline.'); return; }
      setRest(goal, from, to, off);
      changed();
      toast((off ? 'Took off ' : 'Put back ') + F.plural(to - from + 1, 'day'));
    },
    editor: function (form) { saveEditor(form); },
    // "Yes, I Did It" on a training goal's report.
    eventdone: function (form, goal) {
      if (!S.canEdit(goal)) return;
      goal.completed = true; goal.result = String(new FormData(form).get('result') || '').trim().slice(0, 60);
      saveSettings(goal);
      showMoment({ kind: 'milestone', percent: 100, title: 'You did it', text: (goal.name || 'The Big Day') + (goal.result ? ': ' + goal.result : '') + '. Your certificate is ready.' });
    },
    reminder: function (form) {
      var fd = new FormData(form), date = fd.get('date'), time = fd.get('time');
      if (!date || !time) return;
      var id = 'r' + Date.now().toString(36);
      R.setPrefs({ reminders: R.prefs().reminders.concat([{ id: id, date: date, time: time, note: String(fd.get('note') || '').trim().slice(0, 120) }]) });
      ui.sheet = null; render();
      toast(D.cloud.pushOn() || R.permitted() ? 'Reminder set for ' + F.shortDate(date) : 'Reminder saved. Turn On Notifications in Settings to get it.');
    },
    quick: function (form, goal) {
      var amounts = new FormData(form).getAll('q').map(F.parseNum).filter(function (n) { return n > 0; });
      if (!amounts.length) { toast('Keep at least one button.'); return; }
      goal.quick = amounts.slice(0, 4); S.save();
      ACTIONS.back(); toast('Quick-add buttons saved');
    }
  };
  document.addEventListener('submit', function (e) {
    var handler = FORMS[e.target.getAttribute('data-form')];
    if (!handler) return;
    e.preventDefault();
    handler(e.target, S.current(), e);
  });

  // ---------- start-up ----------
  // Redraw when the day rolls over or the app comes back to the front, unless a form is open.
  var lastDay = E.localTodayKey();
  function refresh() { if (!formOpen()) render(); R.schedule(); }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(); });
  setInterval(function () {
    var today = E.localTodayKey();
    if (today !== lastDay) { lastDay = today; ui.calMonth = null; refresh(); }
  }, 60000);

  // ---------- number fields show thousands separators as you type: 1000 -> 1,000 ----------
  document.addEventListener('input', function (e) {
    var el = e.target;
    if (!el.classList || !el.classList.contains('num')) return;
    var before = el.value, caret = el.selectionStart == null ? before.length : el.selectionStart;
    var digitsBefore = before.slice(0, caret).replace(/[^\d.]/g, '').length, next = F.inputNum(before);
    if (next === before) return;
    el.value = next;
    // Put the cursor back after the same number of digits.
    var pos = 0, seen = 0;
    while (pos < next.length && seen < digitsBefore) { if (/[\d.]/.test(next[pos])) seen++; pos++; }
    try { el.setSelectionRange(pos, pos); } catch (err) { /* not focused */ }
  });

  // ---------- No zooming ----------
  // iPhones ignore the page's "no zoom" setting for pinching, so pinch gestures are cancelled here.
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (type) {
    document.addEventListener(type, function (e) { e.preventDefault(); }, { passive: false });
  });
  document.addEventListener('touchmove', function (e) {
    if (e.touches.length > 1 || (e.scale && e.scale !== 1)) e.preventDefault();
  }, { passive: false });
  // The one place a pinch does something: on Settings, Screen Size it resizes the app, until the size is locked.
  var pinch = null;
  function spread(e) { var a = e.touches[0], b = e.touches[1]; return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); }
  document.addEventListener('touchstart', function (e) {
    pinch = e.touches.length === 2 && onSizePage() ? { from: spread(e), size: S.size() } : null;
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!pinch || e.touches.length !== 2 || !pinch.from) return;
    var before = S.size();
    S.trySize(pinch.size * spread(e) / pinch.from);
    if (S.size() !== before) render();
  }, { passive: true });
  ['touchend', 'touchcancel'].forEach(function (type) { document.addEventListener(type, function () { pinch = null; }, { passive: true }); });
  // A quick second tap zooms on some iPhones even with the setting off.
  var lastTap = 0;
  document.addEventListener('touchend', function (e) {
    var now = Date.now();
    if (now - lastTap < 300 && e.touches.length === 0 && !(e.target.closest && e.target.closest('input, textarea, select, button, a, label, [data-act], [data-cloud]'))) e.preventDefault();
    lastTap = now;
  }, { passive: false });

  // ---------- iPhone keyboard ----------
  // When the iPhone keyboard (or a date wheel) closes, Safari can leave the page shifted by the keyboard's
  // height, and the fixed tab bar stays stuck that far up the screen until something forces a new layout.
  // Once the keyboard is gone: snap the page back into place and redraw the fixed bars.
  function settleAfterKeyboard() {
    var field = document.activeElement;
    if (field && /^(INPUT|TEXTAREA|SELECT)$/.test(field.tagName)) return; // still typing
    window.scrollTo(0, 0);
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
    document.body.scrollTop = 0;
    document.querySelectorAll('.tabs, .savebar, #toast').forEach(function (el) {
      el.style.display = 'none'; void el.offsetHeight; el.style.display = '';
    });
  }
  D.settleAfterKeyboard = settleAfterKeyboard;
  document.addEventListener('focusout', function () {
    setTimeout(settleAfterKeyboard, 60); setTimeout(settleAfterKeyboard, 400);
  });
  if (window.visualViewport) {
    var vvTimer = null;
    window.visualViewport.addEventListener('resize', function () {
      clearTimeout(vvTimer);
      // The keyboard has finished closing when the visible area is back to the full window height.
      vvTimer = setTimeout(function () { if (window.visualViewport.height >= window.innerHeight - 2) settleAfterKeyboard(); }, 120);
    });
  }
  window.addEventListener('orientationchange', function () { setTimeout(settleAfterKeyboard, 300); });

  // ---------- updates ----------
  // Fetch the newest app files, then reload on the same screen. Used by pull-down and by the Update row in Settings.
  function updateNow() {
    var check = 'serviceWorker' in navigator ? navigator.serviceWorker.getRegistration().then(function (reg) { return reg && reg.update(); }) : Promise.resolve();
    var wait = new Promise(function (done) { setTimeout(done, 4000); });
    Promise.race([Promise.all([check, new Promise(function (done) { setTimeout(done, 600); })]), wait]).catch(function () {}).then(function () {
      try { sessionStorage.setItem(RESUME, JSON.stringify({ tab: ui.tab === 'edit' ? 'today' : ui.tab, goalPage: ui.goalPage, page: ui.page })); } catch (e) { /* ignore */ }
      location.reload();
    });
  }
  // version.json is tiny and never cached. If it names a newer version than this code, show the dot on the gear.
  var lastCheck = 0;
  function checkVersion() {
    if (R.framed || location.protocol === 'file:' || !window.fetch || Date.now() - lastCheck < 60000) return;
    lastCheck = Date.now();
    fetch('version.json?t=' + lastCheck, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      var next = j && j.version && D.settings.newer(j.version, D.settings.APP_VERSION) ? String(j.version) : null;
      if (next === (ui.update || null)) return;
      ui.update = next;
      if (!formOpen() && !ui.sheet) render();
    }).catch(function () { /* offline: try again next time */ });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) checkVersion(); });
  setInterval(checkVersion, 30 * 60000);

  // ---------- pull down to update ----------
  // Pull down from the top of any screen: loads the newest version of the app and the latest from the account.
  var RESUME = 'deadline.resume', PULL_AT = 70;
  try {
    var resume = JSON.parse(sessionStorage.getItem(RESUME) || 'null');
    sessionStorage.removeItem(RESUME);
    if (resume && resume.tab && resume.tab !== 'edit') { ui.tab = resume.tab; ui.goalPage = !!resume.goalPage; ui.page = resume.page || null; }
  } catch (e) { /* start fresh */ }
  (function () {
    var $pull = document.getElementById('pull');
    if (!$pull || R.framed) return;
    $pull.querySelector('.pull-mark').innerHTML = V.logoMark();
    var $text = $pull.querySelector('.pull-text');
    var startY = null, dist = 0, busy = false;
    function show(d, label) {
      $pull.style.setProperty('--d', d + 'px'); $pull.style.setProperty('--grow', .6 + .4 * Math.min(1, d / PULL_AT));
      $pull.classList.toggle('on', d > 4); $text.textContent = label;
    }
    function blocked(e) {
      return busy || scrolled() > 0 || ui.sheet || $moment.innerHTML ||
        (e.target.closest && e.target.closest('input, textarea, select, .chart, .sheet'));
    }
    document.addEventListener('touchstart', function (e) {
      startY = e.touches.length === 1 && !blocked(e) ? e.touches[0].clientY : null; dist = 0;
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (startY == null) return;
      if (scrolled() > 0) { startY = null; show(0, ''); return; }
      dist = Math.max(0, (e.touches[0].clientY - startY) * 0.5);
      show(Math.min(dist, PULL_AT + 20), dist >= PULL_AT ? 'Release to Update' : 'Pull to Update');
    }, { passive: true });
    function end() {
      if (startY == null) return;
      startY = null;
      if (dist < PULL_AT) { show(0, ''); return; }
      busy = true; $pull.classList.add('busy'); show(PULL_AT, 'Updating…');
      updateNow();
    }
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('touchcancel', function () { startY = null; show(0, ''); }, { passive: true });
  })();

  if (navigator.storage && navigator.storage.persist && !R.framed) navigator.storage.persist().catch(function () { /* optional */ });
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && !R.framed) navigator.serviceWorker.register('sw.js').catch(function () { /* offline use is optional */ });

  D.cloud.init({
    state: function () { return state; },
    save: S.save,
    // force: signed out. The sign-in page shows even over an open form.
    render: function (force) { if (force && ui.tab === 'edit') ui.tab = 'today'; if (force || !formOpen()) render(); },
    toast: function (text) { toast(text); },
    replaceGoals: S.replaceGoals,
    pick: function (id) { state.currentId = id; S.save(); go({ tab: 'today', page: null, who: null, report: false }); }
  });
  D.settings.noteVersion(state.goals.length > 0);
  render();
  checkVersion();
  R.schedule();
})();
