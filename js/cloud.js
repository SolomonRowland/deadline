// Deadline accounts, syncing and sharing (Supabase).
// With no project set in js/config.js, the app runs on this phone only and this file stays idle.
//
// How syncing works: the server is the source of truth. Every change is applied on the phone
// right away and also put in an outbox that is sent in order whenever there's a connection.
// A pull rebuilds the deadlines from the server and then re-applies anything still in the outbox,
// so nothing typed offline is lost or flickers back.
(function () {
  'use strict';
  var D = window.Deadline = window.Deadline || {};
  var cfg = window.DEADLINE_CLOUD || {};
  var OUT = 'deadline.outbox', OUT_FOR = 'deadline.outboxFor', HELD = 'deadline.outboxHeld', CACHE = 'deadline.cloud', LOCAL = 'deadline.localOnly', JOIN = 'deadline.join';
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  var C = {
    enabled: !!(cfg.url && cfg.key && window.supabase),
    sb: null, user: null, ready: false, app: null,
    outbox: [], flushing: false, pulling: false, pullAgain: false, lastSync: null, err: '',
    invites: [], shares: [], sharedWithMe: [], profiles: {}, joinInfo: null, joinCode: '',
    auth: { mode: 'in', msg: '', busy: false }, inviteLink: null
  };
  try { C.v2 = localStorage.getItem('deadline.cloudV2') === '1'; } catch (e) { C.v2 = false; }

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  }
  function esc(s) { return D.fmt.esc(s); }
  function appUrl() { return location.origin + location.pathname.replace(/index\.html$/, ''); }
  function friendly(e) {
    var m = String((e && (e.message || e.error_description)) || e || '');
    if (/invalid login credentials/i.test(m)) return 'That email and password don\'t match.';
    if (/already registered|user_already_exists/i.test(m)) return 'That email already has an account. Sign in instead.';
    if (/password should be|weak password/i.test(m)) return 'Use a password with at least 8 characters.';
    if (/email not confirmed/i.test(m)) return 'Confirm your email first (check your inbox), then sign in.';
    if (/rate limit|too many/i.test(m)) return 'Too many tries. Wait a minute and try again.';
    if (isNetwork(e)) return 'Can\'t reach Deadline right now. Your changes are saved on this phone and will sync later.';
    return m || 'Something went wrong. Try again.';
  }
  // The sign-in ran out. Changes wait in the outbox until the person signs in again.
  function isAuthError(e) {
    var m = String((e && (e.message || e.code)) || '');
    return (e && (e.status === 401 || e.code === 'PGRST301' || e.code === 'PGRST303')) || /jwt|token is expired|not authenticated|invalid claim/i.test(m);
  }
  // The server is down or overloaded. That is never a reason to give up on a change.
  function isBusy(e) { var s = e && +e.status; return s === 408 || s === 429 || s >= 500; }
  function isNetwork(e) { var m = String((e && e.message) || e || ''); return /failed to fetch|network|load failed|fetch|timeout/i.test(m) || (typeof navigator !== 'undefined' && navigator.onLine === false); }

  // ---------- mapping ----------
  function toRow(g) {
    return { id: g.id, name: g.name || '', unit: g.unit || '', target: +g.target, start_date: g.start, end_date: g.end,
      cadences: g.cadences || [], week_start: g.weekStart === 0 ? 0 : 1, custom: g.custom || [], off_days: g.offDays || [], catch_up: g.catchUp === 'next' ? 'next' : 'spread',
      settings: settingsOf(g) };
  }
  // The goal type and what goes with it live in one `settings` column, added in version 2.5 of the database.
  // Until that upgrade has been run in Supabase (C.v2), they stay on this phone and nothing new is sent.
  function settingsOf(g) {
    var out = { kind: g.kind === 'event' || g.kind === 'count' ? g.kind : 'total' };
    if (g.train) out.train = g.train;
    if (g.extras && g.extras.length) out.extras = g.extras;
    if (g.completed) out.completed = true;
    if (g.result) out.result = String(g.result).slice(0, 60);
    return out;
  }
  function applySettings(g, set) {
    set = set || {};
    g.kind = set.kind === 'event' || set.kind === 'count' ? set.kind : 'total';
    g.train = set.train || null; g.extras = set.extras || []; g.completed = !!set.completed; g.result = set.result || '';
    return g;
  }
  function hasSettings(g) { return g.kind === 'event' || g.kind === 'count' || (g.extras && g.extras.length) || g.completed || g.result; }
  var V2 = 'deadline.cloudV2', KEEP = 'deadline.keep';
  // Before the upgrade, what the database can't hold yet is also written here, so it survives a restart mid-sync.
  function kept() { try { return JSON.parse(lsGet(KEEP) || '{}'); } catch (e) { return {}; } }
  function remember(op) {
    if (C.v2) return;
    var all = kept(), e = all[op.id] = all[op.id] || { more: {} };
    if (op.t === 'deadline') e.settings = op.row.settings;
    else if (op.t === 'log' && op.more !== undefined) { if (op.more && op.amount > 0) e.more[op.day] = op.more; else delete e.more[op.day]; }
    else if (op.t === 'logs' && op.more) Object.assign(e.more, op.more);
    else if (op.t === 'delete') delete all[op.id];
    else return;
    lsSet(KEEP, JSON.stringify(all));
  }
  function probe() {
    if (C.v2 || C.probed) return Promise.resolve();
    C.probed = true;
    return Promise.all([C.sb.from('deadlines').select('settings').range(0, 0), C.sb.from('logs').select('extra').range(0, 0)]).then(function (r) {
      if (r[0].error || r[1].error) return;
      C.v2 = true; lsSet(V2, '1'); lsSet(KEEP, null);
      // The upgrade has just been run: send up anything that was waiting on this phone.
      C.app.state().goals.forEach(function (g) {
        if (g.ownerId === C.user.id && hasSettings(g)) queue({ t: 'deadline', id: g.id, row: toRow(g) }, true);
        if (g.more && Object.keys(g.more).length) queue({ t: 'logs', id: g.id, days: JSON.parse(JSON.stringify(g.logs || {})), more: JSON.parse(JSON.stringify(g.more)) }, true);
      });
      flush();
    }, function () { C.probed = false; });
  }
  function nameOf(uid) {
    var p = C.profiles[uid];
    if (C.user && uid === C.user.id) return 'You';
    return p ? (p.name || (p.email || '').split('@')[0] || 'Someone') : 'Someone';
  }

  // ---------- start-up ----------
  function init(app) {
    C.app = app;
    var m = /[?&]join=([A-Za-z0-9]+)/.exec(location.search);
    if (m) { lsSet(JOIN, m[1]); try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ } }
    C.joinCode = lsGet(JOIN) || '';
    if (!C.enabled) { C.ready = true; return; }
    try { C.outbox = JSON.parse(lsGet(OUT) || '[]'); } catch (e) { C.outbox = []; }
    C.sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    if (C.joinCode) { C.auth.mode = 'up'; C.sb.rpc('invite_info', { p_code: C.joinCode }).then(function (r) { C.joinInfo = r.data || null; app.render(); }); }
    // Someone who has signed in on this phone sees their goals straight away, from the copy saved here. The sign-in is
    // renewed in the background: with a weak signal, or none, that can take half a minute, and used to hold up the whole app.
    C.user = storedUser();
    if (C.user) { lsSet(LOCAL, null); loadCache(); C.ready = true; }
    C.sb.auth.onAuthStateChange(function (ev, s) {
      if (!s && ev !== 'SIGNED_OUT' && storedUser()) return;   // couldn't renew it yet, but still signed in
      var u = (s && s.user) || null, changed = (u && u.id) !== (C.user && C.user.id);
      C.user = u;
      // Arrived from a "reset password" email: ask for the new password before anything else.
      if (ev === 'PASSWORD_RECOVERY') { C.auth.mode = 'newpass'; C.auth.msg = ''; app.render(); }
      if (C.ready && changed) afterAuth();
    });
    C.sb.auth.getSession().then(function (r) {
      var s = r && r.data && r.data.session;
      var had = C.user;
      C.user = s ? s.user : storedUser();
      if (C.user && !had) { lsSet(LOCAL, null); loadCache(); }
      if (!C.user && had) { C.ready = true; afterAuth(); return; }
      C.ready = true; app.render();
      if (C.user) { afterAuth(); syncZone(); }
    }, function () { C.ready = true; app.render(); });
    window.addEventListener('online', function () { flush(); pull(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden && C.user) { flush(); pull(); syncZone(); } });
    setInterval(function () { if (C.user && !document.hidden) { flush(); pull(); } }, 60000);
  }
  // Who is signed in according to this phone, even if the sign-in needs renewing (the Supabase library's own saved copy).
  function storedUser() {
    try {
      var s = JSON.parse(lsGet('sb-' + new URL(cfg.url).hostname.split('.')[0] + '-auth-token') || 'null');
      return s && s.refresh_token && s.user && s.user.id ? s.user : null;
    } catch (e) { return null; }
  }
  // Nothing is read or sent until the sign-in is good. Without it the server answers as if to a stranger: no goals, and
  // every change refused.
  function signedIn() {
    return C.sb.auth.getSession().then(function (r) {
      if (r && r.data && r.data.session) return;
      var e = new Error(storedUser() ? 'Network: sign-in not renewed yet' : 'Not authenticated');
      throw e;
    });
  }
  // Changes that never got sent belong to the person who made them. They wait here through a sign-out (or a sign-in that
  // ran out) and go up when that same person signs in again, never into someone else's account.
  function claimOutbox() {
    var held = {}, owner = lsGet(OUT_FOR);
    try { held = JSON.parse(lsGet(HELD) || '{}'); } catch (e) { /* none */ }
    if (C.outbox.length && owner && owner !== (C.user && C.user.id)) { held[owner] = (held[owner] || []).concat(C.outbox); C.outbox = []; }
    if (C.user && held[C.user.id]) { C.outbox = held[C.user.id].concat(C.outbox); delete held[C.user.id]; }
    lsSet(HELD, Object.keys(held).length ? JSON.stringify(held) : null);
    saveOutbox();
  }

  function afterAuth() {
    claimOutbox();
    if (!C.user) { C.app.replaceGoals([]); lsSet(CACHE, null); C.app.render(true); return; }
    lsSet(LOCAL, null);
    // Deadlines made on this phone before signing in move into the account.
    var local = C.app.state().goals.filter(function (g) { return !g.ownerId; });
    local.forEach(function (g) {
      if (!UUID.test(g.id)) g.id = uuid();
      g.ownerId = C.user.id; g.role = 'owner';
      queue({ t: 'deadline', id: g.id, row: toRow(g) }, true);
      if (Object.keys(g.logs || {}).length) queue({ t: 'logs', id: g.id, days: JSON.parse(JSON.stringify(g.logs)), more: g.more && Object.keys(g.more).length ? JSON.parse(JSON.stringify(g.more)) : undefined }, true);
      if (Object.keys(g.restDays || {}).length) queue({ t: 'rest', id: g.id, rest: g.restDays }, true);
    });
    if (local.length) { C.app.save(); C.app.toast('Moved ' + local.length + ' goal' + (local.length === 1 ? '' : 's') + ' into your account'); }
    var p = flush().then(pull);
    if (C.joinCode) p = p.then(function () { return acceptInvite(C.joinCode); });
    subscribe();
    return p;
  }

  function subscribe() {
    if (C.chan || !C.sb.channel) return;
    var t = 0, again = function () { clearTimeout(t); t = setTimeout(pull, 700); };
    C.chan = C.sb.channel('deadline-sync');
    ['logs', 'members', 'deadlines'].forEach(function (tb) { C.chan.on('postgres_changes', { event: '*', schema: 'public', table: tb }, again); });
    C.chan.subscribe();
  }

  // ---------- outbox ----------
  function saveOutbox() { lsSet(OUT, JSON.stringify(C.outbox)); if (C.user) lsSet(OUT_FOR, C.user.id); }
  function keyOf(op) { return op.t === 'log' ? 'log:' + op.id + ':' + op.day : op.t + ':' + op.id; }
  function queue(op, quiet) {
    if (!C.enabled || !C.user) return;
    remember(op);
    if (op.t === 'delete' || op.t === 'leave') {
      C.outbox = C.outbox.filter(function (o) { return o.id !== op.id; });
      C.outbox.push(op);
    } else {
      var k = keyOf(op), i = -1;
      for (var j = 0; j < C.outbox.length; j++) if (keyOf(C.outbox[j]) === k) i = j;
      if (i >= 0) C.outbox[i] = op; else C.outbox.push(op);
    }
    saveOutbox();
    if (!quiet) flush();
  }
  function send(op) {
    var sb = C.sb, me = C.user.id;
    if (op.t === 'deadline') {
      var row = Object.assign({}, op.row);
      if (!C.v2) delete row.settings;
      return sb.from('deadlines').upsert(row, { onConflict: 'id' });
    }
    var extra = function (m) { return C.v2 && m !== undefined ? { extra: m && Object.keys(m).length ? m : null } : {}; };
    if (op.t === 'log') return op.amount > 0
      ? sb.from('logs').upsert(Object.assign({ deadline_id: op.id, user_id: me, day: op.day, amount: op.amount }, extra(op.more)), { onConflict: 'deadline_id,user_id,day' })
      : sb.from('logs').delete().match({ deadline_id: op.id, user_id: me, day: op.day });
    if (op.t === 'logs') {
      var rows = Object.keys(op.days).filter(function (day) { return +op.days[day] > 0; })
        .map(function (day) { return Object.assign({ deadline_id: op.id, user_id: me, day: day, amount: +op.days[day] }, op.more ? extra(op.more[day] || null) : {}); });
      return rows.length ? sb.from('logs').upsert(rows, { onConflict: 'deadline_id,user_id,day' }) : Promise.resolve({});
    }
    if (op.t === 'rest') return sb.from('members').update({ rest_days: op.rest }).match({ deadline_id: op.id, user_id: me });
    if (op.t === 'delete') return sb.from('deadlines').delete().eq('id', op.id);
    if (op.t === 'leave') return sb.from('members').delete().match({ deadline_id: op.id, user_id: me });
    return Promise.resolve({});
  }
  function flush() {
    if (!C.enabled || !C.user || C.flushing || !C.outbox.length) return Promise.resolve();
    C.flushing = true;
    var op = C.outbox[0];
    return signedIn().then(function () { return send(op); }).then(function (r) {
      if (r && r.error) { r.error.status = r.error.status || r.status; throw r.error; }
      if (C.pulling) C.acked.push(op);   // what's being pulled may have been read before this arrived
      if (C.outbox[0] === op) C.outbox.shift();
      saveOutbox(); C.err = '';
    }).then(function () { C.flushing = false; if (C.outbox.length) return flush(); C.lastSync = new Date(); }, function (e) {
      C.flushing = false;
      if (isNetwork(e) || isBusy(e)) { C.err = ''; return; }   // stays in the outbox; tried again within a minute
      if (isAuthError(e)) { C.err = 'Your sign-in ran out. Sign out and back in to sync. Your changes are safe on this phone.'; C.app.render(); return; }
      // The database hasn't had its 2.5 upgrade after all: send it again the old way.
      if (C.v2 && /settings|extra/.test(String(e && e.message)) && /column/i.test(String(e && e.message))) { C.v2 = false; lsSet(V2, null); return flush(); }
      // The server refused it (no permission, or bad data): drop it so the rest can go, and say so.
      if (C.outbox[0] === op) C.outbox.shift();
      saveOutbox(); C.err = friendly(e); C.app.toast('Couldn\'t save a change: ' + C.err); C.app.render();
      if (C.outbox.length) return flush();
    });
  }

  // ---------- pull ----------
  // Always in key order: without one, the pages of a long list can overlap and leave rows out.
  var KEYS = { deadlines: ['id'], members: ['deadline_id', 'user_id'], logs: ['deadline_id', 'user_id', 'day'], profiles: ['id'], invites: ['code'], account_shares: ['owner_id', 'member_id'] };
  function all(table, cols) {
    var out = [], size = 1000;
    function page(from) {
      return KEYS[table].reduce(function (q, k) { return q.order(k); }, C.sb.from(table).select(cols)).range(from, from + size - 1).then(function (r) {
        if (r.error) throw r.error;
        out = out.concat(r.data || []);
        return r.data && r.data.length === size ? page(from + size) : out;
      });
    }
    return page(0);
  }
  function pull() {
    if (!C.enabled || !C.user) return Promise.resolve();
    if (C.pulling) { C.pullAgain = true; return Promise.resolve(); }
    C.pulling = true; C.acked = [];
    var who = C.user.id;
    return signedIn().then(probe).then(function () { return Promise.all([
      all('deadlines', '*'), all('members', 'deadline_id,user_id,role,rest_days,joined_at'), all('logs', 'deadline_id,user_id,day,amount' + (C.v2 ? ',extra' : '')),
      all('profiles', 'id,name,email'), all('invites', '*'), all('account_shares', '*')
    ]); }).then(function (r) {
      if (!C.user || C.user.id !== who) return;   // signed out meanwhile
      C.profiles = {}; r[3].forEach(function (p) { C.profiles[p.id] = p; });
      C.invites = r[4]; C.shares = r[5].filter(function (s) { return s.owner_id === C.user.id; });
      C.sharedWithMe = r[5].filter(function (s) { return s.member_id === C.user.id; });
      // Anything sent while this was loading goes on top, so a set just logged can't vanish for a moment (and the next
      // set be added to the old total).
      var goals = applyOps(build(r[0], r[1], r[2]), C.acked);
      lsSet(CACHE, JSON.stringify({ uid: C.user.id, goals: goals, profiles: C.profiles, invites: C.invites, shares: C.shares, sharedWithMe: C.sharedWithMe }));
      C.app.replaceGoals(applyOps(goals, C.outbox));
      C.lastSync = new Date(); C.err = '';
      C.app.render();
    }).catch(function (e) { if (!isNetwork(e)) { C.err = friendly(e); C.app.render(); } })
      .then(function () { C.pulling = false; if (C.pullAgain) { C.pullAgain = false; return pull(); } });
  }
  function loadCache() {
    try {
      var c = JSON.parse(lsGet(CACHE) || 'null');
      if (!c || c.uid !== C.user.id) return;
      C.profiles = c.profiles || {}; C.invites = c.invites || []; C.shares = c.shares || []; C.sharedWithMe = c.sharedWithMe || [];
      C.app.replaceGoals(applyOps(c.goals || [], C.outbox));
    } catch (e) { /* ignore */ }
  }
  function build(rows, members, logs) {
    var me = C.user.id, prev = {}, keep = C.v2 ? {} : kept();
    C.app.state().goals.forEach(function (g) { prev[g.id] = g; });
    return rows.map(function (r) {
      var ms = members.filter(function (m) { return m.deadline_id === r.id; });
      var mine = ms.filter(function (m) { return m.user_id === me; })[0];
      var people = {};
      ms.forEach(function (m) { people[m.user_id] = { role: m.role, restDays: m.rest_days || {}, logs: {}, more: {}, joined: m.joined_at }; });
      logs.forEach(function (l) {
        if (l.deadline_id !== r.id) return;
        if (!people[l.user_id]) return;   // they left or were removed: their old days don't put them back on the team
        people[l.user_id].logs[l.day] = +l.amount;
        if (l.extra) people[l.user_id].more[l.day] = l.extra;
      });
      var old = prev[r.id] || {};
      // Before the database upgrade, the goal type and extras are whatever this phone already had.
      var held = keep[r.id] || {}, heldMore = old.more || held.more || {};
      if (!C.v2 && people[me]) people[me].more = heldMore;
      return applySettings({
        id: r.id, ownerId: r.owner_id, role: mine ? mine.role : 'account', name: r.name, unit: r.unit, target: +r.target,
        start: r.start_date, end: r.end_date, cadences: r.cadences || [], weekStart: r.week_start, custom: r.custom || [],
        offDays: r.off_days || [], catchUp: r.catch_up, people: people,
        logs: (people[me] && people[me].logs) || {}, restDays: (mine && mine.rest_days) || {},
        more: (people[me] && people[me].more) || (C.v2 ? {} : heldMore),
        quick: old.quick, created: Date.parse(r.created_at) || 0
      }, C.v2 ? r.settings : prev[r.id] ? settingsOf(old) : held.settings);
    }).sort(function (a, b) { return a.created - b.created; });
  }
  function applyOps(goals, ops) {
    var by = {}; goals.forEach(function (g) { by[g.id] = g; });
    ops.forEach(function (op) {
      var g = by[op.id];
      if (op.t === 'deadline') {
        if (!g) { g = by[op.id] = { id: op.id, ownerId: C.user.id, role: 'owner', logs: {}, restDays: {}, more: {}, people: {}, created: Date.now() }; goals.push(g); }
        var r = op.row;
        Object.assign(g, { name: r.name, unit: r.unit, target: r.target, start: r.start_date, end: r.end_date, cadences: r.cadences, weekStart: r.week_start, custom: r.custom, offDays: r.off_days, catchUp: r.catch_up });
        if (r.settings) applySettings(g, r.settings);
      } else if (!g) return;
      else if (op.t === 'log') {
        if (op.amount > 0) g.logs[op.day] = op.amount; else delete g.logs[op.day];
        if (op.more !== undefined) { g.more = g.more || {}; if (op.more && op.amount > 0) g.more[op.day] = op.more; else delete g.more[op.day]; }
      }
      else if (op.t === 'logs') { Object.keys(op.days).forEach(function (day) { g.logs[day] = +op.days[day]; }); if (op.more) g.more = Object.assign(g.more || {}, op.more); }
      else if (op.t === 'rest') g.restDays = op.rest;
      else if (op.t === 'delete' || op.t === 'leave') { goals.splice(goals.indexOf(g), 1); delete by[op.id]; }
    });
    goals.forEach(function (g) { if (C.user) { g.people = g.people || {}; var p = g.people[C.user.id]; if (p) { p.logs = g.logs; p.restDays = g.restDays; p.more = g.more; } } });
    return goals;
  }

  // ---------- invites ----------
  function createInvite(goalId, role) {
    var row = { role: role || 'participant' };
    if (goalId) row.deadline_id = goalId;
    return C.sb.from('invites').insert(row).select().single().then(function (r) {
      if (r.error) throw r.error;
      C.invites.push(r.data);
      C.inviteLink = { url: appUrl() + '?join=' + r.data.code, code: r.data.code, goalId: goalId, role: row.role };
      C.app.render();
      shareLink(C.inviteLink.url); // straight to the phone's share sheet; the link also stays on the page
    }).catch(function (e) { C.app.toast(friendly(e)); C.app.render(); });
  }
  function cancelInvite(code) {
    C.invites = C.invites.filter(function (i) { return i.code !== code; });
    C.app.render();
    return C.sb.from('invites').delete().eq('code', code);
  }
  function acceptInvite(code) {
    return C.sb.rpc('accept_invite', { p_code: code }).then(function (r) {
      if (r.error) r.error.status = r.error.status || r.status;
      if (r.error && (isNetwork(r.error) || isBusy(r.error))) throw r.error;   // the link still works: tried again next time
      lsSet(JOIN, null); C.joinCode = ''; C.joinInfo = null;
      if (r.error) throw r.error;
      return pull().then(function () {
        if (r.data && r.data.deadline_id) C.app.pick(r.data.deadline_id);
        C.app.toast(r.data && r.data.deadline_id ? 'You\'re in. Welcome to the goal.' : 'You can now see ' + nameOf(r.data.owner_id) + '\'s goals.');
      });
    }).catch(function (e) { C.app.toast(friendly(e)); C.app.render(); });
  }
  function joinDeadline(id) {
    return C.sb.rpc('join_deadline', { p_deadline: id }).then(function (r) { if (r.error) throw r.error; return pull(); })
      .then(function () { C.app.toast('You\'ve joined. Log your first day!'); }).catch(function (e) { C.app.toast(friendly(e)); C.app.render(); });
  }
  function removeMember(goalId, uid) {
    var g = C.app.state().goals.filter(function (x) { return x.id === goalId; })[0];
    if (g && g.people) delete g.people[uid];
    C.app.render();
    return C.sb.from('members').delete().match({ deadline_id: goalId, user_id: uid }).then(function (r) { if (r.error) C.app.toast(friendly(r.error)); pull(); });
  }
  function removeShare(ownerId, memberId) {
    C.shares = C.shares.filter(function (s) { return !(s.owner_id === ownerId && s.member_id === memberId); });
    C.sharedWithMe = C.sharedWithMe.filter(function (s) { return !(s.owner_id === ownerId && s.member_id === memberId); });
    C.app.render();
    return C.sb.from('account_shares').delete().match({ owner_id: ownerId, member_id: memberId }).then(function () { pull(); });
  }

  // ---------- sign-in screen ----------
  function needsAuth() { return C.enabled && C.ready && (C.auth.mode === 'newpass' || (!C.user && lsGet(LOCAL) !== '1')); }
  var AUTH_TITLES = { in: 'Sign In', up: 'Create Your Account', forgot: 'Reset Password', newpass: 'Choose a New Password' };
  var AUTH_BUTTONS = { in: 'Sign In', up: 'Create Account', forgot: 'Send Reset Link', newpass: 'Save Password' };
  function inviteNote() {
    var inv = C.joinInfo, what;
    if (!inv) what = 'You\'ve been invited to a goal.';
    else if (inv.account) what = '<b>' + esc(inv.owner) + '</b> invited you to see every goal on the account.';
    else if (inv.role === 'viewer') what = '<b>' + esc(inv.owner) + '</b> invited you to watch <b>' + esc(inv.deadline || 'a goal') + '</b>.';
    else what = '<b>' + esc(inv.owner) + '</b> invited you to take on <b>' + esc(inv.deadline || 'a goal') + '</b> together.';
    return '<section class="card soft"><p>' + what + ' ' + (C.auth.mode === 'up' ? 'Create an account to join.' : 'Sign in to join.') + '</p></section>';
  }
  // Laid out like RP Manager's sign-in: logo on top, one form, a Create account / Sign in switch and one big button.
  var AUTH_LEADS = { in: 'Sign in to see your goals, your plan and your team.', up: D.views.about,
    forgot: 'Enter your email and we\'ll send you a link to choose a new password.', newpass: 'Your phone can save the new password for next time.' };
  function renderAuth() {
    var mode = C.auth.mode, up = mode === 'up', pick = mode === 'in' || up;
    function field(label, input) { return '<label class="field"><span>' + label + '</span>' + input + '</label>'; }
    function pass(label, auto) {
      return field(label, '<span class="passbox"><input name="password" type="password" autocomplete="' + auto + '" minlength="8" required' +
        (auto === 'new-password' ? ' placeholder="At least 8 characters"' : '') + '><button type="button" class="peek" data-cloud="peek" aria-pressed="false" aria-label="Show Password">Show</button></span>');
    }
    var h = '<main class="view auth"><div class="login">' +
      '<div class="login-logo">' + D.views.logoMark() + '<span class="wordmark">DEAD<b>LINE</b></span><span class="tagline">' + D.views.tagline + '</span></div>' +
      (mode === 'in' ? '' : '<h1>' + AUTH_TITLES[mode] + '</h1>') +
      (C.joinCode && mode !== 'newpass' ? inviteNote() : '<p class="lead">' + AUTH_LEADS[mode] + '</p>') +
      // Always there (hidden when empty) so a message appearing doesn't rebuild the form and wipe what was typed.
      '<p class="' + (C.auth.info ? 'note' : 'err') + '" role="alert"' + (C.auth.msg ? '' : ' hidden') + '>' + esc(C.auth.msg || '') + '</p>' +
      '<form class="login-form" data-cloud="auth" novalidate>' +
      (up ? field('Your Name', '<input name="name" autocomplete="name" maxlength="60" placeholder="What teammates see" required>') : '') +
      (mode === 'newpass' ? '' : field('Email', '<input name="email" type="email" inputmode="email" autocapitalize="off" autocomplete="username" placeholder="name@example.com" required>')) +
      (mode === 'forgot' ? '' : pass(mode === 'newpass' ? 'New Password' : 'Password', mode === 'in' ? 'current-password' : 'new-password')) +
      (pick ? '<div class="authseg" role="group" aria-label="What would you like to do?">' +
        '<button type="button" data-cloud="mode" data-mode="up" aria-pressed="' + up + '">Create Account</button>' +
        '<button type="button" data-cloud="mode" data-mode="in" aria-pressed="' + !up + '">Sign In</button></div>' : '') +
      '<button class="primary big" type="submit"' + (C.auth.busy ? ' disabled' : '') + '>' + (C.auth.busy ? 'One moment…' : AUTH_BUTTONS[mode]) + '</button>' +
      '</form>' +
      (mode === 'in' ? '<button type="button" class="link center-link" data-cloud="mode" data-mode="forgot">Forgot Your Password?</button>' : '') +
      (mode === 'forgot' ? '<button type="button" class="link center-link" data-cloud="mode" data-mode="in">Back to Sign In</button>' : '') +
      (!C.joinCode && mode !== 'newpass' ? '<button type="button" class="link center-link quiet" data-cloud="local">Use on This Phone Only, Without an Account</button>' : '') +
      '</div></main>';
    return h;
  }
  function submitAuth(form) {
    var fd = new FormData(form), mode = C.auth.mode;
    var email = String(fd.get('email') || '').trim(), password = String(fd.get('password') || ''), name = String(fd.get('name') || '').trim();
    var problem = mode === 'up' && !name ? 'Add your name. It\'s what teammates see.'
      : mode !== 'newpass' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'Enter your email address.'
      : mode === 'in' && !password ? 'Enter your password.'
      : (mode === 'up' || mode === 'newpass') && password.length < 8 ? 'Use a password with at least 8 characters.' : '';
    if (problem) { C.auth.msg = problem; C.auth.info = false; C.app.render(); return; }
    C.auth.busy = true; C.auth.msg = ''; C.auth.info = false; C.app.render();
    var work;
    if (mode === 'forgot') {
      work = C.sb.auth.resetPasswordForEmail(email, { redirectTo: appUrl() }).then(function (r) {
        if (r.error) throw r.error;
        C.auth.msg = 'If that email has an account, a reset link is on its way.'; C.auth.info = true;
      });
    } else if (mode === 'newpass') {
      work = C.sb.auth.updateUser({ password: password }).then(function (r) {
        if (r.error) throw r.error;
        C.auth.mode = 'in'; C.app.toast('Password changed');
      });
    } else if (mode === 'up') {
      work = C.sb.auth.signUp({ email: email, password: password, options: { data: { name: name }, emailRedirectTo: appUrl() + (C.joinCode ? '?join=' + C.joinCode : '') } }).then(function (r) {
        if (r.error) throw r.error;
        if (!r.data.session) { C.auth.msg = 'Check your email to confirm your account, then come back and sign in.'; C.auth.info = true; }
      });
    } else {
      work = C.sb.auth.signInWithPassword({ email: email, password: password }).then(function (r) { if (r.error) throw r.error; });
    }
    work.catch(function (e) { C.auth.msg = friendly(e); }).then(function () { C.auth.busy = false; C.app.render(); });
  }
  // Send anything still waiting before signing out, so it isn't lost with the outbox.
  function signOut() {
    Promise.resolve(flush()).then(function () { return pushOn() ? disablePush() : null; }).catch(function () { /* keep going */ }).then(function () { return C.sb.auth.signOut(); })
      .catch(function () { /* signing out locally still works offline */ })
      .then(function () { C.user = null; afterAuth(); });
  }

  // ---------- push notifications ----------
  // One subscription per phone, saved in the account so the server can send to it.
  var PUSH = 'deadline.push';
  var PUSH_TZ = 'deadline.pushTz';
  function pushReady() {
    return C.enabled && !!cfg.push && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }
  function pushOn() { return !!(C.user && pushReady() && lsGet(PUSH) && Notification.permission === 'granted'); }
  function keyBytes(base64url) {
    var raw = atob(base64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((base64url.length + 3) % 4));
    return Uint8Array.from(raw, function (c) { return c.charCodeAt(0); });
  }
  function b64(buffer) {
    return btoa(String.fromCharCode.apply(null, new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function enablePush(prefs) {
    if (!C.user || !pushReady()) return Promise.reject(new Error('Push isn\'t available here'));
    return Notification.requestPermission().then(function (permission) {
      if (permission !== 'granted') throw new Error('Notifications are blocked. Turn them on for Deadline in your phone\'s Settings.');
      return navigator.serviceWorker.ready;
    }).then(function (reg) {
      return reg.pushManager.getSubscription().then(function (existing) {
        return existing || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(cfg.push) });
      });
    }).then(function (sub) {
      var row = { endpoint: sub.endpoint, user_id: C.user.id, p256dh: b64(sub.getKey('p256dh')), auth: b64(sub.getKey('auth')),
        time_zone: zone(), prefs: prefs, updated_at: new Date().toISOString() };
      return C.sb.from('push_subscriptions').upsert(row, { onConflict: 'endpoint' }).then(function (r) {
        if (r.error) throw r.error;
        lsSet(PUSH, sub.endpoint); lsSet(PUSH_TZ, row.time_zone);
      });
    });
  }
  function disablePush() {
    var endpoint = lsGet(PUSH);
    lsSet(PUSH, null); lsSet(PUSH_TZ, null);
    var removeRow = endpoint && C.sb ? C.sb.from('push_subscriptions').delete().eq('endpoint', endpoint) : Promise.resolve();
    var unsubscribe = 'serviceWorker' in navigator ? navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); })
      .then(function (sub) { return sub && sub.unsubscribe(); }) : Promise.resolve();
    return Promise.all([removeRow, unsubscribe]).catch(function () { /* already gone */ });
  }
  function zone() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } }
  // Travelled since notifications were set up? Move them to the phone's new time zone.
  function syncZone() {
    var endpoint = lsGet(PUSH), tz = zone();
    if (!endpoint || !C.user || lsGet(PUSH_TZ) === tz) return;
    C.sb.from('push_subscriptions').update({ time_zone: tz, updated_at: new Date().toISOString() }).eq('endpoint', endpoint)
      .then(function (r) { if (!r.error) lsSet(PUSH_TZ, tz); });
  }
  // Settings changed on this phone: keep the server's copy the same. The time zone may have changed too.
  function savePushPrefs(prefs) {
    var endpoint = lsGet(PUSH);
    if (!endpoint || !C.user) return;
    C.sb.from('push_subscriptions').update({ prefs: prefs, time_zone: zone(), updated_at: new Date().toISOString() })
      .eq('endpoint', endpoint).then(function (r) { if (r.error) C.app.toast(friendly(r.error)); else lsSet(PUSH_TZ, zone()); });
  }
  // Tell teammates. Several quick sets within a minute and a half go out as one message.
  var pings = {};
  function teamPing(goal, amount, day) {
    if (!C.user || !goal.ownerId || !C.sb.functions || Object.keys(goal.people || {}).length < 2) return;
    var p = pings[goal.id] = pings[goal.id] || { amount: 0 };
    p.amount += amount; p.day = day;
    clearTimeout(p.timer);
    p.timer = setTimeout(function () {
      var body = { deadline_id: goal.id, amount: Math.round(p.amount * 100) / 100, day: p.day };
      delete pings[goal.id];
      flush().then(function () { return C.sb.functions.invoke('team-ping', { body: body }); }).catch(function () { /* a missed ping is fine */ });
    }, 90000);
  }

  // ---------- account ----------
  // One line for the Settings list.
  function statusLine() {
    if (!C.enabled) return 'Saved on this phone';
    if (!C.user) return 'Not Signed In';
    return C.user.email + (C.outbox.length ? ' · ' + C.outbox.length + ' waiting to sync' : '');
  }
  function saveName(name) {
    name = String(name || '').trim().slice(0, 60);
    if (!name) return;
    (C.profiles[C.user.id] = C.profiles[C.user.id] || { id: C.user.id, email: C.user.email }).name = name;
    C.app.toast('Name saved'); C.app.render();
    C.sb.from('profiles').update({ name: name }).eq('id', C.user.id).then(function (r) { if (r.error) C.app.toast(friendly(r.error)); });
  }
  function savePassword(password, form) {
    C.sb.auth.updateUser({ password: password }).then(function (r) {
      if (r.error) throw r.error;
      form.reset(); C.app.toast('Password changed');
    }).catch(function (e) { C.app.toast(friendly(e)); });
  }
  // Deleting the account is permanent, so it asks for the word DELETE first.
  function deleteCard() {
    if (!C.deleting) {
      return '<section class="card"><button class="link danger" data-cloud="delete-start">Delete My Account</button>' +
        '<p class="muted small">Removes your account and everything in it for good.</p></section>';
    }
    return '<form class="card form delete-card" data-cloud="delete"><h2>Delete My Account</h2>' +
      '<p>This permanently deletes your account, every goal you own and everything you have logged. Goals you own disappear for the people you shared them with too. It can\'t be undone.</p>' +
      '<p class="muted small">Want a copy first? Go back, open one of your goals and save its report, or use Backup.</p>' +
      '<label>Type DELETE to Confirm<input name="confirm" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label>' +
      (C.deleteMsg ? '<p class="err small">' + esc(C.deleteMsg) + '</p>' : '') +
      '<div class="btns"><button class="primary danger-btn" type="submit"' + (C.deleteBusy ? ' disabled' : '') + '>' + (C.deleteBusy ? 'Deleting' : 'Delete Forever') + '</button>' +
      '<button class="ghost" type="button" data-cloud="delete-cancel">Keep My Account</button></div></form>';
  }
  function deleteAccount(form) {
    if (C.deleteBusy) return;
    if (String(new FormData(form).get('confirm') || '').trim().toUpperCase() !== 'DELETE') { C.deleteMsg = 'Type the word DELETE to confirm.'; C.app.render(); return; }
    if (navigator.onLine === false) { C.deleteMsg = 'You\'re offline. Connect and try again.'; C.app.render(); return; }
    C.deleteBusy = true; C.deleteMsg = ''; C.app.render();
    C.sb.rpc('delete_account').then(function (r) {
      if (r.error) throw r.error;
      // The account is gone on the server. Clear this phone without trying to send anything else.
      C.outbox = []; saveOutbox(); lsSet(KEEP, null);
      var endpoint = lsGet(PUSH); lsSet(PUSH, null); lsSet(PUSH_TZ, null);
      if (endpoint && 'serviceWorker' in navigator) navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) { return sub && sub.unsubscribe(); }).catch(function () { /* already gone */ });
      return Promise.resolve(C.sb.auth.signOut({ scope: 'local' })).catch(function () { /* the session is already invalid */ }).then(function () {
        C.deleting = false; C.deleteBusy = false; C.user = null; C.profiles = {};
        afterAuth(); C.app.toast('Your account was deleted');
      });
    }).catch(function (e) {
      var text = String((e && e.message) || '');
      C.deleteBusy = false;
      C.deleteMsg = /delete_account|schema cache|does not exist|PGRST202/i.test(text + ' ' + ((e && e.code) || ''))
        ? 'Deleting accounts isn\'t switched on for this copy of Deadline yet.' : friendly(e);
      C.app.render();
    });
  }
  function accountPage() {
    if (!C.enabled) {
      return '<section class="card"><h2>This Phone Only</h2><p class="muted">Everything you log is saved on this phone. Accounts and sharing aren\'t switched on for this copy of Deadline yet. ' +
        'Use Settings, then Backup, to keep a copy or move to a new phone.</p></section>';
    }
    if (!C.user) {
      return '<section class="card"><h2>No Account Yet</h2><p class="muted">Sign in to sync across phones, invite people to your goals and see their progress. ' +
        'Goals already on this phone move into the account.</p><div class="btns"><button class="primary" data-cloud="signin">Sign In or Create an Account</button></div></section>';
    }
    var profile = C.profiles[C.user.id] || {};
    var sync = C.outbox.length ? C.outbox.length + ' change' + (C.outbox.length === 1 ? '' : 's') + ' waiting to sync' :
      C.lastSync ? 'Synced at ' + C.lastSync.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'Syncing';
    return '<section class="card"><h2>Signed In</h2><p>' + esc(C.user.email) + '</p><p class="muted small">' + sync + '</p>' +
      (C.err ? '<p class="err small">' + esc(C.err) + '</p>' : '') + '<div class="btns"><button class="ghost" data-cloud="sync">Sync Now</button></div></section>' +
      '<form class="card form" data-cloud="name"><h2>Your Name</h2><p class="muted small">What teammates see on shared goals.</p>' +
      '<label>Name<input name="name" value="' + esc(profile.name || '') + '" maxlength="60" autocomplete="name" required></label>' +
      '<div class="btns"><button class="primary" type="submit">Save Name</button></div></form>' +
      '<form class="card form" data-cloud="password"><h2>Password</h2>' +
      '<label>New Password<input name="password" type="password" minlength="8" autocomplete="new-password" required></label>' +
      '<div class="btns"><button class="ghost" type="submit">Change Password</button></div></form>' +
      '<section class="card"><button class="link danger" data-cloud="signout">Sign Out</button>' +
      '<p class="muted small">Signing out removes your goals from this phone. They stay in your account.</p></section>' + deleteCard();
  }

  // ---------- people and sharing ----------
  var ROLE_NAMES = { owner: 'Owner', participant: 'Doing It', viewer: 'Watching' };
  function inviteRow(invite) {
    if (C.inviteLink && C.inviteLink.code === invite.code) return '';
    return '<p class="small muted invite-row">Unused ' + (invite.role === 'viewer' ? 'watch' : 'join') + ' link, good until ' + esc(new Date(invite.expires_at).toLocaleDateString()) +
      ' <button class="link" data-cloud="copy" data-url="' + esc(appUrl() + '?join=' + invite.code) + '">Copy</button>' +
      ' <button class="link danger" data-cloud="cancel-invite" data-code="' + esc(invite.code) + '">Cancel</button></p>';
  }
  // What goes with the link in the share sheet:
  //   Sam Lee has invited you to join a goal:
  //
  //   100K Push-Ups
  //   100,000 push-ups by Dec 31, 2027
  function shareText() {
    var link = C.inviteLink || {}, who = ((C.user && C.profiles[C.user.id]) || {}).name || 'A friend';
    var goal = C.app.state().goals.filter(function (g) { return g.id === link.goalId; })[0];
    // A short how-to under every invite, so the person ends up with the app on their phone, not a browser tab.
    var getIt = '\n\nTo get the app: open the link in Safari, tap Share, then Add to Home Screen.';
    if (!goal) return who + ' has invited you to follow along on Deadline.' + getIt;
    var F = D.fmt, by = F.shortDate(goal.end) + ', ' + String(goal.end).slice(0, 4);
    return who + ' has invited you to join a goal:\n\n' + (goal.name || 'A new goal') + '\n' + F.num(+goal.target) + (goal.unit ? ' ' + F.unit(goal, +goal.target) : '') + ' by ' + by + getIt;
  }
  // The link goes first, with the words under it. Text that begins with a link reads, to the iPhone, as one
  // long link: it throws the line breaks away and sends only that, so the words vanish. An invisible
  // character in front stops that, and the message is sent exactly as written.
  // Open the phone's share sheet (Messages, Mail and so on). Where there isn't one, copy the link instead.
  // If the phone refuses because the tap was too long ago, the Share button under the link still works.
  function shareLink(url) {
    if (navigator.share) navigator.share({ title: 'Deadline', text: '\u200B' + url + '\n' + shareText() }).catch(function () { /* closed, or not allowed right now */ });
    else copyLink(url);
  }
  function inviteLinkBox(goalId) {
    var link = C.inviteLink;
    if (!link || link.goalId !== goalId) return '';
    return '<div class="linkbox"><p class="small">Here\'s the link. It works once, for 14 days.</p>' +
      '<input readonly value="' + esc(link.url) + '" aria-label="Invite link">' +
      '<div class="btns"><button class="primary" data-cloud="share" data-url="' + esc(link.url) + '">Share</button>' +
      '<button class="ghost" data-cloud="copy" data-url="' + esc(link.url) + '">Copy</button></div></div>';
  }
  function person(name, note, button) {
    return '<li class="person"><span>' + esc(name) + (note ? ' <span class="muted small">' + esc(note) + '</span>' : '') + '</span>' + (button || '') + '</li>';
  }
  // Who is in one deadline, plus its invite links.
  function deadlinePeople(g) {
    if (!g || !g.ownerId) return '';
    var owner = g.ownerId === C.user.id;
    var h = '<section class="card"><h2>' + esc(g.name || 'This goal') + '</h2><ul class="list">' + Object.keys(g.people || {}).map(function (uid) {
      return person(nameOf(uid), ROLE_NAMES[g.people[uid].role], owner && uid !== C.user.id
        ? '<button class="link danger" data-cloud="remove" data-g="' + g.id + '" data-u="' + uid + '">Remove</button>' : '');
    }).join('') + '</ul>';
    if (owner) {
      h += C.invites.filter(function (i) { return i.deadline_id === g.id; }).map(inviteRow).join('') + inviteLinkBox(g.id) +
        '<p class="muted small">Invite someone to do this goal alongside you, each with your own count. Tap Invite and send the link by text or email.</p>' +
        '<div class="btns"><button class="primary" data-cloud="invite" data-g="' + g.id + '" data-role="participant">Invite</button></div>';
    } else if (g.role === 'account') {
      h += '<p class="muted small">You can see this because ' + esc(nameOf(g.ownerId)) + ' shared an account with you.</p>' +
        '<div class="btns"><button class="primary" data-cloud="join" data-g="' + g.id + '">Join In and Do It Too</button></div>';
    } else {
      h += '<div class="btns"><button class="link danger" data-cloud="leave" data-g="' + g.id + '">Leave This Goal</button></div>';
    }
    return h + '</section>';
  }
  // People who can see every deadline you own, and accounts shared with you.
  function accountSharing() {
    var h = '<section class="card"><h2>Your Whole Account</h2><p class="muted small">People here can see every goal you own, including new ones. They can join any of them.</p><ul class="list">' +
      (C.shares.length ? C.shares.map(function (s) {
        return person(nameOf(s.member_id), '', '<button class="link danger" data-cloud="unshare" data-o="' + s.owner_id + '" data-m="' + s.member_id + '">Remove</button>');
      }).join('') : '<li class="muted small">No one yet.</li>') + '</ul>' +
      C.invites.filter(function (i) { return !i.deadline_id; }).map(inviteRow).join('') + inviteLinkBox(null) +
      '<div class="btns"><button class="ghost" data-cloud="invite" data-role="viewer">Invite to My Account</button></div></section>';
    if (C.sharedWithMe.length) {
      h += '<section class="card"><h2>Accounts Shared with You</h2><ul class="list">' + C.sharedWithMe.map(function (s) {
        return person(nameOf(s.owner_id), '', '<button class="link danger" data-cloud="unshare" data-o="' + s.owner_id + '" data-m="' + s.member_id + '">Leave</button>');
      }).join('') + '</ul></section>';
    }
    return h;
  }
  // Settings > Share a Goal: pick one goal you own, then Invite opens the share sheet.
  function sharePage(current) {
    if (!C.enabled || !C.user) return accountPage();
    var mine = C.app.state().goals.filter(function (g) { return g.ownerId === C.user.id; });
    if (!mine.length) return '<section class="card"><h2>Nothing to Share Yet</h2><p class="muted">Add a goal on the Goals tab, then come back here to invite someone to it.</p></section>';
    if (!mine.some(function (g) { return g.id === C.shareGoal; })) C.shareGoal = current && current.ownerId === C.user.id ? current.id : mine[0].id;
    var F = D.fmt;
    return '<h2 class="group">Pick a Goal</h2><section class="rows">' + mine.map(function (g) {
      var on = g.id === C.shareGoal;
      return '<button class="set-row' + (on ? ' cur' : '') + '" data-cloud="share-pick" data-g="' + g.id + '" aria-pressed="' + on + '">' +
        '<span class="set-text"><b>' + esc(g.name || 'My Goal') + '</b><span>' + esc(F.num(+g.target) + ' ' + F.unit(g, +g.target) + ' by ' + F.shortDate(g.end) + ', ' + String(g.end).slice(0, 4)) + '</span></span>' +
        '<span class="pick-dot' + (on ? ' on' : '') + '"></span></button>';
    }).join('') + '</section>' +
      '<section class="card">' + inviteLinkBox(C.shareGoal) +
      '<p class="muted small">They\'ll do this goal alongside you, each with your own count. Tap Invite and send the link by text or email.</p>' +
      '<div class="btns"><button class="primary" data-cloud="invite" data-g="' + C.shareGoal + '" data-role="participant">Invite</button></div></section>';
  }
  function peoplePage(g) {
    if (!C.enabled || !C.user) return accountPage();
    return deadlinePeople(g) + accountSharing();
  }
  function peopleLine(g) {
    if (!C.enabled) return 'Not switched on yet';
    if (!C.user) return 'Sign in to invite people';
    var count = g && g.people ? Object.keys(g.people).length : 1;
    return count > 1 ? count + ' people in this goal' : 'Invite people to join';
  }

  // ---------- taps ----------
  function copyLink(url) {
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(
      function () { C.app.toast('Link copied'); },
      function () { C.app.toast('Press and hold the link to copy it'); });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-cloud]');
    if (!b || b.tagName === 'FORM') return;
    var act = b.getAttribute('data-cloud'), goalId = b.getAttribute('data-g');
    // Removing someone can't be undone from here, so it takes a second tap, like leaving.
    if ((act === 'remove' || act === 'unshare') && b.getAttribute('data-armed') !== '1') { b.setAttribute('data-armed', '1'); b.textContent = 'Tap Again'; return; }
    if (act === 'mode') {
      // Keep what's typed when switching between Sign in, Create account and Forgot password.
      var typed = {};
      document.querySelectorAll('[data-cloud=auth] input').forEach(function (i) { typed[i.name] = i.value; });
      C.auth.mode = b.getAttribute('data-mode'); C.auth.msg = ''; C.app.render();
      document.querySelectorAll('[data-cloud=auth] input').forEach(function (i) { i.value = typed[i.name] || ''; });
    }
    else if (act === 'peek') {
      var input = b.parentNode.querySelector('input'), show = input.type === 'password';
      input.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show'; b.setAttribute('aria-pressed', String(show));
      b.setAttribute('aria-label', show ? 'Hide Password' : 'Show Password');
    }
    else if (act === 'local') { lsSet(LOCAL, '1'); C.app.render(); }
    else if (act === 'signin') { lsSet(LOCAL, null); C.auth.mode = 'in'; C.app.render(); }
    else if (act === 'signout') signOut();
    else if (act === 'delete-start') { C.deleting = true; C.deleteMsg = ''; C.app.render(); var f = document.querySelector('.delete-card'); if (f && f.scrollIntoView) f.scrollIntoView({ block: 'center' }); }
    else if (act === 'delete-cancel') { C.deleting = false; C.deleteMsg = ''; C.app.render(); }
    else if (act === 'sync') { Promise.resolve(flush()).then(pull).then(function () { C.app.toast(C.err ? 'Couldn\'t sync just now' : 'Everything is synced'); }); }
    else if (act === 'invite') createInvite(goalId, b.getAttribute('data-role'));
    else if (act === 'share-pick') { C.shareGoal = goalId; C.inviteLink = null; C.app.render(); }
    else if (act === 'cancel-invite') cancelInvite(b.getAttribute('data-code'));
    else if (act === 'copy') copyLink(b.getAttribute('data-url'));
    else if (act === 'share') {
      shareLink(b.getAttribute('data-url'));
    }
    else if (act === 'remove') removeMember(goalId, b.getAttribute('data-u'));
    else if (act === 'unshare') removeShare(b.getAttribute('data-o'), b.getAttribute('data-m'));
    else if (act === 'join') joinDeadline(goalId);
    else if (act === 'leave') {
      if (b.getAttribute('data-armed') !== '1') { b.setAttribute('data-armed', '1'); b.textContent = 'Tap Again to Leave'; return; }
      queue({ t: 'leave', id: goalId });
      C.app.replaceGoals(C.app.state().goals.filter(function (x) { return x.id !== goalId; }));
      C.app.render();
    }
  });
  document.addEventListener('submit', function (e) {
    var act = e.target.getAttribute('data-cloud');
    if (!act) return;
    e.preventDefault();
    if (act === 'auth') submitAuth(e.target);
    else if (act === 'delete') deleteAccount(e.target);
    else if (act === 'name') saveName(new FormData(e.target).get('name'));
    else if (act === 'password') savePassword(String(new FormData(e.target).get('password') || ''), e.target);
  });

  D.cloud = {
    init: init, queue: queue, pull: pull, toRow: toRow, nameOf: nameOf, realName: function (uid) { var p = C.profiles[uid || (C.user && C.user.id)]; return (p && p.name) || ''; }, uuid: uuid,
    needsAuth: needsAuth, renderAuth: renderAuth, accountPage: accountPage, peoplePage: peoplePage, sharePage: sharePage,
    statusLine: statusLine, peopleLine: peopleLine,
    pushReady: pushReady, pushOn: pushOn, enablePush: enablePush, disablePush: disablePush, savePushPrefs: savePushPrefs, teamPing: teamPing,
    get enabled() { return C.enabled; }, get user() { return C.user; }, get ready() { return C.ready; }
  };
})();
