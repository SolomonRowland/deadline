// Deadline plan engine: all of the app's math. No DOM, so it runs in the browser and in Node tests.
//
// THE MODEL
// A deadline is a total (say 100,000) to reach between a start date and an end date.
//
// Days
//   scheduled day  any day that isn't one of the weekdays marked "always off"
//   active day     a scheduled day that hasn't been taken off as a one-time rest day
//
// Pace line
//   The steady plan: the total spread evenly over scheduled days. If the person typed their own
//   checkpoint totals ("30,000 by Mar 31"), the line runs straight between those instead.
//   One-time rest days never move the pace line. "Ahead" and "behind" are measured against it.
//
// Checkpoints (sub-deadlines)
//   Dates from the chosen cadences (every N days, weekly, every 2 weeks, monthly, quarterly,
//   half-year, yearly), any custom dates, and the deadline itself. Each one's target is the pace
//   line's running total on that date.
//
// Today's target
//   "spread" (default): what is still owed to the nearest checkpoint, divided by the active days
//       left before it:   (checkpoint total - done before today) / active days from today.
//       A short day raises the days after it, a big day lowers them, and days off move their
//       share to the other days before the same checkpoint. Once a checkpoint is covered, the
//       target works toward the next one.
//   "next": anything behind the pace line is owed in full on the next active day, on top of that
//       day's share of what's left in the period.
//
// The target for a day is fixed by what was done BEFORE that day, so it doesn't shift while logging.
//
// GOAL TYPES (goal.kind)
//   'total' (default)  a big number built a little each day. Everything above.
//   'event'            training for one big day. A weekly amount ramps from where you are now to a peak,
//                      eases off before the day, and is stored as one checkpoint total per week
//                      (marked auto), so the pace line and daily targets follow the ramp with no other change.
//   'count'            a handful of big ones (summits, races). No daily target and no missed days:
//                      the pace line only says when the next one is due.
(function (root) {
  'use strict';

  var MS_PER_DAY = 86400000;
  var EPS = 1e-9;
  var MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // Calendar cadences: the months (0-11) whose last day is a checkpoint.
  var CADENCE_MONTHS = {
    monthly: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    quarterly: [2, 5, 8, 11],
    half: [5, 11],
    yearly: [11]
  };

  // ---------- dates ----------
  // Days are handled as whole-day numbers (days since 1970-01-01, in UTC) so daylight saving
  // changes can never shift a date. Keys are 'YYYY-MM-DD' strings in the person's local calendar.
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function keyToDay(key) {
    var p = String(key).split('-');
    return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / MS_PER_DAY);
  }
  function dayToKey(day) {
    var d = new Date(day * MS_PER_DAY);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  function parts(day) {
    var d = new Date(day * MS_PER_DAY);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), dow: d.getUTCDay() };
  }
  function localTodayKey(now) {
    now = now || new Date();
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  }
  function lastDayOfMonth(year, month) { return Math.round(Date.UTC(year, month + 1, 0) / MS_PER_DAY); }
  function monthName(day) { return MONTH_NAMES[parts(day).m]; }

  // ---------- cadences ----------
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

  // Name of the period that ends on `endDay`, for the cards on the Today screen.
  function periodName(c, endDay) {
    switch (c.type) {
      case 'days': return 'This ' + c.n + '-day block';
      case 'weekly': return 'This week';
      case 'biweekly': return 'This 2-week block';
      case 'monthly': return monthName(endDay);
      case 'quarterly': return 'Q' + (Math.floor(parts(endDay).m / 3) + 1);
      case 'half': return (parts(endDay).m < 6 ? 'First' : 'Second') + ' half';
      case 'yearly': return String(parts(endDay).y);
    }
    return c.type;
  }

  // Checkpoint days for one cadence, strictly before the deadline (the deadline is its own checkpoint).
  //   days:      every N days counted from the start date
  //   weekly:    the last day of each week (the day before `weekStart`)
  //   biweekly:  every second week-end, so it always lines up with the weekly ones
  //   calendar:  the last day of the month, quarter, half or year
  function cadenceDays(c, start, end, weekStart) {
    var out = [], d;
    if (c.type === 'days') {
      var n = Math.max(1, Math.floor(+c.n || 1));
      for (d = start + n - 1; d < end; d += n) out.push(d);
    } else if (c.type === 'weekly' || c.type === 'biweekly') {
      var lastDow = ((weekStart === 0 ? 0 : 1) + 6) % 7;
      var week = 0;
      for (d = start + ((lastDow - parts(start).dow + 7) % 7); d < end; d += 7, week++) {
        if (c.type === 'weekly' || week % 2 === 1) out.push(d);
      }
    } else if (CADENCE_MONTHS[c.type]) {
      for (var y = parts(start).y, lastYear = parts(end).y; y <= lastYear; y++) {
        for (var i = 0; i < CADENCE_MONTHS[c.type].length; i++) {
          d = lastDayOfMonth(y, CADENCE_MONTHS[c.type][i]);
          if (d >= start && d < end) out.push(d);
        }
      }
    }
    return out;
  }

  // ---------- training plans ----------
  var TAPERS = { 1: [0.6], 2: [0.75, 0.5], 3: [0.8, 0.6, 0.4] };
  // The weeks of a training goal: { n, startDay, endDay, days, amount, phase }.
  //   goal.train = { from: weekly amount now, peak: biggest week, taper: 'auto' | 0-3 weeks, cutback: true | false }
  // Phases: build, easy (every 4th week is 20% lighter), peak, taper, event (the week of the day itself).
  // A week cut short by the start date or the event day gets its share by days.
  function trainingWeeks(goal) {
    var start = keyToDay(goal.start), end = keyToDay(goal.end), t = goal.train || {};
    if (!isFinite(start) || !(end >= start)) return [];
    var from = Math.max(0, +t.from || 0), peak = Math.max(from, +t.peak || 0);
    var weeks = [], s = start;
    cadenceDays({ type: 'weekly' }, start, end, goal.weekStart).concat([end]).forEach(function (e) {
      weeks.push({ n: weeks.length + 1, startDay: s, endDay: e, days: e - s + 1 }); s = e + 1;
    });
    var n = weeks.length;
    var taper = t.taper == null || t.taper === 'auto' ? (n >= 12 ? 2 : n >= 6 ? 1 : 0) : Math.max(0, Math.min(3, Math.floor(+t.taper || 0)));
    taper = Math.min(taper, n - 1);
    var build = n - taper, whole = peak >= 20;
    weeks.forEach(function (w, i) {
      var amount;
      if (i < build) {
        amount = from + (peak - from) * (build > 1 ? i / (build - 1) : 1);
        w.phase = i === build - 1 ? 'peak' : 'build';
        if (t.cutback !== false && build >= 6 && (i + 1) % 4 === 0 && i < build - 1) { amount *= 0.8; w.phase = 'easy'; }
      } else { amount = peak * TAPERS[taper][i - build]; w.phase = 'taper'; }
      if (i === n - 1 && n > 1) w.phase = 'event';
      if (w.days < 7) amount = amount * w.days / 7;
      w.amount = whole ? Math.round(amount) : Math.round(amount * 10) / 10;
    });
    return weeks;
  }
  // Turn the ramp into the goal's total and one checkpoint per week. Changes `goal`; returns the weeks.
  function applyTraining(goal) {
    var weeks = trainingWeeks(goal), cum = 0;
    goal.custom = weeks.map(function (w) {
      cum = Math.round((cum + w.amount) * 10) / 10;
      return { date: dayToKey(w.endDay), target: cum, label: 'Week ' + w.n, auto: true, phase: w.phase, amount: w.amount };
    });
    goal.target = cum;
    goal.cadences = [{ type: 'weekly' }];
    return weeks;
  }

  // Miles, hours, pounds and money come in parts; push-ups, pages and laps don't.
  var MEASURED = /(^|[^a-z])(mi|miles?|km|kms|kilomet(er|re)s?|k|met(er|re)s?|m|yards?|yds?|feet|ft|hours?|hrs?|h|gallons?|gal|lit(er|re)s?|l|ounces?|oz|pounds?|lbs?|kg|kgs|kilos?|kilograms?|grams?|tons?|acres?|dollars?|usd|euros?|[$€£])([^a-z]|$)/i;
  function isWhole(x) { return Math.abs(x - Math.round(x)) < EPS; }
  // Show a goal to one decimal place? Only small ones (under 20 a day), and only when parts make sense: the unit is
  // measured, a fraction has been typed somewhere, or an even day is less than one. 7.6 push-ups a day reads as 8.
  function usesDecimals(goal, total, perDay) {
    if (goal.kind === 'count' || perDay >= 20) return false;
    if (goal.kind === 'event' || perDay < 1 || !isWhole(total) || MEASURED.test(goal.unit || '')) return true;
    var logs = goal.logs || {};
    return Object.keys(logs).some(function (k) { return !isWhole(+logs[k] || 0); }) ||
      (goal.custom || []).some(function (c) { return c && c.target != null && c.target !== '' && !isWhole(+c.target || 0); });
  }

  // ---------- plan ----------
  // Everything about a deadline that doesn't depend on what day it is.
  function buildPlan(goal) {
    var start = keyToDay(goal.start), end = keyToDay(goal.end);
    if (!isFinite(start)) start = keyToDay(localTodayKey());
    if (!(end >= start)) end = start;
    var count = end - start + 1;
    var total = Math.max(0, +goal.target || 0);
    var logs = goal.logs || {}, rest = goal.restDays || {};
    var i;

    var offDow = {};
    (goal.offDays || []).forEach(function (dow) { offDow[dow] = true; });

    // Prefix sums make "how many active days / how much logged between two dates" instant.
    var scheduled = new Uint8Array(count), active = new Uint8Array(count);
    var scheduledTotal = 0;
    for (i = 0; i < count; i++) {
      scheduled[i] = offDow[parts(start + i).dow] ? 0 : 1;
      scheduledTotal += scheduled[i];
    }
    if (!scheduledTotal) {            // every weekday marked off: ignore that rather than divide by zero
      for (i = 0; i < count; i++) scheduled[i] = 1;
      scheduledTotal = count;
    }
    var scheduledSum = new Float64Array(count + 1), activeSum = new Float64Array(count + 1), logSum = new Float64Array(count + 1);
    for (i = 0; i < count; i++) {
      var key = dayToKey(start + i);
      active[i] = scheduled[i] && !rest[key] ? 1 : 0;
      scheduledSum[i + 1] = scheduledSum[i] + scheduled[i];
      activeSum[i + 1] = activeSum[i] + active[i];
      logSum[i + 1] = logSum[i] + (+logs[key] || 0);
    }

    // Checkpoints, merged by day.
    var byDay = {};
    function checkpointAt(day) {
      return byDay[day] || (byDay[day] = { day: day, key: dayToKey(day), labels: [], cadences: [], custom: null, isCustom: false, isFinal: false });
    }
    var cadenceLists = (goal.cadences || []).map(function (c, index) {
      var days = cadenceDays(c, start, end, goal.weekStart);
      days.forEach(function (day) { checkpointAt(day).cadences.push(index); });
      return { cadence: c, index: index, days: days };
    });
    (goal.custom || []).forEach(function (c) {
      if (!c || !c.date) return;
      var day = keyToDay(c.date);
      if (!(day >= start && day <= end)) return;
      var cp = checkpointAt(day);
      cp.isCustom = true;
      cp.auto = cp.auto !== false && !!c.auto;   // made by a training plan, not typed by the person
      cp.labels.push(c.label || 'Checkpoint');
      if (c.target !== '' && c.target != null && isFinite(+c.target)) cp.custom = Math.max(cp.custom || 0, +c.target);
    });
    var last = checkpointAt(end);
    last.isFinal = true;
    var checkpoints = Object.keys(byDay).map(function (k) { return byDay[k]; }).sort(function (a, b) { return a.day - b.day; });

    // Pace line. Anchors are the fixed points: zero before the start, each total the person typed,
    // and the full total on the deadline. Between anchors the line rises evenly per scheduled day.
    var anchors = [{ day: start - 1, cum: 0 }];
    checkpoints.forEach(function (cp) {
      if (cp.custom == null || cp.isFinal) return;
      var floor = anchors[anchors.length - 1].cum;       // totals can't go down, or above the goal
      anchors.push({ day: cp.day, cum: Math.min(total, Math.max(floor, cp.custom)) });
    });
    anchors.push({ day: end, cum: total });

    var pace = new Float64Array(count), a = 0;
    for (i = 0; i < count; i++) {
      while (start + i > anchors[a + 1].day) a++;
      var from = anchors[a], to = anchors[a + 1];
      var span = scheduledSum[to.day - start + 1] - scheduledSum[from.day - start + 1];
      var sofar = scheduledSum[i + 1] - scheduledSum[from.day - start + 1];
      pace[i] = span > 0 ? from.cum + (to.cum - from.cum) * sofar / span : to.cum;
    }
    // Count goals deal in whole ones: no daily target, and checkpoints round to a whole number.
    var loose = goal.kind === 'count';
    checkpoints.forEach(function (cp) { cp.cum = cp.isFinal ? total : loose ? Math.round(pace[cp.day - start]) : pace[cp.day - start]; });
    // If every day after a checkpoint is a day off, nothing can be done after it, so the whole goal is due by
    // that checkpoint. (Without this, taking the last days off left the final stretch's share never asked for.)
    for (i = checkpoints.length - 2; i >= 0; i--) {
      if (activeSum[count] - activeSum[checkpoints[i].day - start + 1] > 0) break;
      checkpoints[i].cum = total;
    }

    return {
      goal: goal, start: start, end: end, count: count, total: total,
      mode: goal.catchUp === 'next' ? 'next' : 'spread', loose: loose, kind: goal.kind === 'event' || loose ? goal.kind : 'total',
      active: active, activeSum: activeSum, logSum: logSum, pace: pace,
      checkpoints: checkpoints, cadenceLists: cadenceLists,
      small: total / scheduledTotal < 20,
      decimals: usesDecimals(goal, total, total / scheduledTotal) ? 1 : 0
    };
  }

  // ---------- plan lookups ----------
  function isActive(plan, day) { return day >= plan.start && day <= plan.end && plan.active[day - plan.start] === 1; }
  // Active days from `from` through `to`, inclusive.
  function activeBetween(plan, from, to) {
    from = Math.max(from, plan.start); to = Math.min(to, plan.end);
    return to < from ? 0 : plan.activeSum[to - plan.start + 1] - plan.activeSum[from - plan.start];
  }
  // Total logged from the start through `day`.
  function doneThrough(plan, day) {
    if (day < plan.start) return 0;
    // Logs have at most two decimals. Rounding here keeps ten lots of 0.1 equal to 1, not a hair under it.
    return Math.round(plan.logSum[Math.min(day, plan.end) - plan.start + 1] * 100) / 100;
  }
  function loggedOn(plan, day) { return +(plan.goal.logs || {})[dayToKey(day)] || 0; }
  // Where the pace line says you should be by the end of `day`.
  function paceThrough(plan, day) {
    if (day < plan.start) return 0;
    return plan.pace[Math.min(day, plan.end) - plan.start];
  }
  // Round a requirement up so that hitting the shown number always covers it.
  function roundUp(plan, x) {
    if (!(x > EPS)) return 0;
    return plan.decimals ? Math.ceil(x * 10 - EPS) / 10 : Math.ceil(x - EPS);
  }
  // Index of the first checkpoint on or after `day` (binary search).
  function firstCheckpointFrom(plan, day) {
    var lo = 0, hi = plan.checkpoints.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (plan.checkpoints[mid].day < day) lo = mid + 1; else hi = mid;
    }
    return lo;
  }
  function checkpointOn(plan, day) {
    var cp = plan.checkpoints[firstCheckpointFrom(plan, day)];
    return cp && cp.day === day ? cp : null;
  }

  // Daily numbers are rounded to friendly steps (90 or 115, not 91 or 113; steps of 1 under 10, 5 under 1,000, then 10, then 50; goals under 20 a day count in ones up to 20) while there is more than one active day
  // left before the next checkpoint. They round UP to the step, so doing the number shown always covers what the
  // plan needs that day (it can never leave you behind). Each new day is worked out again from what is actually
  // left, and the last day before a checkpoint takes the exact remainder, which is a little smaller.
  function friendlyStep(x, small) { return x < 10 || (small && x < 20) ? 1 : x < 1000 ? 5 : x < 5000 ? 10 : 50; }
  function friendly(plan, x, daysLeft) {
    if (plan.decimals || !(daysLeft > 1) || !(x > EPS)) return roundUp(plan, x);
    var step = friendlyStep(x, plan.small), n = Math.ceil(x / step - EPS) * step;
    return n > 0 ? n : roundUp(plan, x);
  }
  // A day's target, rounded: friendly while days remain, exact on the last day before a checkpoint.
  function roundedTarget(plan, day, doneBefore) {
    var x = rawTarget(plan, day, doneBefore);
    return friendly(plan, x, lastLeft);
  }

  // ---------- targets ----------
  // What `day` requires, given the total done before it. Not rounded. Also notes, in lastLeft, how many active
  // days (counting this one) remain before the checkpoint it works toward.
  var lastLeft = 0;
  function rawTarget(plan, day, doneBefore) {
    lastLeft = 0;
    if (plan.loose || !isActive(plan, day)) return 0;
    var base = doneBefore, carried = 0;
    if (plan.mode === 'next') {
      var line = paceThrough(plan, day - 1);
      if (line > doneBefore) { carried = line - doneBefore; base = line; }
    }
    // The nearest checkpoint that still owes something and has an active day left to do it on.
    for (var i = firstCheckpointFrom(plan, day); i < plan.checkpoints.length; i++) {
      var cp = plan.checkpoints[i];
      var owed = cp.cum - base, daysLeft = activeBetween(plan, day, cp.day);
      if (owed > EPS && daysLeft > 0) { lastLeft = daysLeft; return carried + owed / daysLeft; }
    }
    return carried;
  }
  function targetOn(plan, day) { return roundedTarget(plan, day, doneThrough(plan, day - 1)); }
  // What a past day actually needed, without the friendly rounding. A finished day is judged against this, so a
  // day done to the number shown before friendly rounding existed (91, say) still counts as hit, and anyone who
  // did the friendly number (95) did more than this anyway.
  function requiredOn(plan, day) { return roundUp(plan, rawTarget(plan, day, doneThrough(plan, day - 1))); }

  // The plan from `from` to the deadline if every day's target is hit exactly.
  function simulate(plan, from, doneBefore) {
    var out = [], done = doneBefore;
    for (var day = Math.max(from, plan.start); day <= plan.end; day++) {
      var target = roundedTarget(plan, day, done);
      done += target;
      out.push({ day: day, key: dayToKey(day), target: target, active: isActive(plan, day), cumAfter: done });
    }
    return out;
  }

  // Target for every day, keyed by day number. Past days: what the target was that day, given what
  // had been logged before it. Future days: the plan if today's target and every one after it is hit.
  function dayTargets(plan, today) {
    var targets = {};
    for (var day = plan.start; day <= Math.min(today, plan.end); day++) targets[day] = day < today ? requiredOn(plan, day) : targetOn(plan, day);
    if (today < plan.end) {
      var doneByTonight = today < plan.start ? 0
        : Math.max(doneThrough(plan, today), doneThrough(plan, today - 1) + (targets[today] || 0));
      simulate(plan, Math.max(today + 1, plan.start), doneByTonight).forEach(function (r) { targets[r.day] = r.target; });
    }
    return targets;
  }

  // ---------- summaries ----------
  // One sub-deadline period (or the whole deadline) as of `today`.
  function periodInfo(plan, today, name, startDay, endDay, kind) {
    var cum = checkpointOn(plan, endDay).cum;
    var previous = checkpointOn(plan, startDay - 1);
    var doneBefore = doneThrough(plan, today - 1), doneNow = doneThrough(plan, today);
    var daysLeft = activeBetween(plan, today, endDay);
    // Everything shown is rounded the same way, so "done" plus "to go" always equals the period's number.
    var whole = function (x) { return plan.decimals ? Math.round(x * 10) / 10 : Math.round(x); };
    var goalAt = whole(cum), planned = Math.max(0, goalAt - (previous ? whole(previous.cum) : 0));
    var doneIn = doneNow - doneThrough(plan, startDay - 1), need = Math.max(0, whole(goalAt - doneNow));
    // "Days left" and "a day" are from right now: once today's number is done, today no longer counts.
    var todayOpen = today >= plan.start && isActive(plan, today) && doneNow - doneBefore < targetOn(plan, today) - EPS;
    var leftNow = todayOpen ? daysLeft : activeBetween(plan, today + 1, endDay);
    if (leftNow <= 0 && need > 0 && daysLeft > 0) { leftNow = daysLeft; todayOpen = true; }
    // Part-way through today: finish today's number first, then split the rest over the days after it,
    // so this matches the ring on the Today card.
    var afterToday = activeBetween(plan, today + 1, endDay);
    var leftToday = todayOpen && today >= plan.start ? Math.max(0, targetOn(plan, today) - (doneNow - doneBefore)) : 0;
    var paceNow = leftNow <= 0 ? 0 : todayOpen && afterToday > 0 && doneNow > doneBefore ? friendly(plan, Math.max(0, need - leftToday) / afterToday, afterToday)
      : friendly(plan, need / leftNow, leftNow);
    return {
      kind: kind, name: name, startDay: startDay, endDay: endDay, startKey: dayToKey(startDay), endKey: dayToKey(endDay),
      cum: cum,                                                  // running total owed by the end of the period
      planned: planned,                                          // the period's own share of the goal
      doneIn: doneIn,                                            // logged inside the period
      need: need,                                                // still to go, including anything carried in
      carried: Math.max(0, whole(need - Math.max(0, planned - doneIn))), // the part of `need` owed from before this period
      activeLeft: daysLeft,                                      // active days left, counting today
      pace: daysLeft > 0 ? friendly(plan, (cum - doneBefore) / daysLeft, daysLeft) : 0, // this morning's number per day (friendly, like the ring)
      leftNow: leftNow,                                          // active days still to work on
      todayCounts: todayOpen,                                    // is today one of them?
      paceNow: paceNow,                                          // what's left, split over those days
      met: doneNow >= goalAt - EPS
    };
  }

  // Streak, best day and hit rate, from what was logged against each day's target.
  function stats(plan, today, targets) {
    var best = 0, bestKey = null, hit = 0, counted = 0, streak = 0, streakOpen = true;
    for (var day = Math.min(today, plan.end); day >= plan.start; day--) {
      var logged = loggedOn(plan, day);
      if (logged > 0 && logged >= best) { best = logged; bestKey = dayToKey(day); }
      if (!isActive(plan, day)) continue;                  // days off neither count nor break a streak
      var made = logged > 0 && logged >= (targets[day] || 0) - EPS;
      if (day === today && !made) continue;                // today isn't over yet
      if (!made && !plan.loose && !((targets[day] || 0) > EPS)) continue;   // nothing was due (the goal was already reached)
      counted++;
      if (made) { hit++; if (streakOpen) streak++; } else streakOpen = false;
    }
    return { streak: streak, bestDay: best, bestKey: bestKey, daysHit: hit, daysCounted: counted };
  }

  // Everything the screens need for one deadline on one day.
  function summary(goal, todayKey) {
    var plan = buildPlan(goal);
    var today = keyToDay(todayKey || localTodayKey());
    var status = today < plan.start ? 'before' : today > plan.end ? 'after' : 'active';
    var isLive = status === 'active';
    var targets = dayTargets(plan, today);
    var done = doneThrough(plan, today), doneBefore = doneThrough(plan, today - 1);
    var doneToday = isLive ? loggedOn(plan, today) : 0;
    var todayTarget = isLive ? targets[today] : 0;
    // Ahead or behind the pace line. In the morning it's measured up to yesterday. As today's logs come in it
    // can only get better: once what's done passes today's share of the line, it counts. And when today's
    // number is done, a shortfall that the plan is already spreading over the coming days is not "behind":
    // the plan has it covered, so the app says On Track instead.
    var aheadMorning = doneBefore - paceThrough(plan, today - 1);
    var aheadBy = isLive ? Math.max(aheadMorning, done - paceThrough(plan, today)) : aheadMorning;
    var onPlanToday = isLive && isActive(plan, today) && todayTarget > 0 && doneToday >= todayTarget - EPS;

    var out = {
      plan: plan, targets: targets, today: today, todayKey: dayToKey(today), status: status,
      dayNum: today - plan.start + 1, totalDays: plan.count, daysUntilStart: plan.start - today,
      target: plan.total, done: done, remaining: Math.max(0, plan.total - done),
      percent: plan.total ? Math.min(100, done / plan.total * 100) : 0,
      doneToday: doneToday, todayTarget: todayTarget, todayLeft: Math.max(0, Math.round((todayTarget - doneToday) * 100) / 100),
      isRest: isLive && !isActive(plan, today),
      offStanding: isLive && (goal.offDays || []).indexOf(parts(today).dow) >= 0,
      activeLeft: activeBetween(plan, today, plan.end),
      aheadBy: aheadBy,                                   // positive = ahead of the pace line (see above)
      onPlanToday: onPlanToday,                           // today's number is done
      periods: [], stats: stats(plan, today, targets)
    };

    if (isLive) {
      // The current period of each cadence, then the next custom checkpoint, then the deadline itself.
      plan.cadenceLists.forEach(function (list) {
        var ends = list.days.concat([plan.end]);
        for (var i = 0; i < ends.length; i++) {
          if (ends[i] < today) continue;
          var startDay = i ? ends[i - 1] + 1 : plan.start;
          // Two cadences can land on the same dates (a quarter clipped to a December start is just December): show it once.
          if (out.periods.some(function (p) { return p.startDay === startDay && p.endDay === ends[i]; })) break;
          out.periods.push(periodInfo(plan, today, periodName(list.cadence, ends[i]), startDay, ends[i], list.cadence.type));
          break;
        }
      });
      for (var k = firstCheckpointFrom(plan, today); k < plan.checkpoints.length; k++) {
        var cp = plan.checkpoints[k];
        if (!cp.isCustom || cp.isFinal || cp.auto) continue;
        // A checkpoint of your own is a running total, so it counts from the start like the deadline does.
        out.periods.push(periodInfo(plan, today, cp.labels.join(' · ') || 'Checkpoint', plan.start, cp.day, 'custom'));
        break;
      }
      out.periods.push(periodInfo(plan, today, 'Deadline', plan.start, plan.end, 'final'));
    }

    out.kind = plan.kind;
    if (plan.loose && done < plan.total - EPS && status !== 'before') {
      // When the next one is due: the first day the pace line reaches one more than is done.
      var want = Math.floor(done + EPS) + 1, due = plan.end;
      for (var d2 = 0; d2 < plan.count; d2++) if (plan.pace[d2] >= want - EPS) { due = plan.start + d2; break; }
      out.nextDue = dayToKey(due); out.nextDueDay = due; out.overdue = due < today;
    }
    if (plan.kind === 'event') {
      var autos = (goal.custom || []).filter(function (c) { return c && c.auto && c.date; });
      for (var w2 = 0; w2 < autos.length; w2++) {
        if (autos[w2].date >= out.todayKey || w2 === autos.length - 1) { out.train = { n: w2 + 1, of: autos.length, phase: autos[w2].phase || 'build', amount: +autos[w2].amount || 0 }; break; }
      }
    }

    // Where the current average would land by the deadline.
    var pastActive = activeBetween(plan, plan.start, Math.min(today - 1, plan.end));
    out.avgPerActiveDay = pastActive ? doneBefore / pastActive : 0;
    // Where your average takes you: what's done, today at the better of your average or what you've logged so far,
    // then your average on every active day after today.
    var avg = out.avgPerActiveDay, todayPart = isLive && isActive(plan, today) ? Math.max(doneToday, avg) : doneToday;
    out.projected = status === 'before' || !pastActive ? null : doneBefore + todayPart + avg * activeBetween(plan, today + 1, plan.end);
    return out;
  }

  var api = {
    keyToDay: keyToDay, dayToKey: dayToKey, parts: parts, localTodayKey: localTodayKey, monthName: monthName,
    cadenceDays: cadenceDays, cadenceLabel: cadenceLabel, trainingWeeks: trainingWeeks, applyTraining: applyTraining,
    buildPlan: buildPlan, summary: summary, simulate: simulate, dayTargets: dayTargets, targetOn: targetOn, stats: stats,
    requiredOn: requiredOn, isActive: isActive, activeBetween: activeBetween, doneThrough: doneThrough, paceThrough: paceThrough, roundUp: roundUp
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DeadlineEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
