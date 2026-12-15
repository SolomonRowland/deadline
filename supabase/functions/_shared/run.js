// The two server jobs, written against a small `db` and `send` so tests can run them without Supabase.
//
// db.subscriptions()                 every saved phone: { endpoint, user_id, p256dh, auth, time_zone, prefs, last_sent }
// db.subscriptionsFor(userIds)       the same, for some people
// db.goalsFor(userId)                deadlines the person takes part in, with their own logs and days off
// db.member(deadlineId, userId)      { role } or null
// db.deadline(deadlineId)            the deadline row
// db.members(deadlineId)             [{ user_id, role }]
// db.loggedOn(deadlineId, userId, day)  amount logged that day
// db.nameOf(userId)                  display name
// db.saveLastSent(endpoint, lastSent)
// db.forget(endpoint)                the phone's subscription has expired
// send(subscription, payload)        resolves 'sent' | 'gone' | 'failed'
(function (root) {
  'use strict';

  // Runs every 15 minutes: morning numbers, evening nudges and weekly recaps that are due.
  async function notifyAll(E, N, db, send, now) {
    var subs = await db.subscriptions(), goalsByUser = {}, report = { phones: subs.length, sent: 0, gone: 0, failed: 0 };
    for (var i = 0; i < subs.length; i++) {
      var sub = subs[i];
      var local = N.localNow(sub.time_zone, now);
      if (!goalsByUser[sub.user_id]) goalsByUser[sub.user_id] = await db.goalsFor(sub.user_id);
      var out = N.messages(E, goalsByUser[sub.user_id], sub.prefs, sub.last_sent, local);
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

  // Called by the app right after someone logs on a shared deadline.
  async function teamPing(E, N, db, send, actorId, deadlineId, amount, day) {
    if (!(amount > 0) || !deadlineId) return { status: 400, error: 'Missing deadline or amount' };
    var me = await db.member(deadlineId, actorId);
    if (!me || (me.role !== 'owner' && me.role !== 'participant')) return { status: 403, error: 'Not taking part in this deadline' };
    var row = await db.deadline(deadlineId);
    var others = (await db.members(deadlineId)).map(function (m) { return m.user_id; }).filter(function (id) { return id !== actorId; });
    if (!row || !others.length) return { status: 200, sent: 0 };
    var goal = N.goalFromRows(row, null, []);
    var message = N.teamPing(goal, await db.nameOf(actorId), amount, day ? await db.loggedOn(deadlineId, actorId, day) : 0);
    var subs = (await db.subscriptionsFor(others)).filter(function (s) { return N.withDefaults(s.prefs).team; });
    var sent = 0;
    for (var i = 0; i < subs.length; i++) {
      var result = await send(subs[i], message);
      if (result === 'gone') await db.forget(subs[i].endpoint); else if (result === 'sent') sent++;
    }
    return { status: 200, sent: sent };
  }

  var api = { notifyAll: notifyAll, teamPing: teamPing };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DeadlineServer = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
