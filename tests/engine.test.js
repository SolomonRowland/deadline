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
  assert.equal(s.todayTarget, 274); // 100000 / 365 = 273.97, rounded up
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
  assert.deepEqual(p.cps.map(c => [c.key, Math.round(c.cum)]), [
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
  assert.equal(s.todayTarget, Math.ceil((2500 - 25) / 6)); // 413
});

test('catch-up-tomorrow mode puts the whole shortfall on the next day', () => {
  // 300/day plan: 2100 a week, 7 days, 4 weeks = 8400
  const g = goal({ target: 8400, start: '2027-01-04', end: '2027-01-31', cadences: [{ type: 'weekly' }], catchUp: 'next' });
  g.logs['2027-01-04'] = 300; g.logs['2027-01-05'] = 300; g.logs['2027-01-06'] = 25;
  assert.equal(E.summary(g, '2027-01-07').todayTarget, 575); // 300 + 275 carried
  g.logs['2027-01-07'] = 300;
  assert.equal(E.summary(g, '2027-01-08').todayTarget, 575); // still 275 behind
  g.logs['2027-01-08'] = 600;
  assert.equal(E.summary(g, '2027-01-09').todayTarget, 275); // 25 ahead now
});

test('a big day lowers the following targets', () => {
  const s = E.summary(fourWeeks({ logs: { '2027-01-04': 1000 } }), '2027-01-05');
  assert.equal(s.todayTarget, Math.ceil(1500 / 6)); // 250
  assert.ok(s.aheadBy > 600);
});

test('being ahead of the week still respects later checkpoints', () => {
  // Finish the whole first week on Monday: Tuesday still needs pace for week 2.
  const s = E.summary(fourWeeks({ logs: { '2027-01-04': 2500 } }), '2027-01-05');
  assert.equal(s.todayTarget, Math.ceil(2500 / 13)); // 5000 cum by the 17th over 13 days
});

test('standing days off shrink the schedule, not the goal', () => {
  const g = fourWeeks({ offDays: [0] }); // never Sundays
  const s = E.summary(g, '2027-01-04');
  assert.equal(s.todayTarget, Math.ceil(2500 / 6));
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
  const sim = E.simulate(p, p.s, 0);
  const total = sim.reduce((a, r) => a + r.target, 0);
  assert.ok(total >= 100000 && total < 100000 + 400, 'total ' + total);
  // Every checkpoint is met along the way
  p.cps.forEach(cp => {
    const by = sim.filter(r => r.day <= cp.day).reduce((a, r) => a + r.target, 0);
    assert.ok(by >= cp.cum - 1e-6, cp.key);
  });
});

test('before start and after deadline', () => {
  assert.equal(E.summary(goal(), '2026-12-20').status, 'before');
  assert.equal(E.summary(goal(), '2026-12-20').daysUntilStart, 12);
  assert.equal(E.summary(goal(), '2028-01-02').status, 'after');
});
