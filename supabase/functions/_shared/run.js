// The server's job, written against a small `db` and `send` so tests can run them without Supabase.
//
// db.subscriptions()                 every saved phone: { endpoint, user_id, p256dh, auth, time_zone, prefs, last_sent }
// db.goalsFor(userId)                deadlines the person takes part in, with their own logs and days off
// db.teamActivity(sinceIso)          goals with logs since then: [{ row, members: [{ user_id, role }], names: { id: name },
//                                    logs: [{ user_id, day, amount, updated_at }] }]
// db.saveLastSent(endpoint, lastSent)
// db.forget(endpoint)                the phone's subscription has expired
// send(subscription, payload)        resolves 'sent' | 'gone' | 'failed'
(function (root) {
  'use strict';

  var TEAM_HOURS = 4;   // how far back to look for teammates' work

  // Runs every 15 minutes: morning numbers, evening nudges and weekly recaps that are due, and what teammates did.
  async function notifyAll(E, N, db, send, now) {
    var subs = await db.subscriptions(), goalsByUser = {}, report = { phones: subs.length, sent: 0, gone: 0, failed: 0 };
    var zones = {}, activity = [];
    subs.forEach(function (s) { (zones[s.user_id] = zones[s.user_id] || []).push(s.time_zone); });
    // Trouble reading the team's work must not hold up anyone's own reminders.
    try { activity = await db.teamActivity(new Date(now.getTime() - TEAM_HOURS * 3600000).toISOString()); } catch (e) { console.error('team activity', e); }
    for (var i = 0; i < subs.length; i++) {
      var sub = subs[i];
      var local = N.localNow(sub.time_zone, now);
      if (!goalsByUser[sub.user_id]) goalsByUser[sub.user_id] = await db.goalsFor(sub.user_id);
      var out = N.messages(E, goalsByUser[sub.user_id], sub.prefs, sub.last_sent, local);
      if (N.withDefaults(sub.prefs).team) {
        var team = N.teamDigest(teamsFor(N, activity, sub, zones), out.lastSent, now.getTime());
        out.messages = out.messages.concat(team.messages); out.lastSent = team.lastSent;
      }
      if (JSON.stringify(out.lastSent) === JSON.stringify(sub.last_sent || {})) continue;   // nothing due
      var gone = false;
      for (var j = 0; j < out.messages.length && !gone; j++) {
        var result = await send(sub, out.messages[j]);
        if (result === 'gone') gone = true; else report[result === 'sent' ? 'sent' : 'failed']++;
      }
      if (gone) { report.gone++; await db.forget(sub.endpoint); }
      else await db.saveLastSent(sub.endpoint, out.lastSent);
    }
    return report;
  }

  // What teammates logged lately on the goals this person is part of, for N.teamDigest.
  function teamsFor(N, activity, sub, zones) {
    return activity.map(function (a) {
      var mine = a.members.some(function (m) { return m.user_id === sub.user_id; });
      var people = !mine ? [] : a.members.filter(function (m) { return m.user_id !== sub.user_id && (m.role === 'owner' || m.role === 'participant'); }).map(function (m) {
        // Only work logged on the day itself. Filling in an earlier day on the calendar isn't news.
        var places = (zones[m.user_id] || []).concat(sub.time_zone);
        var logs = a.logs.filter(function (l) {
          return l.user_id === m.user_id && places.some(function (z) { return N.localNow(z, new Date(l.updated_at)).key === l.day; });
        }).map(function (l) { return { day: l.day, amount: +l.amount, at: Date.parse(l.updated_at) }; });
        return { id: m.user_id, name: a.names[m.user_id], logs: logs };
      }).filter(function (p) { return p.logs.length; });
      return { goal: N.goalFromRows(a.row, null, []), people: people };
    }).filter(function (t) { return t.people.length; });
  }

  var api = { notifyAll: notifyAll };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DeadlineServer = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
