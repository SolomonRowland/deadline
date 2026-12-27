// Notification messages and the server's job, with a fake database.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const E = require('../js/engine.js');
const N = require('../js/notify.js');
const Server = require('../supabase/functions/_shared/run.js');

const TZ = 'America/Chicago';
const at = (iso) => N.localNow(TZ, new Date(iso));
function goal(extra) {
  return Object.assign({ id: 'g1', name: '100K', unit: 'push-ups', target: 100000, start: '2027-01-01', end: '2027-12-31',
    cadences: [{ type: 'weekly' }], weekStart: 1, custom: [], offDays: [], catchUp: 'spread', logs: {}, restDays: {} }, extra);
}
const kinds = (out) => out.messages.map((m) => m.kind);

test('local time follows the time zone', () => {
  assert.deepStrictEqual(at('2027-01-08T13:05:00Z'), { key: '2027-01-08', minutes: 7 * 60 + 5, dow: 5 });
  assert.strictEqual(at('2027-01-09T01:30:00Z').key, '2027-01-08');   // 7:30 PM the evening before in Chicago
});

test('morning message gives today\'s number once per day', () => {
  const g = goal({ logs: { '2027-01-01': 300 } });
  const first = N.messages(E, [g], {}, {}, at('2027-01-04T13:05:00Z'));
  assert.deepStrictEqual(kinds(first), ['morning']);
  assert.match(first.messages[0].body, /^Today: [\d,]+ push-ups\. Day 4 of 365/);
  const again = N.messages(E, [g], {}, first.lastSent, at('2027-01-04T13:20:00Z'));
  assert.deepStrictEqual(kinds(again), []);
  assert.deepStrictEqual(kinds(N.messages(E, [g], {}, {}, at('2027-01-04T12:55:00Z'))), [], 'not before the set time');
  assert.deepStrictEqual(kinds(N.messages(E, [g], {}, {}, at('2027-01-04T17:30:00Z'))), [], 'dropped after 3 hours');
});

test('morning adds a heads-up when a sub-deadline ends within 2 days', () => {
  const out = N.messages(E, [goal()], {}, {}, at('2027-01-08T13:05:00Z'));   // Friday, week ends Sunday
  assert.match(out.messages[0].body, /2 days left in this week, [\d,]+ to go\./);
  const off = N.messages(E, [goal()], { checkpoints: false }, {}, at('2027-01-08T13:05:00Z'));
  assert.doesNotMatch(off.messages[0].body, /left in/);
  const alone = N.messages(E, [goal()], { morning: null }, {}, at('2027-01-08T13:05:00Z'));
  assert.deepStrictEqual(kinds(alone), ['checkpoint'], 'heads-up still comes with the morning message off');
});

test('evening nudge only when today is short', () => {
  const evening = at('2027-01-05T01:10:00Z');   // Jan 4, 7:10 PM
  const short = N.messages(E, [goal({ logs: { '2027-01-04': 100 } })], {}, { morning: '2027-01-04' }, evening);
  assert.deepStrictEqual(kinds(short), ['evening']);
  assert.match(short.messages[0].body, /left to stay on pace today\. 100 of/);
  const s = E.summary(goal(), '2027-01-04');
  const covered = N.messages(E, [goal({ logs: { '2027-01-04': s.todayTarget } })], {}, { morning: '2027-01-04' }, evening);
  assert.deepStrictEqual(kinds(covered), []);
  const rest = N.messages(E, [goal({ restDays: { '2027-01-04': true } })], {}, { morning: '2027-01-04' }, evening);
  assert.deepStrictEqual(kinds(rest), [], 'quiet on a day off');
});

test('weekly recap on the chosen day', () => {
  const logs = {}; for (let d = 1; d <= 10; d++) logs['2027-01-' + String(d).padStart(2, '0')] = 300;
  logs['2027-01-07'] = 520;
  const sunday = at('2027-01-11T01:10:00Z');   // Sunday Jan 10, 7:10 PM
  const out = N.messages(E, [goal({ logs })], { evening: null }, {}, sunday);
  assert.deepStrictEqual(kinds(out), ['weekly']);
  assert.match(out.messages[0].body, /^This week: 2,320 of [\d,]+ push-ups\. Streak: \d+ days\. Best day: 520\. Next week: [\d,]+\.$/);
  assert.deepStrictEqual(kinds(N.messages(E, [goal({ logs })], { evening: null }, {}, at('2027-01-10T01:10:00Z'))), [], 'not on Saturday');
  assert.deepStrictEqual(kinds(N.messages(E, [goal({ logs })], { evening: null, weeklyDay: 6 }, {}, at('2027-01-10T01:10:00Z'))), ['weekly']);
});

test('nothing for deadlines that have not started or are long over', () => {
  assert.deepStrictEqual(kinds(N.messages(E, [goal({ start: '2027-03-01' })], {}, {}, at('2027-01-04T13:05:00Z'))), []);
  assert.deepStrictEqual(kinds(N.messages(E, [goal({ end: '2027-01-02' })], {}, {}, at('2027-03-04T13:05:00Z'))), []);
});

test('badge counts the goals that still need something today, whatever their units', () => {
  const a = goal(), b = goal({ id: 'g2', name: 'Books', unit: 'pages', target: 3650, cadences: [] });
  const done = goal({ id: 'g3', logs: { '2027-01-04': 5000 } }), notYet = goal({ id: 'g4', start: '2027-02-01' });
  const out = N.messages(E, [a, b, done, notYet], {}, {}, at('2027-01-04T13:05:00Z'));
  assert.strictEqual(out.badge, 2);
  assert.ok(out.messages.every((m) => m.badge === 2));
  assert.strictEqual(N.badgeCount(E, [a, b, done, notYet], '2027-01-04'), 2);
  assert.strictEqual(N.messages(E, [a], { badge: false }, {}, at('2027-01-04T13:05:00Z')).badge, 0);
});

test('one-time reminders go out once, on their date', () => {
  const prefs = { morning: null, evening: null, weekly: null, reminders: [{ id: 'r1', date: '2027-01-04', time: '18:00', note: 'Push-ups before dinner' }] };
  const before = N.messages(E, [goal()], prefs, {}, at('2027-01-04T23:59:00Z'));
  assert.deepStrictEqual(kinds(before), []);
  const now = N.messages(E, [goal()], prefs, {}, at('2027-01-05T00:05:00Z'));
  assert.deepStrictEqual(kinds(now), ['reminder']);
  assert.match(now.messages[0].body, /^Push-ups before dinner\. [\d,]+ push-ups left today\.$/);
  assert.deepStrictEqual(kinds(N.messages(E, [goal()], prefs, now.lastSent, at('2027-01-05T00:20:00Z'))), []);
  assert.deepStrictEqual(kinds(N.messages(E, [goal()], prefs, {}, at('2027-01-06T00:05:00Z'))), [], 'not on another day');
  const later = N.messages(E, [goal()], prefs, now.lastSent, at('2027-01-06T13:05:00Z'));
  assert.ok(!('r:r1' in later.lastSent), 'old reminder keys are cleaned up');
});

// ---------- server jobs ----------
function fakeDb(state) {
  return {
    saved: {}, forgotten: [],
    subscriptions: async () => state.subs,
    goalsFor: async (uid) => state.goals[uid] || [],
    teamActivity: async (since) => (state.activity ? state.activity(since) : []),
    saveLastSent: async function (e, l) { this.saved[e] = l; },
    forget: async function (e) { this.forgotten.push(e); }
  };
}

test('notify job sends what is due, remembers it, and forgets expired phones', async () => {
  const state = {
    subs: [
      { endpoint: 'p1', user_id: 'sam', time_zone: TZ, prefs: {}, last_sent: {} },
      { endpoint: 'p2', user_id: 'sam', time_zone: TZ, prefs: {}, last_sent: { morning: '2027-01-04' } },
      { endpoint: 'p3', user_id: 'alex', time_zone: TZ, prefs: {}, last_sent: {} }
    ],
    goals: { sam: [goal()], alex: [goal()] }
  };
  const db = fakeDb(state), sent = [];
  const send = async (sub, m) => { sent.push([sub.endpoint, m.kind]); return sub.endpoint === 'p3' ? 'gone' : 'sent'; };
  const report = await Server.notifyAll(E, N, db, send, new Date('2027-01-04T13:05:00Z'));
  assert.deepStrictEqual(sent, [['p1', 'morning'], ['p3', 'morning']]);
  assert.deepStrictEqual(report, { phones: 3, sent: 1, gone: 1, failed: 0 });
  assert.deepStrictEqual(Object.keys(db.saved), ['p1']);
  assert.deepStrictEqual(db.forgotten, ['p3']);
});

test('every phone gets its messages at its own local time, in any time zone, through a clock change', async () => {
  const zones = ['America/Chicago', 'America/Los_Angeles', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland', 'Pacific/Honolulu'];
  const prefs = { morning: '08:00', evening: '20:00', weekly: '19:00', weeklyDay: 0 };
  const subs = zones.map((tz) => ({ endpoint: tz, user_id: 'u', time_zone: tz, prefs, last_sent: {} }));
  const state = { subs, goals: { u: [goal({ start: '2027-03-01', end: '2027-04-30' })] } };
  const db = fakeDb(state), got = [];
  db.saveLastSent = async (e, l) => { subs.find((s) => s.endpoint === e).last_sent = l; };
  const send = async (sub, m) => { got.push({ tz: sub.time_zone, kind: m.kind, local: N.localNow(sub.time_zone, now) }); return 'sent'; };
  let now;
  // Every 15 minutes for 5 days around the US clock change (March 14, 2027), like the real schedule.
  for (let t = Date.parse('2027-03-11T00:00:00Z'); t < Date.parse('2027-03-16T00:00:00Z'); t += 15 * 60000) {
    now = new Date(t);
    await Server.notifyAll(E, N, db, send, now);
  }
  const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  for (const tz of zones) {
    const mine = got.filter((x) => x.tz === tz);
    const mornings = mine.filter((x) => x.kind === 'morning');
    const days = mornings.map((x) => x.local.key);
    assert.strictEqual(new Set(days).size, days.length, tz + ': one morning per day');
    assert.ok(mornings.length >= 4, tz + ': a morning every day (' + mornings.length + ')');
    // The first day can catch up late (the run starts mid-morning in some zones), as the 3-hour window allows.
    mornings.slice(1).forEach((x) => assert.ok(x.local.minutes >= 480 && x.local.minutes < 495, tz + ' morning at ' + hhmm(x.local.minutes) + ' local'));
    mine.filter((x) => x.kind === 'evening').slice(1).forEach((x) => assert.ok(x.local.minutes >= 1200 && x.local.minutes < 1215, tz + ' evening at ' + hhmm(x.local.minutes)));
    const weekly = mine.filter((x) => x.kind === 'weekly');
    assert.strictEqual(weekly.length, 1, tz + ': one weekly recap');
    assert.strictEqual(weekly[0].local.dow, 0, tz + ': weekly recap on its own Sunday');
    assert.ok(weekly[0].local.minutes >= 1140 && weekly[0].local.minutes < 1155, tz + ' weekly at ' + hhmm(weekly[0].local.minutes));
  }
});

// Plays a stretch of time minute by minute with the real 15-minute schedule. `sets`: [minute, person, amount, goal].
async function playTeam(sets, opts = {}) {
  const start = Date.parse(opts.start || '2027-01-04T15:00:00Z'), quiet = { morning: null, evening: null, weekly: null, checkpoints: false };
  const row = (id, name) => ({ id, name, unit: 'push-ups', target: 100000, start_date: '2027-01-01', end_date: '2027-12-31' });
  const people = opts.people || ['sam', 'alex', 'jo'];
  const members = people.map((u) => ({ user_id: u, role: u === 'viv' ? 'viewer' : 'participant' }));
  const logs = {}, names = Object.fromEntries(people.map((u) => [u, u[0].toUpperCase() + u.slice(1)]));
  const subs = people.map((u) => ({ endpoint: u, user_id: u, time_zone: TZ, prefs: Object.assign({}, quiet, (opts.prefs || {})[u]), last_sent: {} }));
  const got = [];
  let now;
  const db = fakeDb({ subs, goals: {}, activity: (since) => ['d1', 'd2'].map((id) => ({ row: row(id, id), members, names,
    logs: Object.values(logs).filter((l) => l.goal === id && l.updated_at >= since) })).filter((a) => a.logs.length) });
  db.saveLastSent = async (e, l) => { subs.find((s) => s.endpoint === e).last_sent = JSON.parse(JSON.stringify(l)); };
  const send = async (sub, m) => { got.push({ to: sub.endpoint, body: m.body, goal: m.goalId, min: (now - start) / 60000 }); return 'sent'; };
  for (let m = 0; m <= (opts.minutes || 240); m++) {
    now = new Date(start + m * 60000 + (m % 3) * 900);   // the schedule is never exactly on the minute
    for (const [at, who, amount, g] of sets) if (at === m) {
      const day = N.localNow(TZ, now).key, k = [g || 'd1', who, day].join();
      const total = (logs[k] ? logs[k].amount : 0) + amount;
      logs[k] = { goal: g || 'd1', user_id: who, day, amount: total, updated_at: now.toISOString() };
    }
    if (m % 15 === (opts.offset || 0)) await Server.notifyAll(E, N, db, send, now);
  }
  return got;
}
const bodies = (got, who) => got.filter((x) => x.to === who).map((x) => x.body);

test('three sets of 20 are one alert for 60, soon after the workout', async () => {
  for (let offset = 0; offset < 15; offset++) {
    const got = await playTeam([[20, 'alex', 20], [24, 'alex', 20], [28, 'alex', 20]], { offset });
    assert.deepStrictEqual(bodies(got, 'sam'), ['Alex logged 60 push-ups.']);
    assert.deepStrictEqual(bodies(got, 'alex'), [], 'never the person logging');
    assert.ok(got[0].min >= 42 && got[0].min <= 58, 'arrives 15 to 30 minutes after the last set, got ' + got[0].min);
  }
});

test('a 30-minute workout of 100 is one alert, and a later one says the day\'s total', async () => {
  const got = await playTeam([[5, 'alex', 25], [12, 'alex', 25], [22, 'alex', 25], [35, 'alex', 25], [180, 'alex', 60]]);
  assert.deepStrictEqual(bodies(got, 'sam'), ['Alex logged 100 push-ups.', 'Alex logged 60 push-ups, 160 today.']);
});

test('someone logging all day long is at most one alert an hour, and every push-up is counted', async () => {
  const sets = []; for (let m = 3; m < 420; m += 10) sets.push([m, 'alex', 10]);
  const got = (await playTeam(sets, { minutes: 600 })).filter((x) => x.to === 'sam');
  assert.ok(got.length <= 8, got.length + ' alerts in 7 hours');
  got.slice(1).forEach((x, i) => assert.ok(x.min - got[i].min >= 59, 'an hour apart'));
  assert.strictEqual(got.reduce((n, x) => n + +/logged (\d+)/.exec(x.body)[1], 0), sets.length * 10);
});

test('teammates working out together share one alert; other goals are separate', async () => {
  const got = await playTeam([[10, 'alex', 40], [12, 'jo', 60], [14, 'alex', 40], [14, 'jo', 15, 'd2']]);
  assert.deepStrictEqual(got.filter((x) => x.to === 'sam').map((x) => [x.goal, x.body]),
    [['d1', 'Alex logged 80 push-ups. Jo logged 60.'], ['d2', 'Jo logged 15 push-ups.']]);
  assert.strictEqual(bodies(got, 'alex')[0], 'Jo logged 60 push-ups.');
  const big = await playTeam(['a', 'b', 'c', 'd', 'e'].map((u, i) => [10, u, 50 - i]), { people: ['sam', 'a', 'b', 'c', 'd', 'e'] });
  assert.deepStrictEqual(bodies(big, 'sam'), ['A logged 50 push-ups. B logged 49. C logged 48. 2 more teammates logged too.']);
});

test('team alerts: turned off, undone sets, old news and midnight', async () => {
  assert.deepStrictEqual(bodies(await playTeam([[10, 'alex', 40]], { prefs: { sam: { team: false } } }), 'sam'), [], 'off means off');
  assert.deepStrictEqual(bodies(await playTeam([[10, 'alex', 40], [12, 'alex', -40]]), 'sam'), [], 'an undone set is never announced');
  assert.deepStrictEqual(bodies(await playTeam([[10, 'alex', 40], [90, 'alex', -10], [150, 'alex', 20]]), 'sam'), ['Alex logged 40 push-ups.', 'Alex logged 20 push-ups, 50 today.']);
  // 11:50 PM to 12:10 AM in Chicago.
  assert.deepStrictEqual(bodies(await playTeam([[50, 'alex', 30], [58, 'alex', 30], [66, 'alex', 30]], { start: '2027-01-05T05:00:00Z' }), 'sam'), ['Alex logged 90 push-ups.']);
  const team = (at) => [{ goal: goal(), people: [{ id: 'alex', name: 'Alex', logs: [{ day: '2027-01-04', amount: 500, at }] }] }], now = Date.parse('2027-01-04T20:00:00Z');
  const fresh = N.teamDigest(team(now - 3 * 3600000), {}, now);
  assert.deepStrictEqual(fresh.messages, [], 'work from hours ago is not announced to a phone that just joined');
  assert.deepStrictEqual(N.teamDigest(team(now), {}, now + 9 * 86400000).lastSent['t:g1'], undefined, 'old goals are forgotten');
});

test('one of something is singular, whatever the unit', () => {
  const pairs = { 'Push-Ups': 'Push-Up', 'push-ups': 'push-up', miles: 'mile', 'Miles Run': 'Mile Run', 'Pages Read': 'Page Read', stories: 'story', calories: 'calorie', boxes: 'box',
    crunches: 'crunch', lunges: 'lunge', exercises: 'exercise', classes: 'class', 'bench press': 'bench press', cross: 'cross', Summits: 'Summit', reps: 'rep', lbs: 'lb', '5Ks': '5Ks', yoga: 'yoga', 'cold plunges': 'cold plunge', HOURS: 'HOUR' };
  for (const many in pairs) assert.strictEqual(N.singular(many), pairs[many], many);
});

test('one push-up is "1 push-up", in team alerts and the morning number', async () => {
  assert.deepStrictEqual(bodies(await playTeam([[10, 'alex', 1]]), 'sam'), ['Alex logged 1 push-up.']);
  const last = goal({ target: 1, start: '2027-01-04', end: '2027-01-04', cadences: [] });
  assert.match(N.messages(E, [last], {}, {}, at('2027-01-04T13:05:00Z')).messages[0].body, /^Today: 1 push-up\. /);
});

test('45 then 1 more never makes an alert about 1', async () => {
  // Close together: one alert for 46.
  assert.deepStrictEqual(bodies(await playTeam([[10, 'alex', 45], [13, 'alex', 1]]), 'sam'), ['Alex logged 46 push-ups.']);
  // An hour later: the 1 waits, and is counted with the next real set.
  assert.deepStrictEqual(bodies(await playTeam([[10, 'alex', 45], [100, 'alex', 1]]), 'sam'), ['Alex logged 45 push-ups.']);
  assert.deepStrictEqual(bodies(await playTeam([[10, 'alex', 45], [100, 'alex', 1], [160, 'alex', 20]]), 'sam'), ['Alex logged 45 push-ups.', 'Alex logged 21 push-ups, 66 today.']);
});

test('random days: nothing lost, nothing counted twice, never two alerts within an hour', async () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let run = 0; run < 60; run++) {
    const sets = [], sum = { alex: 0, jo: 0 };
    for (let n = 0; n < 5 + rnd() * 40; n++) { const who = rnd() < 0.5 ? 'alex' : 'jo', amt = 5 + Math.floor(rnd() * 40); sets.push([Math.floor(rnd() * 400), who, amt]); sum[who] += amt; }
    const got = (await playTeam(sets, { minutes: 560, offset: Math.floor(rnd() * 15) })).filter((x) => x.to === 'sam');
    for (const who of ['Alex', 'Jo']) {
      const told = got.reduce((t, x) => { const m = new RegExp(who + ' logged ([\\d,]+)').exec(x.body); return t + (m ? +m[1].replace(/,/g, '') : 0); }, 0);
      const all = sum[who.toLowerCase()];
      // At most a small top-up at the very end is still waiting for the next set.
      assert.ok(told <= all && all - told <= told * 0.1, 'run ' + run + ' ' + who + ': told ' + told + ' of ' + all);
    }
    got.slice(1).forEach((x, i) => assert.ok(x.min - got[i].min >= 59, 'run ' + run));
  }
});

test('trouble reading the team never holds up your own reminders', async () => {
  const db = fakeDb({ subs: [{ endpoint: 'p1', user_id: 'sam', time_zone: TZ, prefs: {}, last_sent: {} }], goals: { sam: [goal()] } }), sent = [];
  db.teamActivity = async () => { throw new Error('no'); };
  const quiet = console.error; console.error = () => {};
  try { await Server.notifyAll(E, N, db, async (s, m) => { sent.push(m.kind); return 'sent'; }, new Date('2027-01-04T13:05:00Z')); } finally { console.error = quiet; }
  assert.deepStrictEqual(sent, ['morning']);
});

test('the built server functions are up to date', () => {
  const { execFileSync } = require('child_process');
  const before = ['notify', 'team-ping'].map((n) => fs.readFileSync(`${__dirname}/../supabase/functions/${n}/index.ts`, 'utf8'));
  execFileSync('python3', [`${__dirname}/../tools/build_functions.py`]);
  const after = ['notify', 'team-ping'].map((n) => fs.readFileSync(`${__dirname}/../supabase/functions/${n}/index.ts`, 'utf8'));
  assert.deepStrictEqual(after, before, 'run python3 tools/build_functions.py and commit the result');
});

test('small measured goals are not "0 miles"', () => {
  const g = goal({ name: '100 Miles', unit: 'miles', target: 100, start: '2027-01-01', end: '2027-12-31' });
  assert.match(N.messages(E, [g], {}, {}, at('2027-01-04T13:05:00Z')).messages[0].body, /^Today: 0\.\d miles\. /);
  assert.strictEqual(N.badgeCount(E, [g], '2027-01-04'), 1, 'and it counts on the app icon until it is done');
  assert.strictEqual(N.badgeCount(E, [Object.assign({}, g, { logs: { '2027-01-04': 5 } })], '2027-01-04'), 0);
});

test('weekly recap for a count goal says where it stands, and a finished goal says so', () => {
  const sunday = E.keyToDay('2027-01-10');
  const count = goal({ kind: 'count', name: '14ers', unit: 'summits', target: 14, cadences: [], logs: { '2027-01-05': 1 } });
  const body = N.weekly(E, count, E.summary(count, E.dayToKey(sunday))).body;
  assert.match(body, /^1 this week\. 1 of 14 summits done\. Next one due in \d+ days\.$/);
  const done = goal({ target: 100, logs: { '2027-01-05': 100 } });
  assert.match(N.weekly(E, done, E.summary(done, '2027-01-10')).body, /Goal reached\.$/);
});

test('a reminder set just before midnight still goes out that day', () => {
  const prefs = { morning: null, weekly: null, evening: '23:55', checkpoints: false };
  assert.deepStrictEqual(kinds(N.messages(E, [goal()], prefs, {}, at('2027-01-05T05:45:00Z'))), ['evening']);
});
