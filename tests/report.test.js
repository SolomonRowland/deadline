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
  // 10 days with one planned day off: 33.3 a day, shown as a friendly 35. Day 3 missed, day 4 partial, day 6 off, reached on day 9, day 10 free.
  const logs = { '2027-01-04': 35, '2027-01-05': 35, '2027-01-07': 10, '2027-01-08': 60, '2027-01-10': 60, '2027-01-11': 60, '2027-01-12': 40 };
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

test('a training goal reports weeks, and is only complete when the person says the day happened', () => {
  const g = { id: 'e', kind: 'event', name: 'City Marathon', unit: 'miles', start: '2027-01-04', end: '2027-01-31', weekStart: 1, train: { from: 10, peak: 20, taper: 1, cutback: false }, offDays: [], restDays: {},
    logs: { '2027-01-05': 5, '2027-01-07': 5, '2027-01-13': 15, '2027-01-20': 8 }, more: { '2027-01-05': { a: 50 }, '2027-01-13': { a: 140 } }, extras: [{ id: 'a', name: 'minutes', agg: 'total' }] };
  E.applyTraining(g);
  assert.strictEqual(R.isFinished(E, g, '2027-01-30'), false, 'not before the day');
  assert.strictEqual(R.isFinished(E, g, '2027-01-31'), true, 'on the day');
  let r = R.build(E, g, '2027-02-02');
  assert.strictEqual(r.kind, 'event');
  assert.strictEqual(r.reached, false);
  assert.strictEqual(r.weeks.length, 4);
  assert.strictEqual(r.weeksHit, 2, 'weeks one and two met their amount');
  assert.strictEqual(r.bestWeek.done, 15);
  assert.deepStrictEqual(r.extras.map((x) => [x.name, x.value, x.days]), [['minutes', 190, 2]]);
  g.completed = true; g.result = '3:58:12';
  r = R.build(E, g, '2027-02-02');
  assert.strictEqual(r.reached, true);
  assert.strictEqual(r.headline, 'Result: 3:58:12');
  assert.strictEqual(r.ring, 100);
  assert.strictEqual(R.tiles(r, { num: String, date: String, short: String })[0][0], 'Weeks Hit');
});

test('a count goal lists each one and has no missed days', () => {
  const g = { id: 'c', kind: 'count', name: '3 summits', unit: 'summits', target: 3, start: '2027-06-01', end: '2027-08-31', cadences: [], custom: [], offDays: [], restDays: {},
    logs: { '2027-06-10': 1, '2027-07-10': 1, '2027-08-09': 1 }, more: { '2027-06-10': { note: 'Mt. Elbert' } } };
  const r = R.build(E, g, '2027-09-05');
  assert.strictEqual(r.reached, true);
  assert.strictEqual(r.counts.missed, 0);
  assert.strictEqual(r.counts.hit, 3);
  assert.deepStrictEqual(r.wins.map((w) => [w.key, w.note, w.cum]), [['2027-06-10', 'Mt. Elbert', 1], ['2027-07-10', '', 2], ['2027-08-09', '', 3]]);
  assert.strictEqual(r.gap, 30);
  assert.strictEqual(r.headline, 'Finished 22 days early');
  assert.strictEqual(r.ring, 100);
});

test('the most done in one go: best of the goal, best of each week, and its place on the certificate', () => {
  const logs = { '2027-01-04': 100, '2027-01-06': 90, '2027-01-12': 60 }, f = { num: String, date: (k) => k, short: (k) => k };
  const more = { '2027-01-04': { top: 30 }, '2027-01-06': { top: 45, a: 5 }, '2027-01-12': { top: 80 } };
  const g = goal({ logs, more, start: '2027-01-04', end: '2027-01-17', weekStart: 1 }), r = R.build(E, g, '2027-01-20');
  assert.deepStrictEqual(r.top, { amount: 60, key: '2027-01-12' }, 'never more than the day itself');
  assert.deepStrictEqual(r.weeks.map((w) => w.top), [45, 60]);
  assert.deepStrictEqual(R.tiles(r, f)[2], ['Single Set Record', '60', '2027-01-12']);
  const old = R.build(E, goal({ logs, start: '2027-01-04', end: '2027-01-17' }), '2027-01-20');
  assert.strictEqual(R.tiles(old, f)[2][0], 'Days Off', 'a goal with no single entries recorded looks as before');
});

test('the record is a single set for reps, and the most in one go for everything else', () => {
  for (const unit of ['Push-Ups', 'pullups', 'sit ups', 'Squats', 'burpees', 'reps']) assert.strictEqual(R.recordName({ unit }), 'Single Set Record', unit);
  for (const unit of ['Miles', 'Pages', 'Dollars', 'Minutes', 'steps', 'Hours Rowed']) assert.strictEqual(R.recordName({ unit }), 'Most in One Go', unit);
  assert.strictEqual(R.recordName({ unit: '', name: '1,000 Push-Ups' }), 'Single Set Record', 'with no unit the name decides');
});
