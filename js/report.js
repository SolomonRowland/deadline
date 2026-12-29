// The completion report for a finished goal: how every day went, and the totals by week and month.
// No DOM and no network, so the same numbers feed the report page, both PDFs and the tests.
//
// A day is one of:
//   hit      logged at least that day's target
//   partial  logged something, but less than the target
//   missed   an active day with a target and nothing logged
//   off      a day off (anything logged on it still counts toward the total)
//   free     nothing was due (the goal was already reached, or the plan asked for nothing)
//
// Goal types change what the report is about, not its shape:
//   total   days hit and missed, streaks, the daily average
//   event   training weeks hit, the biggest week, and whether the day itself was done (goal.completed, goal.result)
//   count   each one logged (with its name), the gaps between them and the best month; there are no missed days
// Extra things tracked per day (goal.extras, goal.more) are summed, averaged or their best taken.
(function (root) {
  'use strict';
  var EPS = 1e-9;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  // A goal has a report once it's reached, or once its deadline has passed.
  // What to call the most logged in one entry. Reps come in sets; miles, pages and dollars don't.
  var REPS = /\b((push|pull|sit|chin|press|step|muscle|get)[- ]?ups?|burpees?|squats?|lunges?|dips?|crunch(es)?|jumping jacks?|jacks?|curls?|press(es)?|deadlifts?|rows?|swings?|thrusters?|reps?|repetitions?)\b/i;
  function inSets(goal) { return REPS.test(goal.unit || goal.name || ''); }
  function recordName(goal) { return inSets(goal) ? 'Single Set Record' : 'Most in One Go'; }

  function isFinished(E, goal, todayKey) {
    var plan = E.buildPlan(goal), today = E.keyToDay(todayKey || E.localTodayKey());
    if (!(plan.total > 0) || today < plan.start) return false;
    // Training ends on the day itself, however much was logged along the way.
    if (plan.kind === 'event') return today >= plan.end || !!goal.completed;
    return today > plan.end || E.doneThrough(plan, Math.min(today, plan.end)) >= plan.total - EPS;
  }

  function build(E, goal, todayKey) {
    var plan = E.buildPlan(goal), today = E.keyToDay(todayKey || E.localTodayKey());
    var last = Math.min(today, plan.end), total = plan.total;
    var round = function (x) { return plan.decimals ? Math.round(x * 10) / 10 : Math.round(x); };
    var logs = goal.logs || {}, more = goal.more || {}, kind = plan.kind, wins = [];
    var days = [], counts = { hit: 0, partial: 0, missed: 0, off: 0, free: 0 };
    var best = { amount: 0, key: null }, top = { amount: 0, key: null }, finishedDay = null;
    var streak = 0, longest = 0, longestEnd = null, day;
    for (day = plan.start; day <= last; day++) {
      var key = E.dayToKey(day), done = +logs[key] || 0, active = E.isActive(plan, day);
      var target = active ? (E.requiredOn || E.targetOn)(plan, day) : 0, cum = E.doneThrough(plan, day);
      var status = plan.loose ? (done > 0 ? 'hit' : active ? 'free' : 'off')
        : !active ? 'off' : done > 0 && done >= target - EPS ? 'hit' : done > 0 ? 'partial' : target > EPS ? 'missed' : 'free';
      if (plan.loose && done > 0) wins.push({ key: key, amount: done, cum: cum, note: (more[key] && more[key].note) || '' });
      counts[status]++;
      if (done > best.amount) best = { amount: done, key: key };
      // The most added in one go, never more than the day's own total.
      var one = plan.loose ? 0 : Math.min(+(more[key] || {}).top || 0, done);
      if (one > top.amount) top = { amount: one, key: key };
      if (finishedDay == null && total > 0 && cum >= total - EPS) finishedDay = day;
      if (status === 'hit') { streak++; if (streak > longest) { longest = streak; longestEnd = key; } }
      else if (status === 'partial' || status === 'missed') streak = 0;
      days.push({ day: day, key: key, dow: E.parts(day).dow, target: target, done: done, cum: cum, top: one, pace: E.paceThrough(plan, day), status: status, more: more[key] || null });
    }

    // Totals for a run of days: what the steady pace planned, what was done, and how the days went.
    function span(from, to, label) {
      var out = { label: label, startKey: E.dayToKey(from), endKey: E.dayToKey(to), hit: 0, partial: 0, missed: 0, off: 0, free: 0, top: 0 };
      out.planned = round(E.paceThrough(plan, to) - E.paceThrough(plan, from - 1));
      out.done = E.doneThrough(plan, to) - E.doneThrough(plan, from - 1);
      out.cum = E.doneThrough(plan, to);
      for (var d = from; d <= to; d++) { out[days[d - plan.start].status]++; out.top = Math.max(out.top, days[d - plan.start].top); }
      out.active = out.hit + out.partial + out.missed;
      return out;
    }
    // Finished early: the weeks and months stop there (or at the last thing logged), so none after it look missed.
    var stop = last;
    if (kind !== 'event' && finishedDay != null) while (stop > finishedDay && !days[stop - plan.start].done) stop--;
    var weeks = [], months = [], from = plan.start, weekStart = goal.weekStart === 0 ? 0 : 1;
    for (day = plan.start; day <= stop; day++) {
      var endsWeek = day === stop || E.parts(day + 1).dow === weekStart;
      if (endsWeek) { weeks.push(span(from, day, 'Week ' + (weeks.length + 1))); from = day + 1; }
    }
    from = plan.start;
    for (day = plan.start; day <= stop; day++) {
      var p = E.parts(day);
      if (day === stop || E.parts(day + 1).m !== p.m) { months.push(span(from, day, MONTHS[p.m] + ' ' + p.y)); from = day + 1; }
    }

    var doneAll = E.doneThrough(plan, last), counted = counts.hit + counts.partial + counts.missed;
    var reached = total > 0 && doneAll >= total - EPS;
    var daysEarly = reached && finishedDay != null ? plan.end - finishedDay : 0;
    var headline = !reached ? Math.floor(doneAll / total * 100) + '% of the goal'
      : daysEarly > 0 ? 'Finished ' + daysEarly + (daysEarly === 1 ? ' day' : ' days') + ' early' : 'Finished on deadline day';
    var near = plan.decimals ? 0.05 : 0.5;   // a week within rounding of its plan counts as hit
    var weeksHit = weeks.filter(function (w) { return w.done > 0 && w.done >= w.planned - near; }).length;
    var bestOf = function (list) { return list.reduce(function (b, x) { return x.done > b.done ? x : b; }, { done: 0, label: '' }); };
    if (kind === 'event') {
      // The app can't know whether the day happened: the person says so on the report page.
      reached = !!goal.completed; daysEarly = 0; finishedDay = reached ? plan.end : null;
      headline = !reached ? Math.floor(doneAll / total * 100) + '% of the training plan' : goal.result ? 'Result: ' + goal.result : 'Trained for it and did it';
    }
    // Extra things tracked alongside the main number.
    var extras = (goal.extras || []).filter(function (x) { return x && x.name; }).map(function (x) {
      var sum = 0, n = 0, top = 0;
      days.forEach(function (d) { var v = d.more ? +d.more[x.id] : NaN; if (v > 0) { sum += v; n++; if (v > top) top = v; } });
      return { id: x.id, name: x.name, agg: x.agg, days: n, value: x.agg === 'average' ? (n ? sum / n : 0) : x.agg === 'best' ? top : sum };
    });
    return {
      kind: kind, completed: !!goal.completed, result: goal.result || '', extras: extras, wins: wins,
      weeksHit: weeksHit, bestWeek: bestOf(weeks), bestMonth: bestOf(months),
      gap: wins.length > 1 ? (E.keyToDay(wins[wins.length - 1].key) - E.keyToDay(wins[0].key)) / (wins.length - 1) : 0,
      // The ring on the certificate is the goal itself: full when it was finished.
      ring: Math.min(100, kind === 'event' ? (reached ? 100 : doneAll / total * 100) : total ? doneAll / total * 100 : 0),
      name: goal.name || 'Goal', unit: goal.unit || 'done', decimals: plan.decimals,
      target: total, done: doneAll, percent: total ? doneAll / total * 100 : 0, reached: reached,
      over: Math.max(0, doneAll - total), short: Math.max(0, total - doneAll),
      startKey: E.dayToKey(plan.start), endKey: E.dayToKey(plan.end), lastKey: E.dayToKey(last),
      finishedKey: reached && finishedDay != null ? E.dayToKey(finishedDay) : null, daysEarly: daysEarly,
      totalDays: plan.count, daysTaken: (reached && finishedDay != null ? finishedDay : last) - plan.start + 1,
      counts: counts, counted: counted, hitRate: counted ? counts.hit / counted * 100 : 0,
      best: best, top: top, recordName: recordName(goal), inSets: inSets(goal), longestStreak: longest, longestStreakEndKey: longestEnd,
      average: counted ? doneAll / counted : 0,
      headline: headline, days: days, weeks: weeks, months: months
    };
  }

  // The six numbers under the headline, for the report page and the certificate.
  // f: { num(n, decimals), date(key), short(key) } so each screen formats its own way. Returns [label, value, note].
  function tiles(r, f) {
    var c = r.counts, s = function (n, word) { return f.num(n) + ' ' + word + (n === 1 ? '' : 's'); };
    // The record for one entry takes the Days Off spot once there is one; days off are counted in the day line and the tables.
    var off = r.top.amount > 0 ? [r.recordName, f.num(r.top.amount), f.date(r.top.key)] : ['Days Off', f.num(c.off), 'planned rest'];
    if (r.kind === 'event') return [
      ['Weeks Hit', f.num(r.weeksHit), 'of ' + s(r.weeks.length, 'week')],
      ['Biggest Week', f.num(r.bestWeek.done), r.bestWeek.label],
      ['Longest Day', f.num(r.best.amount), r.best.key ? f.date(r.best.key) : ''],
      ['Days Trained', f.num(c.hit + c.partial), 'of ' + s(r.days.length, 'day')],
      off,
      ['Weekly Average', f.num(r.weeks.length ? r.done / r.weeks.length : 0), 'per week']];
    if (r.kind === 'count') {
      var first = r.wins[0], last = r.wins[r.wins.length - 1];
      return [
        ['Days Out', f.num(r.wins.length), 'days with one logged'],
        ['Best Month', f.num(r.bestMonth.done), r.bestMonth.label],
        ['Biggest Day', f.num(r.best.amount), r.best.key ? f.date(r.best.key) : ''],
        ['Average Gap', f.num(r.gap), r.wins.length > 1 ? 'days between' : 'only one day logged'],
        ['First', first ? f.short(first.key) : '-', first ? first.note || f.date(first.key) : ''],
        ['Last', last ? f.short(last.key) : '-', last ? last.note || f.date(last.key) : '']];
    }
    return [
      ['Days Hit', f.num(c.hit), 'of ' + s(r.counted, 'active day')],
      ['Days Missed', f.num(c.missed), c.partial ? 'plus ' + f.num(c.partial) + ' partial' : 'nothing logged'],
      off,
      ['Longest Streak', f.num(r.longestStreak), r.longestStreak === 1 ? 'day in a row' : 'days in a row'],
      ['Best Day', f.num(r.best.amount), r.best.key ? f.date(r.best.key) : ''],
      ['Daily Average', f.num(r.average, r.decimals), 'per active day']];
  }

  var api = { build: build, isFinished: isFinished, tiles: tiles, recordName: recordName, inSets: inSets };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DeadlineReport = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
