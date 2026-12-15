// Deadline plan engine. No DOM here, so it runs in the browser and in Node tests.
//
// The model, in one paragraph:
// A goal is a total (e.g. 100,000) to reach between a start date and a deadline.
// Sub-deadlines ("checkpoints") come from cadences the user picks (every N days,
// weekly, every 2 weeks, monthly, quarterly, half-year, yearly) and from custom
// dated checkpoints. Each checkpoint has a cumulative target: by default the goal
// split evenly over scheduled days (days not in the standing "always off" list),
// or a number the user typed. One-off rest days do NOT shrink a checkpoint's
// target; they push that work onto the other active days before the checkpoint.
// Today's target is what's still owed to the nearest checkpoint, spread over the
// active days left before it:
//     (cum_k - done so far) / active days from today through k
// where k is the next checkpoint that still owes something. Because cum_k is
// cumulative, any earlier shortfall is part of it. So a short day raises the
// next days' targets, an extra-big day comes off this period's allotment, and
// taking Saturday and Sunday off spreads the week's remainder over the other five.
// Once a period is covered, the target moves on to the next checkpoint.
// A second "catch up tomorrow" mode puts the whole shortfall on the next active day.
(function (root) {
  'use strict';
  var DAY = 86400000;
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function keyToDay(k) { var p = String(k).split('-'); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / DAY); }
  function dayToKey(n) { var d = new Date(n * DAY); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function parts(n) { var d = new Date(n * DAY); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), dow: d.getUTCDay() }; }
  function localTodayKey(now) { now = now || new Date(); return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()); }
  function lastOfMonth(y, m) { return Math.round(Date.UTC(y, m + 1, 0) / DAY); }

  var MONTHS = { monthly: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], quarterly: [2, 5, 8, 11], half: [5, 11], yearly: [11] };

  function cadenceLabel(c) {
    switch (c.type) {
      case 'days': return 'Every ' + c.n + ' days';
      case 'weekly': return 'Weekly';
      case 'biweekly': return 'Every 2 weeks';
      case 'monthly': return 'Monthly';
      case 'quarterly': return 'Quarterly';
      case 'half': return 'Half-year';
      case 'yearly': return 'Yearly';
    }
    return c.type;
  }

  // Checkpoint days for one cadence, strictly before the deadline (the deadline is always its own checkpoint).
  function cadenceDays(c, s, e, weekStart) {
    var out = [], d;
    if (c.type === 'days') {
      var n = Math.max(1, Math.floor(+c.n || 1));
      for (d = s + n - 1; d < e; d += n) out.push(d);
    } else if (c.type === 'weekly' || c.type === 'biweekly') {
      var endDow = ((weekStart == null ? 1 : weekStart) + 6) % 7, k = 0;
      d = s + ((endDow - parts(s).dow + 7) % 7);
      for (; d < e; d += 7, k++) if (c.type === 'weekly' || k % 2 === 1) out.push(d);
    } else if (MONTHS[c.type]) {
      for (var y = parts(s).y, ey = parts(e).y; y <= ey; y++) {
        MONTHS[c.type].forEach(function (m) { var x = lastOfMonth(y, m); if (x >= s && x < e) out.push(x); });
      }
    }
    return out;
  }

  function buildPlan(goal) {
    var s = keyToDay(goal.start), e = keyToDay(goal.end);
    if (!(e >= s)) e = s;
    var N = e - s + 1, T = Math.max(0, +goal.target || 0);
    var off = {}; (goal.offDays || []).forEach(function (x) { off[x] = 1; });
    var rest = goal.restDays || {}, logs = goal.logs || {};
    var sched = new Uint8Array(N), active = new Uint8Array(N);
    var schedPre = new Float64Array(N + 1), actPre = new Float64Array(N + 1), logPre = new Float64Array(N + 1);
    var i, d, schedTotal = 0;
    for (i = 0; i < N; i++) { d = s + i; sched[i] = off[parts(d).dow] ? 0 : 1; schedTotal += sched[i]; }
    if (!schedTotal) { for (i = 0; i < N; i++) sched[i] = 1; schedTotal = N; }
    for (i = 0; i < N; i++) {
      var key = dayToKey(s + i);
      active[i] = sched[i] && !rest[key] ? 1 : 0;
      schedPre[i + 1] = schedPre[i] + sched[i];
      actPre[i + 1] = actPre[i] + active[i];
      logPre[i + 1] = logPre[i] + (+logs[key] || 0);
    }

    // Checkpoints, merged by day.
    var byDay = {}, cadenceLists = [];
    function at(day) { return byDay[day] || (byDay[day] = { day: day, key: dayToKey(day), labels: [], cadences: [], custom: null }); }
    (goal.cadences || []).forEach(function (c, ci) {
      var list = cadenceDays(c, s, e, goal.weekStart);
      cadenceLists.push({ cadence: c, index: ci, days: list });
      list.forEach(function (day) { var cp = at(day); cp.cadences.push(ci); });
    });
    (goal.custom || []).forEach(function (c) {
      if (!c || !c.date) return;
      var day = keyToDay(c.date);
      if (day < s || day > e) return;
      var cp = at(day);
      cp.labels.push(c.label || 'Checkpoint');
      if (c.target !== '' && c.target != null && isFinite(+c.target)) cp.custom = Math.max(cp.custom == null ? 0 : cp.custom, +c.target);
      cp.isCustom = true;
    });
    var fin = at(e); fin.labels.unshift('Deadline'); fin.isFinal = true;
    var cps = Object.keys(byDay).map(function (k) { return byDay[k]; }).sort(function (a, b) { return a.day - b.day; });
    var run = 0;
    cps.forEach(function (cp) {
      var base = cp.isFinal ? T : T * schedPre[cp.day - s + 1] / schedTotal;
      if (cp.custom != null && !cp.isFinal) base = cp.custom;
      run = Math.max(run, Math.min(base, T));
      cp.cum = cp.isFinal ? T : run;
    });

    // Baseline curve: each checkpoint-to-checkpoint segment's amount spread over its active days.
    var P = new Float64Array(N), prevCum = 0, prevIdx = -1, carry = 0, acc = 0;
    cps.forEach(function (cp) {
      var b = cp.day - s, a = prevIdx + 1, n = actPre[b + 1] - actPre[a];
      var amt = cp.cum - prevCum + carry, per = 0;
      if (n > 0) { per = amt / n; carry = 0; } else carry = amt;
      for (var j = a; j <= b; j++) { if (active[j]) acc += per; P[j] = acc; }
      prevCum = cp.cum; prevIdx = b;
    });

    var dailyBase = T / schedTotal;
    return {
      goal: goal, s: s, e: e, N: N, T: T, mode: goal.catchUp === 'next' ? 'next' : 'spread',
      active: active, actPre: actPre, logPre: logPre, P: P, cps: cps, cadenceLists: cadenceLists,
      decimals: dailyBase < 20 ? 1 : 0
    };
  }

  function isActive(p, d) { return d >= p.s && d <= p.e && p.active[d - p.s] === 1; }
  function activeBetween(p, a, b) { // inclusive
    a = Math.max(a, p.s); b = Math.min(b, p.e);
    return b < a ? 0 : p.actPre[b - p.s + 1] - p.actPre[a - p.s];
  }
  function doneThrough(p, d) { if (d < p.s) return 0; return p.logPre[Math.min(d, p.e) - p.s + 1]; }
  function loggedOn(p, d) { return +(p.goal.logs || {})[dayToKey(d)] || 0; }
  function planThrough(p, d) { if (d < p.s) return 0; return p.P[Math.min(d, p.e) - p.s]; }
  function roundUp(p, x) {
    if (x <= 0) return 0;
    return p.decimals ? Math.ceil(x * 10 - 1e-9) / 10 : Math.ceil(x - 1e-9);
  }

  // Required amount for day d given what was done before it. Unrounded.
  function rawTarget(p, d, doneBefore) {
    if (!isActive(p, d)) return 0;
    if (p.mode === 'next') return Math.max(0, planThrough(p, d) - doneBefore);
    // Work toward the nearest checkpoint that still owes something and has a day left to do it on.
    for (var k = 0; k < p.cps.length; k++) {
      var cp = p.cps[k];
      if (cp.day < d) continue;
      var owed = cp.cum - doneBefore, n = activeBetween(p, d, cp.day);
      if (owed <= 1e-9 || n <= 0) continue;
      return owed / n;
    }
    return 0;
  }
  function targetOn(p, d) { return roundUp(p, rawTarget(p, d, doneThrough(p, d - 1))); }

  // Forward plan from day `from`, assuming each day's target is hit exactly.
  function simulate(p, from, doneBefore) {
    var out = [], done = doneBefore;
    for (var d = Math.max(from, p.s); d <= p.e; d++) {
      var t = roundUp(p, rawTarget(p, d, done));
      out.push({ day: d, key: dayToKey(d), target: t, active: isActive(p, d), cumAfter: done + t });
      done += t;
    }
    return out;
  }

  // Per-day targets as they stood on each day: past days use what was really logged before them,
  // today uses today's target, and future days assume you hit today's target and every one after it.
  function dayTargets(p, today) {
    var map = {}, d;
    for (d = p.s; d <= Math.min(today, p.e); d++) map[d] = targetOn(p, d);
    if (today < p.e) {
      var start = Math.max(today + 1, p.s);
      var before = today < p.s ? 0 : Math.max(doneThrough(p, today), doneThrough(p, today - 1) + (map[today] || 0));
      simulate(p, start, before).forEach(function (r) { map[r.day] = r.target; });
    }
    return map;
  }

  var PERIOD_NAME = {
    days: function (c) { return 'This ' + c.n + '-day block'; }, weekly: function () { return 'This week'; },
    biweekly: function () { return 'This 2-week block'; }, monthly: function (c, end) { return monthName(end); },
    quarterly: function (c, end) { return 'Q' + (Math.floor(parts(end).m / 3) + 1); },
    half: function (c, end) { return (parts(end).m < 6 ? 'First' : 'Second') + ' half'; },
    yearly: function (c, end) { return String(parts(end).y); }
  };
  var MN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function monthName(day) { return MN[parts(day).m]; }

  function periodInfo(p, today, name, startDay, endDay, cum, kind) {
    var doneBefore = doneThrough(p, today - 1), doneNow = doneThrough(p, today);
    var prevCumIdx = startDay - 1;
    var startCum = 0;
    for (var k = 0; k < p.cps.length; k++) if (p.cps[k].day === prevCumIdx) startCum = p.cps[k].cum;
    var daysLeft = activeBetween(p, today, endDay);
    var need = Math.max(0, cum - doneNow);
    var pace = daysLeft > 0 ? roundUp(p, Math.max(0, cum - doneBefore) / daysLeft) : 0;
    return {
      kind: kind, name: name, startKey: dayToKey(startDay), endKey: dayToKey(endDay), endDay: endDay,
      cum: cum, planned: Math.max(0, cum - startCum), doneIn: doneNow - doneThrough(p, startDay - 1),
      need: roundUp(p, need), activeLeft: daysLeft, pace: pace, met: doneNow >= cum - 1e-9
    };
  }

  function summary(goal, todayKey) {
    var p = buildPlan(goal), t = keyToDay(todayKey || localTodayKey());
    var status = t < p.s ? 'before' : t > p.e ? 'after' : 'active';
    var done = doneThrough(p, t), doneToday = status === 'active' ? loggedOn(p, t) : 0;
    var todayTarget = status === 'active' ? targetOn(p, t) : 0;
    var out = {
      plan: p, today: t, todayKey: dayToKey(t), status: status,
      dayNum: t - p.s + 1, totalDays: p.N, daysUntilStart: p.s - t, daysLeft: Math.max(0, p.e - t + 1),
      done: done, doneToday: doneToday, target: p.T, remaining: Math.max(0, p.T - done),
      percent: p.T ? Math.min(100, done / p.T * 100) : 0,
      todayTarget: todayTarget, todayLeft: Math.max(0, todayTarget - doneToday),
      isRest: status === 'active' && !isActive(p, t),
      offStanding: status === 'active' && (goal.offDays || []).indexOf(parts(t).dow) >= 0,
      activeLeft: activeBetween(p, t, p.e),
      planToDate: planThrough(p, t - 1),
      aheadBy: doneThrough(p, t - 1) - planThrough(p, t - 1),
      periods: []
    };
    if (status === 'active') {
      p.cadenceLists.forEach(function (cl) {
        var all = cl.days.concat([p.e]);
        for (var i = 0; i < all.length; i++) {
          if (all[i] >= t) {
            var st = i ? all[i - 1] + 1 : p.s, cp = cpAt(p, all[i]);
            out.periods.push(periodInfo(p, t, PERIOD_NAME[cl.cadence.type](cl.cadence, all[i]), st, all[i], cp.cum, cl.cadence.type));
            break;
          }
        }
      });
      var nextCustom = p.cps.filter(function (c) { return c.isCustom && c.day >= t && !c.isFinal; })[0];
      if (nextCustom) {
        var prev = p.cps.filter(function (c) { return c.day < nextCustom.day; }).pop();
        out.periods.push(periodInfo(p, t, nextCustom.labels.join(' · '), prev ? prev.day + 1 : p.s, nextCustom.day, nextCustom.cum, 'custom'));
      }
      out.periods.push(periodInfo(p, t, 'Deadline', p.s, p.e, p.T, 'final'));
    }
    // Projection at the average so far per active day.
    var pastActive = activeBetween(p, p.s, Math.min(t - 1, p.e));
    var pastDone = doneThrough(p, t - 1);
    out.avgPerActiveDay = pastActive ? pastDone / pastActive : 0;
    out.projected = status === 'before' ? null : pastDone + out.avgPerActiveDay * activeBetween(p, t, p.e);
    return out;
  }
  function cpAt(p, day) { for (var k = 0; k < p.cps.length; k++) if (p.cps[k].day === day) return p.cps[k]; return null; }

  var api = {
    keyToDay: keyToDay, dayToKey: dayToKey, parts: parts, localTodayKey: localTodayKey,
    cadenceDays: cadenceDays, cadenceLabel: cadenceLabel, buildPlan: buildPlan, summary: summary,
    simulate: simulate, dayTargets: dayTargets, targetOn: targetOn, doneThrough: doneThrough,
    activeBetween: activeBetween, isActive: isActive, planThrough: planThrough, roundUp: roundUp, monthName: monthName
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DeadlineEngine = api;
})(this);
