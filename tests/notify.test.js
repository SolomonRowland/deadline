// Notification messages and the two server jobs, with a fake database.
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

test('team ping text', () => {
  assert.strictEqual(N.teamPing(goal(), 'Alex', 450, 450).body, 'Alex just logged 450 push-ups.');
  assert.strictEqual(N.teamPing(goal(), 'Alex', 50, 500).body, 'Alex just logged 50 push-ups, 500 today.');
});

// ---------- server jobs ----------
function fakeDb(state) {
  return {
    saved: {}, forgotten: [],
    subscriptions: async () => state.subs,
    subscriptionsFor: async (ids) => state.subs.filter((s) => ids.includes(s.user_id)),
    goalsFor: async (uid) => state.goals[uid] || [],
    member: async (d, u) => state.members.find((m) => m.deadline_id === d && m.user_id === u) || null,
    deadline: async (id) => state.rows[id],
    members: async (d) => state.members.filter((m) => m.deadline_id === d),
    loggedOn: async () => 500,
    nameOf: async (u) => ({ alex: 'Alex', sam: 'Sam' })[u],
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

test('team ping goes to teammates who want it, never the person logging', async () => {
  const state = {
    rows: { d1: { id: 'd1', name: '100K', unit: 'push-ups', target: 100000, start_date: '2027-01-01', end_date: '2027-12-31' } },
    members: [{ deadline_id: 'd1', user_id: 'sam', role: 'owner' }, { deadline_id: 'd1', user_id: 'alex', role: 'participant' },
      { deadline_id: 'd1', user_id: 'jo', role: 'viewer' }],
    subs: [{ endpoint: 's', user_id: 'sam', prefs: {} }, { endpoint: 'a', user_id: 'alex', prefs: {} }, { endpoint: 'j', user_id: 'jo', prefs: { team: false } }]
  };
  const sent = [];
  const out = await Server.teamPing(E, N, fakeDb(state), async (s, m) => { sent.push([s.endpoint, m.body]); return 'sent'; }, 'alex', 'd1', 450, '2027-01-04');
  assert.deepStrictEqual(out, { status: 200, sent: 1 });
  assert.deepStrictEqual(sent, [['s', 'Alex just logged 450 push-ups, 500 today.']]);
  assert.strictEqual((await Server.teamPing(E, N, fakeDb(state), async () => 'sent', 'jo', 'd1', 10)).status, 403, 'watchers cannot ping');
  assert.strictEqual((await Server.teamPing(E, N, fakeDb(state), async () => 'sent', 'zed', 'd1', 10)).status, 403, 'strangers cannot ping');
});

test('the built server functions are up to date', () => {
  const { execFileSync } = require('child_process');
  const before = ['notify', 'team-ping'].map((n) => fs.readFileSync(`${__dirname}/../supabase/functions/${n}/index.ts`, 'utf8'));
  execFileSync('python3', [`${__dirname}/../tools/build_functions.py`]);
  const after = ['notify', 'team-ping'].map((n) => fs.readFileSync(`${__dirname}/../supabase/functions/${n}/index.ts`, 'utf8'));
  assert.deepStrictEqual(after, before, 'run python3 tools/build_functions.py and commit the result');
});
