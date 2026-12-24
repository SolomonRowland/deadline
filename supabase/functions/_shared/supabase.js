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
      teamActivity: async function (since) {
        var logs = await all(function () { return sb.from('logs').select('deadline_id,user_id,day,amount,updated_at').gte('updated_at', since).order('deadline_id').order('user_id').order('day'); });
        if (!logs.length) return [];
        var ids = logs.map(function (l) { return l.deadline_id; }).filter(function (id, i, list) { return list.indexOf(id) === i; });
        var members = await all(function () { return sb.from('members').select('deadline_id,user_id,role').in('deadline_id', ids).order('deadline_id').order('user_id'); });
        // Goals with a team only.
        ids = ids.filter(function (id) { return members.filter(function (m) { return m.deadline_id === id; }).length > 1; });
        if (!ids.length) return [];
        var rows = await all(function () { return sb.from('deadlines').select('*').in('id', ids).order('id'); });
        var who = logs.filter(function (l) { return ids.indexOf(l.deadline_id) >= 0; }).map(function (l) { return l.user_id; }).filter(function (id, i, list) { return list.indexOf(id) === i; });
        var names = {};
        (await all(function () { return sb.from('profiles').select('id,name,email').in('id', who).order('id'); }))
          .forEach(function (p) { names[p.id] = p.name || String(p.email || '').split('@')[0]; });
        return rows.map(function (row) {
          var mine = function (x) { return x.deadline_id === row.id; };
          return { row: row, members: members.filter(mine), logs: logs.filter(mine), names: names };
        });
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
