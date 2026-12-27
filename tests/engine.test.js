// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');

function goal(over) {
  return Object.assign({ target: 100000, start: '2027-01-01', end: '2027-12-31', cadences: [], custom: [], offDays: [], restDays: {}, logs: {}, weekStart: 1 }, over);
}

test('even split with no sub-deadlines', () => {
  const s = E.summary(goal(), '2027-01-01');
  assert.equal(s.totalDays, 365);
  assert.equal(s.todayTarget, 275); // 100000 / 365 = 273.97, rounded up to a friendly 275
  assert.equal(s.dayNum, 1);
});

test('running total: day 2, 600 completed', () => {
  const s = E.summary(goal({ logs: { '2027-01-01': 300, '2027-01-02': 300 } }), '2027-01-02');
  assert.equal(s.dayNum, 2);
  assert.equal(s.done, 600);
});

// A 4-week goal of 10,000 with weekly checkpoints: each Mon-Sun week owes 2,500.
const fourWeeks = (over) => goal(Object.assign({ target: 10000, start: '2027-01-04', end: '2027-01-31', cadences: [{ type: 'weekly' }] }, over));

test('weekly checkpoints owe 2,500 each', () => {
  const p = E.buildPlan(fourWeeks());
  assert.deepEqual(p.checkpoints.map(c => [c.key, Math.round(c.cum)]), [
    ['2027-01-10', 2500], ['2027-01-17', 5000], ['2027-01-24', 7500], ['2027-01-31', 10000]]);
});

test('taking Saturday and Sunday off spreads the week over 5 days (500/day)', () => {
  const g = fourWeeks({ restDays: { '2027-01-09': true, '2027-01-10': true } });
  const s = E.summary(g, '2027-01-04');
  assert.equal(s.todayTarget, 500);
  const week = s.periods.find(x => x.kind === 'weekly');
  assert.equal(Math.round(week.planned), 2500);
  assert.equal(week.activeLeft, 5);
  // Rest days themselves owe nothing.
  assert.equal(E.summary(g, '2027-01-09').todayTarget, 0);
});

test('a short day spreads the shortfall over the rest of the week', () => {
  // Week target 2500 over 7 days = 357.14/day. Do only 25 on Monday.
  const s = E.summary(fourWeeks({ logs: { '2027-01-04': 25 } }), '2027-01-05');
  assert.equal(s.todayTarget, 415); // (2500 - 25) / 6 = 412.5, rounded up to 415
});

test('catch-up-tomorrow mode puts the whole shortfall on the next day', () => {
  // 300/day plan: 2100 a week, 7 days, 4 weeks = 8400
  const g = goal({ target: 8400, start: '2027-01-04', end: '2027-01-31', cadences: [{ type: 'weekly' }], catchUp: 'next' });
  g.logs['2027-01-04'] = 300; g.logs['2027-01-05'] = 300; g.logs['2027-01-06'] = 25;
  assert.equal(E.summary(g, '2027-01-07').todayTarget, 575); // 300 + 275 carried
  g.logs['2027-01-07'] = 300;
  assert.equal(E.summary(g, '2027-01-08').todayTarget, 575); // still 275 behind
  g.logs['2027-01-08'] = 600;
  assert.equal(E.summary(g, '2027-01-09').todayTarget, 290); // 25 ahead now: the 575 left this week over 2 days (287.5, rounded up to 290)
});

test('a big day lowers the following targets', () => {
  const s = E.summary(fourWeeks({ logs: { '2027-01-04': 1000 } }), '2027-01-05');
  assert.equal(s.todayTarget, Math.ceil(1500 / 6)); // 250
  assert.ok(s.aheadBy > 600);
});

test('being ahead of the week still respects later checkpoints', () => {
  // Finish the whole first week on Monday: Tuesday still needs pace for week 2.
  const s = E.summary(fourWeeks({ logs: { '2027-01-04': 2500 } }), '2027-01-05');
  assert.equal(s.todayTarget, 195); // 5000 cum by the 17th over 13 days: 192.3, rounded up to 195
});

test('standing days off shrink the schedule, not the goal', () => {
  const g = fourWeeks({ offDays: [0] }); // never Sundays
  const s = E.summary(g, '2027-01-04');
  assert.equal(s.todayTarget, 420); // 2500 / 6 = 416.7, rounded up to 420
  assert.equal(E.summary(g, '2027-01-10').isRest, true);
});

test('custom checkpoint with its own cumulative target', () => {
  const g = goal({ custom: [{ date: '2027-01-10', target: 5000, label: 'Kickoff push' }] });
  const s = E.summary(g, '2027-01-01');
  assert.equal(s.todayTarget, 500);
  assert.equal(s.periods.find(x => x.kind === 'custom').name, 'Kickoff push');
});

test('cadence checkpoint days', () => {
  const s = E.keyToDay('2027-01-01'), e = E.keyToDay('2027-12-31');
  const keys = c => E.cadenceDays(c, s, e, 1).map(E.dayToKey);
  assert.deepEqual(keys({ type: 'quarterly' }), ['2027-03-31', '2027-06-30', '2027-09-30']);
  assert.deepEqual(keys({ type: 'half' }), ['2027-06-30']);
  assert.equal(keys({ type: 'monthly' }).length, 11);
  assert.equal(keys({ type: 'monthly' })[1], '2027-02-28');
  assert.equal(keys({ type: 'weekly' })[0], '2027-01-03'); // 2027 starts on a Friday; first week ends Sunday
  assert.equal(keys({ type: 'biweekly' })[0], '2027-01-10');
  assert.deepEqual(keys({ type: 'days', n: 5 }).slice(0, 2), ['2027-01-05', '2027-01-10']);
});

test('a checkpoint whose days are all rest days rolls into the next one', () => {
  const rest = {}; for (let d = 4; d <= 10; d++) rest['2027-01-' + String(d).padStart(2, '0')] = true;
  const g = fourWeeks({ restDays: rest });
  assert.equal(E.summary(g, '2027-01-04').todayTarget, 0);
  assert.equal(E.summary(g, '2027-01-11').todayTarget, Math.ceil(5000 / 7));
});

test('following the plan every day lands exactly on the goal', () => {
  const g = goal({ cadences: [{ type: 'weekly' }, { type: 'monthly' }], restDays: { '2027-03-06': true, '2027-03-07': true, '2027-07-04': true } });
  const p = E.buildPlan(g);
  const sim = E.simulate(p, p.start, 0);
  const total = sim.reduce((a, r) => a + r.target, 0);
  assert.ok(total >= 100000 && total < 100000 + 400, 'total ' + total);
  // Every checkpoint is met along the way
  p.checkpoints.forEach(cp => {
    const by = sim.filter(r => r.day <= cp.day).reduce((a, r) => a + r.target, 0);
    assert.ok(by >= cp.cum - 1e-6, cp.key);
  });
});

test('before start and after deadline', () => {
  assert.equal(E.summary(goal(), '2026-12-20').status, 'before');
  assert.equal(E.summary(goal(), '2026-12-20').daysUntilStart, 12);
  assert.equal(E.summary(goal(), '2028-01-02').status, 'after');
});

// ---------- pace line and custom checkpoints ----------
test('a custom total bends the pace line on both sides of it', () => {
  // 30,000 by Mar 31 (day 90 of 365), then the other 70,000 over the remaining 275 days.
  const g = goal({ cadences: [{ type: 'monthly' }], custom: [{ date: '2027-03-31', target: 30000, label: 'Fast start' }] });
  const p = E.buildPlan(g);
  const at = k => Math.round(p.checkpoints.find(c => c.key === k).cum);
  assert.equal(at('2027-01-31'), Math.round(30000 * 31 / 90));
  assert.equal(at('2027-03-31'), 30000);
  assert.equal(at('2027-04-30'), Math.round(30000 + 70000 * 30 / 275));
  assert.equal(at('2027-12-31'), 100000);
  assert.equal(E.summary(g, '2027-01-01').todayTarget, 335); // 333.3 a day in Q1, rounded up to 335
  assert.equal(E.summary(Object.assign({}, g, { logs: { '2027-03-31': 30000 } }), '2027-04-01').todayTarget, Math.ceil(70000 / 275)); // 255 after
});

test('custom totals are kept in order and inside the goal', () => {
  const p = E.buildPlan(goal({ custom: [{ date: '2027-02-01', target: 50000 }, { date: '2027-03-01', target: 20000 }, { date: '2027-06-01', target: 999999 }] }));
  assert.deepEqual(p.checkpoints.map(c => Math.round(c.cum)), [50000, 50000, 100000, 100000]);
});

test('planning days off does not change ahead or behind', () => {
  const logs = { '2027-01-04': 357, '2027-01-05': 357 };
  const plain = E.summary(fourWeeks({ logs }), '2027-01-06');
  const withRest = E.summary(fourWeeks({ logs, restDays: { '2027-01-09': true, '2027-01-10': true } }), '2027-01-06');
  assert.ok(Math.abs(plain.aheadBy) < 1);
  assert.ok(Math.abs(withRest.aheadBy) < 1);
  assert.equal(withRest.todayTarget, 600); // rest of the week over Wed-Fri: 595.3, rounded up to 600
});

test('catch-up-tomorrow mode still spreads planned days off ahead of time', () => {
  const g = fourWeeks({ catchUp: 'next', restDays: { '2027-01-09': true, '2027-01-10': true } });
  assert.equal(E.summary(g, '2027-01-04').todayTarget, 500);
  // Skipping the weekend without planning it puts all of it on Monday: 2 missed days + Monday's own share.
  const skipped = fourWeeks({ catchUp: 'next', logs: { '2027-01-04': 358, '2027-01-05': 358, '2027-01-06': 357, '2027-01-07': 357, '2027-01-08': 356 } });
  assert.equal(E.summary(skipped, '2027-01-11').todayTarget, 1080); // 714 + 357.1 = 1071.1, rounded up to 1080
});

// ---------- stats ----------
test('streak counts hit days, skips days off, and does not punish an unfinished today', () => {
  const g = fourWeeks({ logs: { '2027-01-04': 100, '2027-01-05': 500, '2027-01-07': 600 }, restDays: { '2027-01-06': true } });
  const s = E.summary(g, '2027-01-08');
  assert.equal(s.stats.streak, 2);        // the 5th and 7th; the 6th was a day off; the 4th fell short
  assert.equal(s.stats.bestDay, 600);
  assert.equal(s.stats.daysHit, 2);
  assert.equal(s.stats.daysCounted, 3);
});

// ---------- edge cases ----------
test('odd inputs never throw', () => {
  assert.equal(E.summary(goal({ start: '', end: '' }), '2027-01-01').status !== undefined, true);
  assert.equal(E.summary(goal({ end: '2026-01-01' }), '2027-01-01').totalDays, 1);
  assert.equal(E.summary(goal({ offDays: [0, 1, 2, 3, 4, 5, 6] }), '2027-01-01').todayTarget, 275);
  assert.equal(E.summary(goal({ target: 0 }), '2027-01-01').todayTarget, 0);
  assert.equal(E.summary(goal({ cadences: [{ type: 'days', n: 0 }] }), '2027-01-01').todayTarget, 274); // a checkpoint every day: each day is exact
});

test('small goals use one decimal place', () => {
  const s = E.summary(goal({ target: 24 }), '2027-01-01'); // 24 books in a year
  assert.equal(s.todayTarget, 0.1);
});

test('once the goal is reached nothing more is required', () => {
  const s = E.summary(fourWeeks({ logs: { '2027-01-04': 10000 } }), '2027-01-05');
  assert.equal(s.todayTarget, 0);
  assert.ok(s.periods.every(p => p.met));
});

test('ten-year goal with weekly checkpoints stays fast and exact', () => {
  const g = goal({ target: 1000000, end: '2036-12-31', cadences: [{ type: 'weekly' }, { type: 'monthly' }, { type: 'yearly' }] });
  const t0 = Date.now();
  const s = E.summary(g, '2031-06-15');
  assert.ok(Date.now() - t0 < 1500, 'took ' + (Date.now() - t0) + 'ms');
  assert.equal(s.totalDays, 3653);
});

test('any mix of settings: following the plan meets every checkpoint and lands on the goal', () => {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const types = ['weekly', 'biweekly', 'monthly', 'quarterly', 'half', 'yearly'];
  for (let run = 0; run < 150; run++) {
    const start = E.keyToDay('2027-01-01') + Math.floor(rnd() * 300), len = 1 + Math.floor(rnd() * 500);
    const g = goal({
      target: Math.ceil(rnd() * 200000), start: E.dayToKey(start), end: E.dayToKey(start + len),
      cadences: types.filter(() => rnd() < 0.3).map(type => ({ type })).concat(rnd() < 0.3 ? [{ type: 'days', n: 1 + Math.floor(rnd() * 20) }] : []),
      weekStart: rnd() < 0.5 ? 0 : 1, offDays: [0, 6, 3].filter(() => rnd() < 0.25), catchUp: rnd() < 0.5 ? 'next' : 'spread',
      custom: rnd() < 0.4 ? [{ date: E.dayToKey(start + Math.floor(rnd() * len)), target: rnd() < 0.7 ? Math.floor(rnd() * 150000) : null }] : [],
      restDays: {}, logs: {}
    });
    for (let i = 0; i < len / 10; i++) g.restDays[E.dayToKey(start + Math.floor(rnd() * len))] = true;
    const p = E.buildPlan(g);
    if (!E.activeBetween(p, p.start, p.end)) continue;
    const sim = E.simulate(p, p.start, 0);
    const total = sim[sim.length - 1].cumAfter;
    const slack = sim.length * (p.decimals ? 0.1 : 1);
    const lastActive = sim.filter(r => r.active).pop().day;
    if (lastActive === p.end) assert.ok(total >= p.total - 1e-6 && total <= p.total + slack, `run ${run}: ${total} vs ${p.total}`);
    p.checkpoints.forEach(cp => {
      if (!E.activeBetween(p, p.start, cp.day)) return;
      const lastBefore = sim.filter(r => r.active && r.day <= cp.day).pop();
      // A checkpoint whose own stretch is all days off can't be met on time; it rolls forward.
      const prev = p.checkpoints[p.checkpoints.indexOf(cp) - 1];
      if (!E.activeBetween(p, prev ? prev.day + 1 : p.start, cp.day)) return;
      assert.ok(lastBefore.cumAfter >= cp.cum - 1e-6, `run ${run}: checkpoint ${cp.key} ${lastBefore.cumAfter} < ${cp.cum}`);
    });
  }
});

// ---------- goal types ----------
test('a training goal ramps week by week, eases off, and its weeks add up to the total', () => {
  const g = { kind: 'event', start: '2027-01-04', end: '2027-04-25', weekStart: 1, train: { from: 20, peak: 40 }, offDays: [], logs: {}, restDays: {} };
  const weeks = E.applyTraining(g);
  assert.strictEqual(weeks.length, 16);
  assert.strictEqual(weeks[0].amount, 20);
  assert.strictEqual(weeks[13].amount, 40, 'the biggest week is the last one before easing off');
  assert.strictEqual(weeks[13].phase, 'peak');
  assert.deepStrictEqual(weeks.slice(14).map((w) => w.amount), [30, 20], 'two easier weeks at 75% and 50%');
  assert.strictEqual(weeks[3].phase, 'easy');
  assert.ok(weeks[3].amount < weeks[2].amount, 'every fourth week is lighter');
  assert.strictEqual(g.target, weeks.reduce((n, w) => n + w.amount, 0));
  assert.strictEqual(g.custom.length, 16);
  // The plan follows the ramp: the first week asks for 20, the 14th for 40.
  const first = E.summary(g, '2027-01-04'), plan = E.buildPlan(g);
  assert.strictEqual(first.periods[0].planned, 20);
  assert.strictEqual(E.paceThrough(plan, E.keyToDay('2027-04-11')) - E.paceThrough(plan, E.keyToDay('2027-04-04')), 40);
  assert.deepStrictEqual(first.periods.map((p) => p.kind), ['weekly', 'final'], 'the weekly checkpoints do not show up twice');
  assert.deepStrictEqual(first.train, { n: 1, of: 16, phase: 'build', amount: 20 });
});

test('a short training plan and a week cut short still work', () => {
  const g = { kind: 'event', start: '2027-01-06', end: '2027-01-24', weekStart: 1, train: { from: 10, peak: 10, taper: 0, cutback: false }, offDays: [], logs: {}, restDays: {} };
  const weeks = E.applyTraining(g);
  assert.deepStrictEqual(weeks.map((w) => w.days), [5, 7, 7]);
  assert.strictEqual(weeks[0].amount, 7.1, 'five days of a ten-a-week week');
  assert.ok(g.target > 0);
});

test('a count goal has no daily target and says when the next one is due', () => {
  const g = { kind: 'count', target: 12, start: '2027-01-01', end: '2027-12-31', cadences: [{ type: 'quarterly' }], custom: [], offDays: [], logs: { '2027-01-20': 1, '2027-02-11': 1 }, restDays: {} };
  const s = E.summary(g, '2027-03-01');
  assert.strictEqual(s.todayTarget, 0);
  assert.strictEqual(s.todayLeft, 0);
  assert.strictEqual(s.done, 2);
  assert.strictEqual(s.nextDue, '2027-04-02', 'the third of twelve is due a quarter of the way through the year');
  assert.strictEqual(s.overdue, false);
  assert.strictEqual(s.periods[0].planned, 3, 'a quarter of 12, as a whole number');
  assert.strictEqual(E.summary(g, '2027-05-01').overdue, true);
  assert.strictEqual(Object.values(s.targets).every((t) => t === 0), true);
});

test('a sub-deadline card adds up: done plus to go equals its total, counted from right now', () => {
  const goal = { id: 'g', name: 'Push-Up Prep', unit: '', target: 517, start: '2026-12-15', end: '2026-12-31', cadences: [{ type: 'weekly' }],
    weekStart: 1, custom: [], offDays: [0, 6], catchUp: 'spread', restDays: {}, logs: {} };
  let week = E.summary(goal, '2026-12-15').periods[0];
  assert.deepStrictEqual([week.planned, week.need, week.leftNow, week.todayCounts, week.paceNow], [159, 159, 4, true, 40]);
  goal.logs['2026-12-15'] = 40; // today's number done: today no longer counts as a day left
  week = E.summary(goal, '2026-12-15').periods[0];
  assert.deepStrictEqual([week.doneIn, week.need, week.leftNow, week.todayCounts, week.paceNow], [40, 119, 3, false, 40]);
  assert.strictEqual(week.doneIn + week.need, week.planned);
  goal.logs['2026-12-15'] = 25; // part-way through today: the daily number still matches the ring
  week = E.summary(goal, '2026-12-15').periods[0];
  assert.deepStrictEqual([week.need, week.leftNow, week.todayCounts, week.paceNow], [134, 4, true, 40]);
  // Behind from last week: the extra is named as carried over, and every week's share sums to the goal.
  goal.logs = { '2026-12-15': 40, '2026-12-16': 40, '2026-12-17': 10 };
  week = E.summary(goal, '2026-12-21').periods[0];
  assert.strictEqual(week.carried, 69);
  assert.strictEqual(week.need, week.planned - week.doneIn + week.carried);
  const shares = ['2026-12-15', '2026-12-21', '2026-12-28'].map(d => E.summary(goal, d).periods[0].planned);
  assert.strictEqual(shares.reduce((a, b) => a + b, 0), 517);
});

test('daily numbers are friendly, and the plan still lands every checkpoint exactly', () => {
  const steps = (x) => x < 10 ? 1 : x < 1000 ? 5 : x < 5000 ? 10 : 50;
  const cases = [
    { target: 1000, start: '2026-12-15', end: '2026-12-31', logs: { '2026-12-15': 60, '2026-12-16': 80, '2026-12-17': 77 } },
    { target: 100000, start: '2027-01-01', end: '2027-12-31', cadences: [{ type: 'weekly' }, { type: 'monthly' }] },
    { target: 8400, start: '2027-01-04', end: '2027-01-31', cadences: [{ type: 'weekly' }], catchUp: 'next', logs: { '2027-01-06': 25 } },
    { target: 517, start: '2026-12-15', end: '2026-12-31', offDays: [0] },
  ];
  cases.forEach((c, n) => {
    const g = goal(c), today = c.logs ? '2026-12-18' : c.start;
    const s = E.summary(g, today), plan = s.plan, keys = Object.keys(s.targets).map(Number).sort((a, b) => a - b);
    let cum = 0, odd = 0, days = 0;
    keys.forEach((d) => {
      const t = s.targets[d];
      if (d < s.today) { cum = E.doneThrough(plan, d); return; }
      cum += t;
      if (t > 0) { days++; const cp = plan.checkpoints.find((x) => x.day >= d); const left = E.activeBetween(plan, d, cp.day); if (left > 1 && t % steps(t) !== 0) odd++; }
      const cp = plan.checkpoints.find((x) => x.day === d);
      if (cp && d >= s.today) assert.ok(cum >= cp.cum - 1e-6, 'case ' + n + ': checkpoint on day ' + d + ' is met (' + cum + ' of ' + cp.cum + ')');
    });
    assert.strictEqual(odd, 0, 'case ' + n + ': every day before a checkpoint\'s last day is a friendly number');
    assert.ok(Math.abs(cum - plan.total) < 1e-6, 'case ' + n + ': the plan adds up to the goal exactly (' + cum + ')');
    assert.ok(days > 0);
  });
});

test('doing today\'s number never leaves you looking behind because of it', () => {
  // 1,000 over Dec 15-31 with a weekly checkpoint. Missed a day early on, so there is a shortfall being spread out.
  const g = goal({ target: 1000, start: '2026-12-15', end: '2026-12-31', cadences: [{ type: 'weekly' }], logs: { '2026-12-15': 60, '2026-12-16': 0, '2026-12-17': 50 } });
  const morning = E.summary(g, '2026-12-18');
  assert.ok(morning.aheadBy < 0 && !morning.onPlanToday, 'behind in the morning');
  g.logs['2026-12-18'] = Math.round(morning.todayTarget / 2);
  const half = E.summary(g, '2026-12-18');
  assert.ok(half.aheadBy >= morning.aheadBy - 1e-9, 'logging part of today never makes it worse');
  g.logs['2026-12-18'] = morning.todayTarget;
  const done = E.summary(g, '2026-12-18');
  assert.ok(done.onPlanToday, 'today\'s number is done');
  assert.ok(done.aheadBy >= half.aheadBy, 'and the badge improved again');
  // Ahead people see how far ahead they are, counting today.
  g.logs['2026-12-18'] = 400;
  const big = E.summary(g, '2026-12-18');
  assert.ok(big.aheadBy > 0 && Math.abs(big.aheadBy - (big.done - E.paceThrough(big.plan, big.today))) < 1e-9, 'a big day counts right away');
  // Next morning nothing is logged yet: the badge goes back to the morning view.
  const next = E.summary(g, '2026-12-19');
  assert.ok(Math.abs(next.aheadBy - (next.done - E.paceThrough(next.plan, next.today - 1))) < 1e-9);
});

test('every number on a screen agrees with the others, across many random goals', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 300; n++) {
    const len = 5 + Math.floor(rnd() * 120), start = E.keyToDay('2027-01-01');
    const cad = [[], [{ type: 'weekly' }], [{ type: 'monthly' }], [{ type: 'weekly' }, { type: 'monthly' }], [{ type: 'days', n: 10 }]][Math.floor(rnd() * 5)];
    const g = goal({ target: Math.round(50 + rnd() * 20000), start: E.dayToKey(start), end: E.dayToKey(start + len - 1), cadences: cad,
      offDays: rnd() < 0.3 ? [0] : [], catchUp: rnd() < 0.3 ? 'next' : 'spread', weekStart: rnd() < 0.5 ? 1 : 0, logs: {} });
    const todayN = start + Math.floor(rnd() * len);
    for (let d = start; d <= todayN; d++) if (rnd() < 0.8) g.logs[E.dayToKey(d)] = Math.round(rnd() * 2 * g.target / len);
    const s = E.summary(g, E.dayToKey(todayN));
    const tag = 'goal ' + n;
    // The big numbers
    assert.strictEqual(s.done, Object.values(g.logs).reduce((a, b) => a + b, 0), tag + ': done is the sum of the logs');
    assert.strictEqual(s.remaining, Math.max(0, s.target - s.done), tag + ': to go = goal - done');
    assert.ok(Math.abs(s.percent - Math.min(100, s.done / s.target * 100)) < 1e-9, tag + ': percent');
    assert.strictEqual(s.todayLeft, Math.max(0, s.todayTarget - s.doneToday), tag + ': ring = target - done today');
    // Following the plan from tonight finishes the goal exactly on the deadline, and lands every checkpoint.
    if (s.done < s.target) {
      let cum = Math.max(s.done, E.doneThrough(s.plan, s.today - 1) + s.todayTarget);
      for (let d = s.today + 1; d <= s.plan.end; d++) {
        cum += s.targets[d] || 0;
        const cp = s.plan.checkpoints.find((x) => x.day === d);
        if (cp) assert.ok(cum >= cp.cum - 1e-6, tag + ': checkpoint ' + E.dayToKey(d) + ' met (' + cum + ' / ' + cp.cum + ')');
      }
      assert.ok(Math.abs(cum - Math.max(s.target, cum)) < 1e-6 && cum >= s.target - 1e-6, tag + ': plan reaches the goal (' + cum + ')');
    }
    // Every target is a whole number (or one decimal place on small goals) and never negative.
    Object.values(s.targets).forEach((t) => assert.ok(t >= 0 && Number.isInteger(s.plan.decimals ? Math.round(t * 10) : t) && Math.abs(t * 10 - Math.round(t * 10)) < 1e-9, tag + ': tidy targets ' + t));
    // Period cards: to go + done in the period = the period's number; days and per-day agree with to go.
    s.periods.forEach((p) => {
      assert.ok(p.need >= 0 && p.leftNow >= 0, tag + ': no negatives on ' + p.name);
      // Part-way through today, the card's "a day" is for the days after today (today's own rest is the ring).
      const partway = p.todayCounts && s.doneToday > 0 && p.leftNow > 1;
      const covered = partway ? s.todayLeft + p.paceNow * (p.leftNow - 1) : p.paceNow * p.leftNow;
      if (p.need > 0 && p.leftNow > 0) assert.ok(covered >= p.need - 1e-6, tag + ': ' + p.name + ': ' + p.paceNow + ' a day x ' + p.leftNow + ' days covers ' + p.need);
    });
    // Stats
    assert.ok(s.stats.daysHit <= s.stats.daysCounted && s.stats.streak <= s.stats.daysHit, tag + ': streak <= days hit <= days counted');
  }
});

test('a past day done to the exact number still counts as hit after friendly rounding', () => {
  // 1,000 over 17 days: 58.8 a day. Day 1 shows a friendly 60 today; tomorrow day 1 is judged on 59.
  const g = goal({ target: 1000, start: '2026-12-15', end: '2026-12-31', logs: { '2026-12-15': 59 } });
  assert.equal(E.summary(g, '2026-12-15').todayTarget, 60);
  const s = E.summary(g, '2026-12-16');
  assert.equal(s.targets[E.keyToDay('2026-12-15')], 59);
  assert.equal(s.stats.daysHit, 1);
});

test('the projection counts what is already logged today', () => {
  const g = goal({ target: 1000, start: '2026-12-15', end: '2026-12-31', logs: { '2026-12-15': 50, '2026-12-16': 50, '2026-12-17': 50 } });
  const before = E.summary(g, '2026-12-18');
  assert.equal(Math.round(before.projected), 150 + 50 * 14);
  g.logs['2026-12-18'] = 200;
  assert.equal(Math.round(E.summary(g, '2026-12-18').projected), 150 + 200 + 50 * 13);
});

test('days off at the very end do not leave part of the goal unasked', () => {
  // The last two days are off (a day off, then a standing Sunday off), after the last 2-day checkpoint.
  const g = goal({ target: 4189, start: '2027-01-05', end: '2027-03-07', cadences: [{ type: 'days', n: 2 }],
    restDays: { '2027-01-16': true, '2027-01-21': true, '2027-01-28': true, '2027-02-19': true, '2027-03-01': true, '2027-03-06': true },
    offDays: [0], catchUp: 'next', weekStart: 0 });
  const first = E.summary(g, g.start);
  let plan = 0; for (let d = first.plan.start; d <= first.plan.end; d++) plan += first.targets[d] || 0;
  assert.ok(plan >= 4189, 'the plan adds up to the goal, got ' + plan);
  // Someone who does exactly the number shown every day reaches the goal.
  let done = 0;
  for (let d = E.keyToDay(g.start); d <= E.keyToDay(g.end); d++) {
    const key = E.dayToKey(d), t = E.summary(g, key).todayTarget;
    if (t > 0) { g.logs[key] = t; done += t; }
  }
  assert.ok(done >= 4189, 'exact follower reaches the goal, got ' + done);
});

test('finishing early does not break the streak or count as missed days', () => {
  const g = goal({ target: 300, start: '2027-03-01', end: '2027-03-31', cadences: [], logs: { '2027-03-01': 100, '2027-03-02': 100, '2027-03-03': 100 } });
  const s = E.summary(g, '2027-03-10');
  assert.deepEqual([s.stats.streak, s.stats.daysHit, s.stats.daysCounted], [3, 3, 3]);
});

test('ten lots of 0.1 make 1', () => {
  const logs = {}; for (let i = 1; i <= 10; i++) logs['2027-03-' + String(i).padStart(2, '0')] = 0.1;
  const s = E.summary(goal({ target: 1, unit: 'miles', start: '2027-03-01', end: '2027-03-31', cadences: [], logs }), '2027-03-10');
  assert.equal(s.done, 1); assert.equal(s.remaining, 0); assert.equal(s.percent, 100);
});

test('small goals: whole numbers for things you count, one decimal for things you measure', () => {
  const small = (over) => E.summary(goal(Object.assign({ target: 500, start: '2027-01-01', end: '2027-03-07', cadences: [] }, over)), '2027-01-01');
  assert.equal(small({ unit: 'Push-Ups' }).todayTarget, 8);
  assert.equal(small({ unit: 'miles' }).todayTarget, 7.6);
  assert.equal(small({ unit: 'Miles Run' }).todayTarget, 7.6);
  assert.equal(small({ unit: 'smiles' }).todayTarget, 8);
  assert.equal(small({ unit: 'laps', logs: { '2026-12-31': 1, '2027-01-01': 2.5 } }).plan.decimals, 1, 'someone logging halves gets decimals');
  assert.equal(small({ unit: 'books', target: 12 }).todayTarget, 0.2);
});

test('a goal finished early has no empty weeks or months after the finish', () => {
  const R = require('../js/report.js');
  const logs = {}; for (let i = 1; i <= 10; i++) logs['2027-02-' + String(i).padStart(2, '0')] = 30;
  const r = R.build(E, goal({ target: 300, unit: 'pages', start: '2027-02-01', end: '2027-04-30', logs }), '2027-03-20');
  assert.equal(r.finishedKey, '2027-02-10');
  assert.deepEqual([r.months.length, r.weeks.length, r.weeksHit, r.counts.missed, r.daysTaken], [1, 2, 2, 0, 10]);
});
