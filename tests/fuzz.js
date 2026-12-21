const E = require('../js/engine.js');
let seed = 20261221; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const issues = {}; const note = (k, d) => { (issues[k] = issues[k] || []).push(d); };
let goals = 0, daysPlayed = 0, maxOver = 0, maxOverPct = 0;
for (let n = 0; n < 1500; n++) {
  const len = 3 + Math.floor(rnd() * 150), start = E.keyToDay('2027-01-04') + Math.floor(rnd() * 7);
  const cad = [[], [{ type: 'weekly' }], [{ type: 'monthly' }], [{ type: 'weekly' }, { type: 'monthly' }], [{ type: 'days', n: 2 + Math.floor(rnd() * 12) }], [{ type: 'biweekly' }]][Math.floor(rnd() * 6)];
  const g = { target: Math.round(20 + rnd() * rnd() * 60000), start: E.dayToKey(start), end: E.dayToKey(start + len - 1), cadences: cad, custom: [], restDays: {},
    offDays: rnd() < 0.3 ? [0] : rnd() < 0.1 ? [0, 6] : [], catchUp: rnd() < 0.4 ? 'next' : 'spread', weekStart: rnd() < 0.5 ? 1 : 0, logs: {} };
  if (rnd() < 0.2 && len > 10) g.custom.push({ date: E.dayToKey(start + Math.floor(len / 2)), total: rnd() < 0.5 ? Math.round(g.target * (0.3 + rnd() * 0.4)) : '' });
  for (let d = start; d < start + len; d++) if (rnd() < 0.05) g.restDays[E.dayToKey(d)] = true;
  // behaviour: exact follower, slacker (misses days, does partials), overachiever, mixed
  const who = ['exact', 'slack', 'over', 'mixed'][n % 4];
  goals++;
  let prevDone = 0;
  for (let d = start; d < start + len; d++) {
    const key = E.dayToKey(d); let s;
    try { s = E.summary(g, key); } catch (e) { note('throws', n + ' ' + key + ' ' + e.message); break; }
    daysPlayed++;
    const t = s.todayTarget;
    if (!(t >= 0) || !isFinite(t)) note('bad target', n + ' ' + key + ' ' + t);
    if (Math.abs(s.done - prevDone) > 1e-6) note('done drifted', n + ' ' + key);
    if (s.remaining !== Math.max(0, s.target - s.done)) note('remaining', n + ' ' + key);
    if (s.isRest && t > 0) note('target on a day off', n + ' ' + key + ' ' + t);
    // what must still be done can always be done: sum of plan from today reaches goal
    let cum = E.doneThrough(s.plan, d - 1) + t; for (let x = d + 1; x <= s.plan.end; x++) cum += s.targets[x] || 0;
    const activeLeft = E.activeBetween(s.plan, d, s.plan.end);
    if (s.done < s.target && activeLeft > 0 && cum < s.target - 1e-6) { note('plan falls short', n + ' ' + key + ' ' + cum + '/' + s.target); if (!global.dumped) { global.dumped = 1; console.log(JSON.stringify(g), key, 'activeLeft', activeLeft, 'last days', [0,1,2,3,4,5,6,7].map(i => s.targets[s.plan.end - i]).join(','), 'cps', s.plan.checkpoints.slice(-3).map(c => E.dayToKey(c.day) + ':' + c.cum.toFixed(1)).join(' ')); } }
    if (cum - s.target > maxOver && s.done < s.target) { maxOver = cum - s.target; }
    // period cards
    s.periods.forEach(p => { if (p.need < 0 || p.paceNow < 0 || p.leftNow < 0 || !isFinite(p.paceNow)) note('period negative', n + ' ' + key + ' ' + p.name);
      if (p.met && p.need > 0.5) note('met but need', n + ' ' + key + ' ' + p.name + ' ' + p.need); });
    // log according to behaviour
    let amt = 0; const r = rnd();
    if (who === 'exact') amt = t;
    else if (who === 'slack') amt = r < 0.3 ? 0 : r < 0.6 ? Math.floor(t * rnd()) : t;
    else if (who === 'over') amt = r < 0.2 ? 0 : Math.ceil(t * (1 + rnd()));
    else amt = r < 0.2 ? 0 : r < 0.5 ? Math.floor(t * rnd()) : r < 0.8 ? t : Math.ceil(t * (1 + rnd() * 2));
    if (s.plan.decimals) amt = Math.round(amt * 10) / 10;
    if (amt > 0) g.logs[key] = amt; prevDone += amt; prevDone = Math.round(prevDone * 10) / 10;
    const after = E.summary(g, key);
    if (amt >= t && t > 0 && !after.onPlanToday) note('did target, not on plan', n + ' ' + key);
    if (amt >= t && t > 0 && after.todayLeft !== 0) note('did target, ring not zero', n + ' ' + key);
    if (after.aheadBy < s.aheadBy - 1e-6) note('logging made badge worse', n + ' ' + key);
    if (after.projected != null && after.projected < after.done - 1e-6) note('projection below done', n + ' ' + key);
  }
  const end = E.summary(g, g.end);
  if (who === 'exact') {
    if (end.done < end.target - 1e-6) note('EXACT follower missed goal', n + ' ' + end.done + '/' + end.target + ' ' + JSON.stringify({ cad, off: g.offDays, cu: g.catchUp, len }));
    const over = end.done - end.target; if (over / end.target > maxOverPct) maxOverPct = over / end.target;
    if (over > Math.max(60, end.target * 0.05)) note('EXACT follower overshoots a lot', n + ' ' + end.done + '/' + end.target + ' len ' + len);
  }
}
console.log('goals', goals, 'days played', daysPlayed, 'worst overshoot for exact follower', (maxOverPct * 100).toFixed(2) + '%');
Object.keys(issues).forEach(k => console.log(k + ': ' + issues[k].length + '  e.g. ' + issues[k].slice(0, 3).join(' | ')));
if (!Object.keys(issues).length) console.log('NO ISSUES');
