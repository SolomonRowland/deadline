// Deadline notification messages: what to say, and when. No DOM and no network, so the same file runs
// in the app (notifications while it's open), on the server (push notifications) and in tests.
//
// Settings ("prefs"), saved per phone:
//   morning   'HH:MM' or null   today's number, plus a heads-up when a sub-deadline ends within 2 days
//   evening   'HH:MM' or null   a nudge only if today isn't covered yet
//   weekly    'HH:MM' or null   a recap of the last 7 days, on `weeklyDay` (0 = Sunday)
//   checkpoints  true/false     the sub-deadline heads-up
//   team      true/false        "Alex logged 100 push-ups" on shared deadlines, one alert per workout
//   badge     true/false        how many goals still need something today, on the app icon
//   reminders [{ id, date: 'YYYY-MM-DD', time: 'HH:MM', note }]   one-time reminders added on the calendar
(function (root) {
  'use strict';

  var DEFAULTS = { morning: '07:00', evening: '19:00', weekly: '19:00', weeklyDay: 0, checkpoints: true, team: true, badge: true, reminders: [] };
  var WINDOW_MINUTES = 180;   // a message that couldn't go out on time is dropped after 3 hours
  var CHECKPOINT_DAYS = 2;    // heads-up when a sub-deadline ends within this many days

  function withDefaults(prefs) {
    var out = {};
    Object.keys(DEFAULTS).forEach(function (k) { out[k] = prefs && k in prefs ? prefs[k] : DEFAULTS[k]; });
    out.reminders = Array.isArray(out.reminders) ? out.reminders.slice() : [];
    return out;
  }

  // ---------- formatting ----------
  // 1234.5 -> "1,234.5", 45 -> "45". One decimal place, and only when there is one: 0.3 miles is not "0 miles".
  function num(n) {
    var p = (Math.round(n * 10) / 10).toString().split('.');
    return p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (p[1] ? '.' + p[1] : '');
  }
  // The unit as it reads after a number: "Push-Ups", or "Push-Up" after a 1.
  function unit(goal, n) { return !goal.unit ? 'done' : n != null && num(n) === '1' ? singular(goal.unit) : goal.unit; }
  // One of something, from what the person typed: Push-Ups -> Push-Up, Miles Run -> Mile Run, Stories -> Story.
  // The last word that looks plural is the one that changes. Words like "press" and "class" stay as they are.
  function singular(words) {
    var parts = String(words).split(/([\s-]+)/);
    for (var i = parts.length - 1; i >= 0; i--) {
      var w = parts[i], next = w;
      if (/(ss|us|is)$/i.test(w) || !/[a-z]{2}s$/i.test(w)) continue;
      if (/^(movies|calories|cookies|selfies|ties|pies|lies)$/i.test(w)) next = w.slice(0, -1);
      else if (/ies$/i.test(w)) next = w.slice(0, -3) + (w.slice(-1) === 'S' ? 'Y' : 'y');
      else if (/(sses|shes|ches|xes|zzes)$/i.test(w)) next = w.slice(0, -2);
      else next = w.slice(0, -1);
      parts[i] = next;
      return parts.join('');
    }
    return String(words);
  }
  function minutesOf(hhmm) { var p = String(hhmm).split(':'); return +p[0] * 60 + +p[1]; }

  // The date, time and weekday right now in a time zone, e.g. 'America/Chicago'.
  function localNow(timeZone, now) {
    var parts = {};
    new Intl.DateTimeFormat('en-US', { timeZone: timeZone || 'UTC', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' })
      .formatToParts(now || new Date()).forEach(function (p) { parts[p.type] = p.value; });
    return {
      key: parts.year + '-' + parts.month + '-' + parts.day,
      minutes: (+parts.hour % 24) * 60 + +parts.minute,
      dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday)
    };
  }
  // Due when the set time has passed today (within the window) and it hasn't gone out today yet.
  // The schedule runs every 15 minutes, so a time after 11:44 PM goes out at 11:45, not after midnight on the wrong day.
  function due(time, local, lastKey) {
    if (!time) return false;
    var at = Math.min(minutesOf(time), 23 * 60 + 44);
    return local.minutes >= at && local.minutes < at + WINDOW_MINUTES && lastKey !== local.key;
  }

  // ---------- message text ----------
  // Sub-deadlines (not the final deadline) ending within two days that still need something.
  function checkpointLines(E, s) {
    return s.periods.filter(function (p) {
      return p.kind !== 'final' && !p.met && p.endDay - s.today <= CHECKPOINT_DAYS && s.kind !== 'count';
    }).map(function (p) {
      var left = p.endDay - s.today;
      var name = p.name.replace(/^This /, 'this ');
      var when = left === 0 ? 'Last day of ' + name : (left === 1 ? '1 day' : left + ' days') + ' left in ' + name;
      return when + ', ' + num(p.need) + ' to go.';
    });
  }
  function morning(E, goal, s, withCheckpoints) {
    // A count goal has no daily number: speak up only when the next one is due within 3 days or overdue.
    if (s.kind === 'count' && s.status === 'active' && s.nextDue && s.nextDueDay - s.today <= 3) {
      var left = s.nextDueDay - s.today;
      return { kind: 'morning', title: goal.name || 'Deadline', body: (left < 0 ? 'Your next one was due ' + (left === -1 ? 'yesterday' : -left + ' days ago')
        : left === 0 ? 'Your next one is due today' : 'Your next one is due in ' + (left === 1 ? '1 day' : left + ' days')) + '. ' + num(s.done) + ' of ' + num(s.target) + ' ' + unit(goal, s.target) + ' done.' };
    }
    if (s.status !== 'active' || s.isRest || !(s.todayTarget > 0)) return null;
    var body = 'Today: ' + num(s.todayTarget) + ' ' + unit(goal, s.todayTarget) + '. Day ' + s.dayNum + ' of ' + s.totalDays + ', ' + num(s.done) + ' done.';
    if (withCheckpoints) body += checkpointLines(E, s).map(function (l) { return ' ' + l; }).join('');
    return { kind: 'morning', title: goal.name || 'Deadline', body: body };
  }
  function checkpointsOnly(E, goal, s) {
    if (s.status !== 'active') return null;
    var lines = checkpointLines(E, s);
    return lines.length ? { kind: 'checkpoint', title: goal.name || 'Deadline', body: lines.join(' ') } : null;
  }
  function evening(E, goal, s) {
    if (s.status !== 'active' || s.isRest || !(s.todayLeft > 0)) return null;
    return { kind: 'evening', title: goal.name || 'Deadline',
      body: num(s.todayLeft) + ' left to stay on pace today. ' + num(s.doneToday) + ' of ' + num(s.todayTarget) + ' done.' };
  }
  function daysUntil(n) { return 'Next one due ' + (n === 0 ? 'today.' : n === 1 ? 'tomorrow.' : 'in ' + n + ' days.'); }
  // The last 7 days (today included) and what the next 7 ask for.
  function weekly(E, goal, s) {
    var p = s.plan;
    if (s.today < p.start + 1 || s.today > p.end + 7) return null;
    var from = Math.max(p.start, s.today - 6), to = Math.min(s.today, p.end);
    var done = E.doneThrough(p, to) - E.doneThrough(p, from - 1);
    var planned = E.paceThrough(p, to) - E.paceThrough(p, from - 1);
    if (!p.decimals) planned = Math.round(planned);
    var best = 0;
    for (var d = from; d <= to; d++) best = Math.max(best, +(goal.logs || {})[E.dayToKey(d)] || 0);
    var next = 0;
    for (d = s.today + 1; d <= Math.min(s.today + 7, p.end); d++) next += s.targets[d] || 0;
    // A handful of big ones: no weekly plan to compare with, so say where it stands.
    if (s.kind === 'count') {
      return { kind: 'weekly', title: (goal.name || 'Deadline') + ': your week', body: (done > 0 ? num(done) + ' this week. ' : '') + num(s.done) + ' of ' + num(s.target) + ' ' + unit(goal, s.target) + ' done.' +
        (s.done >= s.target ? ' Goal reached.' : s.today >= p.end ? ' The deadline has passed.' : s.nextDue ? (s.overdue ? ' The next one is overdue.' : ' ' + daysUntil(s.nextDueDay - s.today)) : '') };
    }
    var body = 'This week: ' + num(done) + ' of ' + num(planned) + ' ' + unit(goal, planned) + '.';
    if (s.stats.streak > 1) body += ' Streak: ' + s.stats.streak + ' days.';
    if (best > 0) body += ' Best day: ' + num(best) + '.';
    body += s.done >= s.target ? ' Goal reached.' : s.today < p.end ? ' Next week: ' + num(next) + '.' : ' The deadline has passed: ' + num(s.done) + ' of ' + num(s.target) + ' in all.';
    return { kind: 'weekly', title: (goal.name || 'Deadline') + ': your week', body: body };
  }

  // A goal still needs something today: it's running, today isn't a day off, and some is left.
  // The app icon counts these goals (not the amounts, which can be different units).
  function owes(s) { return s.status === 'active' && !s.isRest && s.todayLeft > 0; }
  function badgeCount(E, goals, todayKey) { return goals.filter(function (g) { return owes(E.summary(g, todayKey)); }).length; }
  // Everything due right now for one phone.
  //   goals     the deadlines this person takes part in, with their own logs and days off
  //   prefs     the phone's settings
  //   lastSent  { morning: 'YYYY-MM-DD', evening: ..., weekly: ... } from earlier runs
  //   local     localNow(timeZone)
  // Returns { messages, lastSent, badge }.
  function due_messages(E, goals, prefs, lastSent, local) {
    prefs = withDefaults(prefs);
    lastSent = Object.assign({}, lastSent || {});
    var messages = [];
    var summaries = goals.map(function (g) { return { goal: g, s: E.summary(g, local.key) }; });
    var badge = summaries.filter(function (x) { return owes(x.s); }).length;

    function run(kind, time, build, onDay) {
      if (onDay === false || !due(time, local, lastSent[kind])) return;
      lastSent[kind] = local.key;
      summaries.forEach(function (x) { var m = build(x.goal, x.s); if (m) { m.goalId = x.goal.id; messages.push(m); } });
    }
    run('morning', prefs.morning, function (g, s) { return morning(E, g, s, prefs.checkpoints); });
    if (!prefs.morning && prefs.checkpoints) run('checkpoint', '07:00', function (g, s) { return checkpointsOnly(E, g, s); });
    run('evening', prefs.evening, function (g, s) { return evening(E, g, s); });
    run('weekly', prefs.weekly, function (g, s) { return weekly(E, g, s); }, local.dow === +prefs.weeklyDay);
    // One-time reminders from the calendar.
    prefs.reminders.forEach(function (r) {
      var key = 'r:' + r.id;
      if (r.date !== local.key || !due(r.time, local, lastSent[key])) return;
      lastSent[key] = local.key;
      var live = summaries.filter(function (x) { return x.s.status === 'active' && !x.s.isRest && x.s.todayLeft > 0; })[0];
      messages.push({ kind: 'reminder', goalId: r.id, title: r.note ? 'Reminder' : (live ? live.goal.name || 'Deadline' : 'Deadline'),
        body: (r.note ? (/[.!?]$/.test(r.note) ? r.note : r.note + '.') : 'Your reminder from Deadline.') + (live ? ' ' + num(live.s.todayLeft) + ' ' + unit(live.goal, live.s.todayLeft) + ' left today.' : '') });
    });
    // Forget reminders that have passed.
    Object.keys(lastSent).forEach(function (k) { if (k.indexOf('r:') === 0 && lastSent[k] < local.key) delete lastSent[k]; });
    messages.forEach(function (m) { m.badge = prefs.badge ? badge : 0; m.tag = 'deadline-' + m.kind + '-' + m.goalId; });
    return { messages: messages, lastSent: lastSent, badge: prefs.badge ? badge : 0 };
  }

  // ---------- teammates ----------
  // One alert per workout, not one per set. New work by teammates is held until nobody on the goal has logged for
  // TEAM_QUIET minutes (or TEAM_LONGEST minutes have gone by), then sent as one message with the total. After that
  // the goal stays quiet for TEAM_GAP minutes; anything logged meanwhile goes in the next message.
  // A small top-up (under a tenth of what was already announced for that person's day) isn't worth its own alert:
  // going from 45 to 46 waits and is counted in the next one.
  //   teams     [{ goal, people: [{ id, name, logs: [{ day, amount, at }] }] }]   recent logs, `at` in milliseconds
  //   lastSent  this phone's memory. 't:<goal id>' holds { at: last alert, since: waiting since, who: { id: [day, amount told] } }
  // The schedule runs every 15 minutes give or take a few seconds, so each time has a minute of slack.
  var MINUTE = 60000, TEAM_QUIET = 14, TEAM_LONGEST = 59, TEAM_GAP = 59, TEAM_STALE = 45, TEAM_SMALL = 0.1;
  function teamDigest(teams, lastSent, now) {
    lastSent = Object.assign({}, lastSent || {});
    var messages = [];
    teams.forEach(function (t) {
      var key = 't:' + t.goal.id, old = lastSent[key] || {};
      var st = Object.assign({ at: 0, since: 0 }, old, { who: Object.assign({}, old.who) });
      var waiting = [], latest = 0, worth = false;
      t.people.forEach(function (p) {
        var fresh = 0, last = null;
        p.logs.slice().sort(function (a, b) { return a.day < b.day ? -1 : 1; }).forEach(function (l) {
          var known = st.who[p.id];
          if (known && l.day < known[0]) return;
          // First time this phone hears of this person: work from a while ago is old news.
          if (!known && now - l.at > TEAM_STALE * MINUTE) { st.who[p.id] = [l.day, l.amount]; return; }
          if (!known) known = st.who[p.id] = [l.day, 0];
          var told = known[0] === l.day ? known[1] : 0;
          if (l.amount < told) { st.who[p.id] = [l.day, l.amount]; return; }   // corrected downwards: say nothing
          if (l.amount > told) { if (l.amount - told >= told * TEAM_SMALL) worth = true; fresh += l.amount - told; last = l; latest = Math.max(latest, l.at); }
        });
        if (last) waiting.push({ id: p.id, name: p.name, amount: fresh, last: last });
      });
      if (!worth) st.since = 0;
      else {
        st.since = st.since || now;
        var done = now - latest >= TEAM_QUIET * MINUTE || now - st.since >= TEAM_LONGEST * MINUTE;
        if (done && now - st.at >= TEAM_GAP * MINUTE) {
          messages.push(teamMessage(t.goal, waiting));
          waiting.forEach(function (w) { st.who[w.id] = [w.last.day, w.last.amount]; });
          st.at = now; st.since = 0;
        }
      }
      if (Object.keys(st.who).length) lastSent[key] = st;
    });
    // Forget goals nobody has logged on for a few days.
    var cutoff = new Date(now - 4 * 24 * 60 * MINUTE).toISOString().slice(0, 10);
    Object.keys(lastSent).forEach(function (k) {
      if (k.indexOf('t:') !== 0) return;
      var who = lastSent[k].who || {};
      if (!Object.keys(who).some(function (id) { return who[id][0] >= cutoff; })) delete lastSent[k];
    });
    return { messages: messages, lastSent: lastSent };
  }
  // "Alex logged 60 push-ups, 160 today." With several people: "Alex logged 60 push-ups. Sam logged 40."
  function teamMessage(goal, waiting) {
    var list = waiting.slice().sort(function (a, b) { return b.amount - a.amount; }), rest = list.length - 3;
    var body = list.slice(0, 3).map(function (w, i) {
      return (w.name || 'A teammate') + ' logged ' + num(w.amount) + (i === 0 && goal.unit ? ' ' + unit(goal, w.amount) : '') +
        (list.length === 1 && w.last.amount > w.amount ? ', ' + num(w.last.amount) + ' today.' : '.');
    }).join(' ');
    if (rest > 0) body += ' ' + rest + ' more ' + (rest === 1 ? 'teammate' : 'teammates') + ' logged too.';
    return { kind: 'team', goalId: goal.id, title: goal.name || 'Deadline', tag: 'deadline-team-' + goal.id, body: body };
  }

  // The same deadline shape the app uses, from database rows.
  function goalFromRows(row, member, logs) {
    var byDay = {};
    (logs || []).forEach(function (l) { byDay[l.day] = +l.amount; });
    var set = row.settings || {};
    return {
      kind: set.kind === 'event' || set.kind === 'count' ? set.kind : 'total',
      id: row.id, name: row.name, unit: row.unit, target: +row.target, start: row.start_date, end: row.end_date,
      cadences: row.cadences || [], weekStart: row.week_start, custom: row.custom || [], offDays: row.off_days || [],
      catchUp: row.catch_up, logs: byDay, restDays: (member && member.rest_days) || {}
    };
  }

  var api = {
    DEFAULTS: DEFAULTS, withDefaults: withDefaults, localNow: localNow, due: due,
    morning: morning, evening: evening, weekly: weekly, checkpointLines: checkpointLines,
    messages: due_messages, badgeCount: badgeCount, teamDigest: teamDigest, singular: singular, goalFromRows: goalFromRows
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DeadlineNotify = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
