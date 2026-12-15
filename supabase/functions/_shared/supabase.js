// The `db` and `send` that run.js needs, backed by Supabase and Web Push. Server only.
(function (root) {
  'use strict';
  async function all(query) {
    var out = [], size = 1000;
    for (var from = 0; ; from += size) {
      var r = await query().range(from, from + size - 1);
      if (r.error) throw r.error;
      out = out.concat(r.data || []);
      if (!r.data || r.data.length < size) return out;
    }
  }
  function makeDb(sb, N) {
    return {
      subscriptions: function () { return all(function () { return sb.from('push_subscriptions').select('*').order('endpoint'); }); },
      subscriptionsFor: function (ids) { return all(function () { return sb.from('push_subscriptions').select('*').in('user_id', ids).order('endpoint'); }); },
      goalsFor: async function (userId) {
        var mine = await all(function () { return sb.from('members').select('deadline_id,role,rest_days').eq('user_id', userId).in('role', ['owner', 'participant']).order('deadline_id'); });
        if (!mine.length) return [];
        var ids = mine.map(function (m) { return m.deadline_id; });
        var rows = await all(function () { return sb.from('deadlines').select('*').in('id', ids).order('id'); });
        var logs = await all(function () { return sb.from('logs').select('deadline_id,day,amount').eq('user_id', userId).in('deadline_id', ids).order('day'); });
        return rows.map(function (row) {
          var member = mine.filter(function (m) { return m.deadline_id === row.id; })[0];
          return N.goalFromRows(row, member, logs.filter(function (l) { return l.deadline_id === row.id; }));
        });
      },
      member: async function (deadlineId, userId) {
        var r = await sb.from('members').select('role').match({ deadline_id: deadlineId, user_id: userId }).maybeSingle();
        return r.data;
      },
      deadline: async function (id) { return (await sb.from('deadlines').select('*').eq('id', id).maybeSingle()).data; },
      members: function (id) { return all(function () { return sb.from('members').select('user_id,role').eq('deadline_id', id).order('user_id'); }); },
      loggedOn: async function (deadlineId, userId, day) {
        var r = await sb.from('logs').select('amount').match({ deadline_id: deadlineId, user_id: userId, day: day }).maybeSingle();
        return r.data ? +r.data.amount : 0;
      },
      nameOf: async function (userId) {
        var r = await sb.from('profiles').select('name,email').eq('id', userId).maybeSingle();
        return r.data ? (r.data.name || String(r.data.email || '').split('@')[0]) : '';
      },
      saveLastSent: async function (endpoint, lastSent) { await sb.from('push_subscriptions').update({ last_sent: lastSent }).eq('endpoint', endpoint); },
      forget: async function (endpoint) { await sb.from('push_subscriptions').delete().eq('endpoint', endpoint); }
    };
  }
  function makeSend(webpush) {
    return async function (sub, message) {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(message), { TTL: 3 * 3600, urgency: 'normal' });
        return 'sent';
      } catch (e) {
        if (e && (e.statusCode === 404 || e.statusCode === 410)) return 'gone';
        console.error('push failed', e && (e.statusCode || ''), e && (e.body || e.message || e));
        return 'failed';
      }
    };
  }
  root.DeadlineSupabase = { makeDb: makeDb, makeSend: makeSend };
})(typeof globalThis !== 'undefined' ? globalThis : this);
