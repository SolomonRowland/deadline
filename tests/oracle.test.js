// The app's numbers against a second, separate calculation written the slow and obvious way: loops over every day,
// no running totals, no shared code with js/engine.js beyond turning a date into a number.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');

const DAY = 86400000;
const toDate = (k) => new Date(k + 'T00:00:00Z');
const key = (d) => d.toISOString().slice(0, 10);
const add = (k, n) => key(new Date(toDate(k).getTime() + n * DAY));
const span = (a, b) => { const out = []; for (let k = a; k <= b; k = add(k, 1)) out.push(k); return out; };
const up = (x, step) => Math.ceil(x / step - 1e-7) * step;

function slow(g, today) {
  const days = span(g.start, g.end), dow = (k) => toDate(k).getUTCDay();
  const planned = (k) => !g.offDays.includes(dow(k)), works = (k) => planned(k) && !g.restDays[k];
  const count = (list, f) => list.filter(f).length;
  // Checkpoints: the last day of each week, month and quarter, dates with a total, and the deadline.
  const marks = {};
  const isLastOf = { weekly: (k) => dow(add(k, 1)) === g.weekStart, monthly: (k) => add(k, 1).slice(8) === '01', quarterly: (k) => ['01-01', '04-01', '07-01', '10-01'].includes(add(k, 1).slice(5)) };
  for (const c of g.cadences) for (const k of days) if (k !== g.end && isLastOf[c.type](k)) marks[k] = true;
  const fixed = g.custom.map((c) => [c.date, c.target]); for (const [k] of fixed) marks[k] = true;
  marks[g.end] = true;
  // The steady line: straight between typed totals, one equal share per planned weekday.
  const points = [[add(g.start, -1), 0]].concat(fixed, [[g.end, g.target]]);
  const line = (k) => {
    if (k < g.start) return 0;
    const n = points.findIndex(([d]) => d >= k), [d0, t0] = points[n - 1], [d1, t1] = points[n];
    const all = count(span(add(d0, 1), d1), planned);
    return all ? t0 + (t1 - t0) * count(span(add(d0, 1), k), planned) / all : t1;
  };
  const due = (k) => (!days.some((d) => d > k && works(d)) ? g.target : line(k));
  const doneBy = (k) => days.filter((d) => d <= k).reduce((n, d) => n + (g.logs[d] || 0), 0);
  function need(k, before) {            // what day k asks for, and how many working days share it
    if (!works(k)) return [0, 0];
    const behind = g.catchUp === 'next' ? Math.max(0, line(add(k, -1)) - before) : 0;
    for (const m of Object.keys(marks).sort()) {
      if (m < k) continue;
      const left = count(span(k, m), works), owed = due(m) - (before + behind);
      if (owed > 1e-7 && left) return [behind + owed / left, left];
    }
    return [behind, 0];
  }
  const share = g.target / count(days, planned);
  function shown(k, before) {
    const [x, left] = need(k, before);
    if (x < 1e-7) return 0;
    const step = left <= 1 ? 1 : x < 10 || (share < 20 && x < 20) ? 1 : x < 1000 ? 5 : x < 5000 ? 10 : 50;
    return up(x, step);
  }
  const before = doneBy(add(today, -1)), target = shown(today, before);
  let streak = 0, hit = 0, counted = 0, going = true;
  for (const k of span(g.start, today).reverse()) {
    const did = g.logs[k] || 0, asked = k === today ? target : up(need(k, doneBy(add(k, -1)))[0], 1);
    if (!works(k) || (k === today && !(did && did >= asked)) || (!did && !asked)) continue;
    counted++;
    if (did && did >= asked) { hit++; if (going) streak++; } else going = false;
  }
  const next = {}; let run = Math.max(doneBy(today), before + target);
  for (const k of span(add(today, 1), g.end)) { next[k] = shown(k, run); run += next[k]; }
  return { target, done: doneBy(today), streak, hit, counted, next, line, due, works, marks };
}

test('every number matches a separate, slow calculation on 250 random goals', () => {
  let seed = 20261227; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)];
  for (let n = 0; n < 250; n++) {
    const start = add('2027-01-01', Math.floor(rnd() * 60)), len = 5 + Math.floor(rnd() * 90), end = add(start, len - 1);
    const target = Math.round(len * pick([3, 8, 15, 40, 300, 1500]) * (0.8 + rnd()));
    const g = { target, unit: 'push-ups', start, end, cadences: pick([[], [{ type: 'weekly' }], [{ type: 'monthly' }], [{ type: 'weekly' }, { type: 'monthly' }, { type: 'quarterly' }]]),
      custom: rnd() < 0.3 && len > 20 ? [{ date: add(start, 10), target: Math.round(target * rnd() * 0.6) }] : [], weekStart: pick([0, 1]),
      offDays: pick([[], [], [0], [0, 6]]), restDays: {}, catchUp: pick(['spread', 'next']), logs: {} };
    for (const k of span(start, end)) if (rnd() < 0.08) g.restDays[k] = true;
    if (!span(start, end).some((k) => !g.restDays[k] && !g.offDays.includes(toDate(k).getUTCDay()))) continue;
    const today = add(start, Math.floor(rnd() * len)), style = rnd() * 1.6;
    for (const k of span(start, today)) if (rnd() < 0.8) g.logs[k] = Math.round(target / len * (rnd() * 0.6 + style)) || 0;
    for (const k in g.logs) if (!g.logs[k]) delete g.logs[k];
    if (rnd() < 0.3) delete g.logs[today];
    const a = E.summary(g, today), b = slow(g, today), tag = 'goal ' + n + ' on ' + today + ' ' + JSON.stringify(g);
    assert.equal(a.plan.decimals, target / span(start, end).filter((k) => !g.offDays.includes(toDate(k).getUTCDay())).length < 1 ? 1 : 0, tag);
    if (a.plan.decimals) continue;
    assert.equal(a.done, b.done, tag); assert.equal(a.todayTarget, b.target, 'today, ' + tag);
    assert.equal(a.todayLeft, Math.max(0, b.target - (g.logs[today] || 0)), tag); assert.equal(a.remaining, Math.max(0, target - b.done), tag);
    assert.deepEqual([a.stats.streak, a.stats.daysHit, a.stats.daysCounted], [b.streak, b.hit, b.counted], 'streak and days hit, ' + tag);
    for (const k in b.next) assert.equal(a.targets[E.keyToDay(k)], b.next[k], k + ', ' + tag);
    const morning = b.done - (g.logs[today] || 0) - b.line(add(today, -1));
    assert.ok(Math.abs(a.aheadBy - Math.max(morning, b.done - b.line(today))) < 1e-6, 'ahead or behind, ' + tag);
    a.plan.checkpoints.forEach((c) => assert.ok(b.marks[c.key] && Math.abs(c.cum - b.due(c.key)) < 1e-6, 'checkpoint ' + c.key + ', ' + tag));
    assert.equal(a.plan.checkpoints.length, Object.keys(b.marks).length, tag);
    a.periods.forEach((p) => {
      assert.equal(p.activeLeft, span(today, p.endKey).filter(b.works).length, p.name + ' days left, ' + tag);
      assert.equal(p.need, Math.max(0, Math.round(b.due(p.endKey)) - b.done), p.name + ' to go, ' + tag);
      assert.equal(p.met, p.need === 0, p.name + ', ' + tag);
    });
  }
});
