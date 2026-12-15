// The completion report for a finished goal: how every day went, and the totals by week and month.
// No DOM and no network, so the same numbers feed the report page, both PDFs and the tests.
//
// A day is one of:
//   hit      logged at least that day's target
//   partial  logged something, but less than the target
//   missed   an active day with a target and nothing logged
//   off      a day off (anything logged on it still counts toward the total)
//   free     nothing was due (the goal was already reached, or the plan asked for nothing)
(function (root) {
  'use strict';
  var EPS = 1e-9;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  // A goal has a report once it's reached, or once its deadline has passed.
  function isFinished(E, goal, todayKey) {
    var plan = E.buildPlan(goal), today = E.keyToDay(todayKey || E.localTodayKey());
    if (!(plan.total > 0) || today < plan.start) return false;
    return today > plan.end || E.doneThrough(plan, Math.min(today, plan.end)) >= plan.total - EPS;
  }

  function build(E, goal, todayKey) {
    var plan = E.buildPlan(goal), today = E.keyToDay(todayKey || E.localTodayKey());
    var last = Math.min(today, plan.end), total = plan.total;
    var round = function (x) { return plan.decimals ? Math.round(x * 10) / 10 : Math.round(x); };
    var logs = goal.logs || {};

    var days = [], counts = { hit: 0, partial: 0, missed: 0, off: 0, free: 0 };
    var best = { amount: 0, key: null }, finishedDay = null;
    var streak = 0, longest = 0, longestEnd = null, day;
    for (day = plan.start; day <= last; day++) {
      var key = E.dayToKey(day), done = +logs[key] || 0, active = E.isActive(plan, day);
      var target = active ? E.targetOn(plan, day) : 0, cum = E.doneThrough(plan, day);
      var status = !active ? 'off' : done > 0 && done >= target - EPS ? 'hit' : done > 0 ? 'partial' : target > EPS ? 'missed' : 'free';
      counts[status]++;
      if (done > best.amount) best = { amount: done, key: key };
      if (finishedDay == null && total > 0 && cum >= total - EPS) finishedDay = day;
      if (status === 'hit') { streak++; if (streak > longest) { longest = streak; longestEnd = key; } }
      else if (status === 'partial' || status === 'missed') streak = 0;
      days.push({ day: day, key: key, dow: E.parts(day).dow, target: target, done: done, cum: cum, pace: E.paceThrough(plan, day), status: status });
    }

    // Totals for a run of days: what the steady pace planned, what was done, and how the days went.
    function span(from, to, label) {
      var out = { label: label, startKey: E.dayToKey(from), endKey: E.dayToKey(to), hit: 0, partial: 0, missed: 0, off: 0, free: 0 };
      out.planned = round(E.paceThrough(plan, to) - E.paceThrough(plan, from - 1));
      out.done = E.doneThrough(plan, to) - E.doneThrough(plan, from - 1);
      out.cum = E.doneThrough(plan, to);
      for (var d = from; d <= to; d++) out[days[d - plan.start].status]++;
      out.active = out.hit + out.partial + out.missed;
      return out;
    }
    var weeks = [], months = [], from = plan.start, weekStart = goal.weekStart === 0 ? 0 : 1;
    for (day = plan.start; day <= last; day++) {
      var endsWeek = day === last || E.parts(day + 1).dow === weekStart;
      if (endsWeek) { weeks.push(span(from, day, 'Week ' + (weeks.length + 1))); from = day + 1; }
    }
    from = plan.start;
    for (day = plan.start; day <= last; day++) {
      var p = E.parts(day);
      if (day === last || E.parts(day + 1).m !== p.m) { months.push(span(from, day, MONTHS[p.m] + ' ' + p.y)); from = day + 1; }
    }

    var doneAll = E.doneThrough(plan, last), counted = counts.hit + counts.partial + counts.missed;
    var reached = total > 0 && doneAll >= total - EPS;
    var daysEarly = reached && finishedDay != null ? plan.end - finishedDay : 0;
    var headline = !reached ? Math.floor(doneAll / total * 100) + '% of the goal'
      : daysEarly > 0 ? 'Finished ' + daysEarly + (daysEarly === 1 ? ' day' : ' days') + ' early' : 'Finished on deadline day';
    return {
      name: goal.name || 'Goal', unit: goal.unit || 'done', decimals: plan.decimals,
      target: total, done: doneAll, percent: total ? doneAll / total * 100 : 0, reached: reached,
      over: Math.max(0, doneAll - total), short: Math.max(0, total - doneAll),
      startKey: E.dayToKey(plan.start), endKey: E.dayToKey(plan.end), lastKey: E.dayToKey(last),
      finishedKey: reached && finishedDay != null ? E.dayToKey(finishedDay) : null, daysEarly: daysEarly,
      totalDays: plan.count, daysTaken: (reached && finishedDay != null ? finishedDay : last) - plan.start + 1,
      counts: counts, counted: counted, hitRate: counted ? counts.hit / counted * 100 : 0,
      best: best, longestStreak: longest, longestStreakEndKey: longestEnd,
      average: counted ? doneAll / counted : 0,
      headline: headline, days: days, weeks: weeks, months: months
    };
  }

  var api = { build: build, isFinished: isFinished };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DeadlineReport = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
