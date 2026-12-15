// The completion report: day results, streaks, and week and month totals.
const test = require('node:test');
const assert = require('node:assert');
const E = require('../js/engine.js');
const R = require('../js/report.js');

function goal(extra) {
  return Object.assign({ id: 'g', name: '300 push-ups', unit: 'push-ups', target: 300, start: '2027-01-04', end: '2027-01-13',
    cadences: [], weekStart: 1, custom: [], offDays: [], catchUp: 'spread', logs: {}, restDays: {} }, extra);
}

test('a goal has a report once it is reached or its deadline has passed, not before', () => {
  assert.strictEqual(R.isFinished(E, goal(), '2027-01-08'), false);
  assert.strictEqual(R.isFinished(E, goal(), '2027-01-14'), true, 'deadline passed');
  assert.strictEqual(R.isFinished(E, goal({ logs: { '2027-01-05': 300 } }), '2027-01-06'), true, 'reached early');
  assert.strictEqual(R.isFinished(E, goal({ start: '2027-02-01', end: '2027-02-10' }), '2027-01-06'), false, 'not started');
});

test('every day is hit, partial, missed, off or free, and the counts add up', () => {
  // 10 days with one planned day off, so 34 a day. Day 3 missed, day 4 partial, day 6 off, reached on day 9, day 10 free.
  const logs = { '2027-01-04': 34, '2027-01-05': 34, '2027-01-07': 10, '2027-01-08': 60, '2027-01-10': 60, '2027-01-11': 60, '2027-01-12': 42 };
  const r = R.build(E, goal({ logs, restDays: { '2027-01-09': true } }), '2027-01-20');
  assert.deepStrictEqual(r.days.map((d) => d.status), ['hit', 'hit', 'missed', 'partial', 'hit', 'off', 'hit', 'hit', 'hit', 'free']);
  assert.deepStrictEqual(r.counts, { hit: 6, partial: 1, missed: 1, off: 1, free: 1 });
  assert.strictEqual(r.days.length, 10);
  assert.strictEqual(r.done, 300);
  assert.strictEqual(r.reached, true);
  assert.strictEqual(r.finishedKey, '2027-01-12');
  assert.strictEqual(r.daysEarly, 1);
  assert.strictEqual(r.headline, 'Finished 1 day early');
  assert.strictEqual(r.longestStreak, 4, 'a day off does not break a streak');
  assert.deepStrictEqual(r.best, { amount: 60, key: '2027-01-08' });
  assert.strictEqual(Math.round(r.hitRate), 75);
  assert.strictEqual(r.days[9].cum, 300);
});

test('weeks and months split on the calendar and their totals add back up', () => {
  const g = goal({ target: 560, start: '2027-01-25', end: '2027-02-07' });
  for (let d = E.keyToDay(g.start); d < E.keyToDay(g.end); d++) g.logs[E.dayToKey(d)] = 40;   // every day but the last
  const r = R.build(E, g, '2027-03-01');
  assert.deepStrictEqual(r.weeks.map((w) => [w.startKey, w.endKey, w.done]), [['2027-01-25', '2027-01-31', 280], ['2027-02-01', '2027-02-07', 240]]);
  assert.deepStrictEqual(r.months.map((m) => [m.label, m.done, m.hit]), [['January 2027', 280, 7], ['February 2027', 240, 6]]);
  assert.strictEqual(r.weeks.reduce((n, w) => n + w.done, 0), r.done);
  assert.strictEqual(Math.round(r.months.reduce((n, m) => n + m.planned, 0)), 560);
  assert.strictEqual(r.reached, false);
  assert.strictEqual(r.short, 40);
  assert.strictEqual(r.headline, '92% of the goal');
  assert.strictEqual(r.days[13].status, 'missed');
});

test('weeks follow the goal\'s own first day of the week', () => {
  const r = R.build(E, goal({ weekStart: 0 }), '2027-01-20');   // starts Monday Jan 4; Sunday-start weeks
  assert.deepStrictEqual(r.weeks.map((w) => w.startKey), ['2027-01-04', '2027-01-10']);
});
