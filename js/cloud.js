// Deadline accounts and sharing (Supabase). Loaded before app.js.
// With no project set in js/config.js, the app runs on this phone only and this file stays idle.
//
// How syncing works: the server is the source of truth. Every change is applied on the phone
// right away and also put in an outbox that is sent in order whenever there's a connection.
// A pull rebuilds the deadlines from the server and then re-applies anything still in the outbox,
// so nothing typed offline is lost or flickers back.
(function () {
  'use strict';
  var cfg = window.DEADLINE_CLOUD || {};
  var OUT = 'deadline.outbox', CACHE = 'deadline.cloud', LOCAL = 'deadline.localOnly', JOIN = 'deadline.join';
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  var C = {
    enabled: !!(cfg.url && cfg.key && window.supabase),
    sb: null, user: null, ready: false, app: null,
    outbox: [], flushing: false, pulling: false, pullAgain: false, lastSync: null, err: '',
    invites: [], shares: [], sharedWithMe: [], profiles: {}, joinInfo: null, joinCode: '',
    auth: { mode: 'in', msg: '', busy: false }, inviteLink: null
  };

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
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
  function isNetwork(e) { var m = String((e && e.message) || e || ''); return /failed to fetch|network|load failed|fetch|timeout/i.test(m) || (typeof navigator !== 'undefined' && navigator.onLine === false); }

  // ---------- mapping ----------
  function toRow(g) {
    return { id: g.id, name: g.name || '', unit: g.unit || '', target: +g.target, start_date: g.start, end_date: g.end,
      cadences: g.cadences || [], week_start: g.weekStart === 0 ? 0 : 1, custom: g.custom || [], off_days: g.offDays || [], catch_up: g.catchUp === 'next' ? 'next' : 'spread' };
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
    C.sb.auth.onAuthStateChange(function (ev, s) {
      var u = (s && s.user) || null, changed = (u && u.id) !== (C.user && C.user.id);
      C.user = u;
      if (C.ready && changed) afterAuth();
    });
    C.sb.auth.getSession().then(function (r) {
      var s = r && r.data && r.data.session;
      C.user = s ? s.user : null;
      if (C.user) { lsSet(LOCAL, null); loadCache(); }
      C.ready = true; app.render();
      if (C.user) afterAuth();
    }, function () { C.ready = true; app.render(); });
    window.addEventListener('online', function () { flush(); pull(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden && C.user) { flush(); pull(); } });
    setInterval(function () { if (C.user && !document.hidden) pull(); }, 60000);
  }

  function afterAuth() {
    if (!C.user) { C.app.replaceGoals([]); lsSet(CACHE, null); C.outbox = []; saveOutbox(); C.app.render(); return; }
    lsSet(LOCAL, null);
    // Deadlines made on this phone before signing in move into the account.
    var local = C.app.state().goals.filter(function (g) { return !g.ownerId; });
    local.forEach(function (g) {
      if (!UUID.test(g.id)) g.id = uuid();
      g.ownerId = C.user.id; g.role = 'owner';
      queue({ t: 'deadline', id: g.id, row: toRow(g) }, true);
      Object.keys(g.logs || {}).forEach(function (day) { queue({ t: 'log', id: g.id, day: day, amount: +g.logs[day] }, true); });
      if (Object.keys(g.restDays || {}).length) queue({ t: 'rest', id: g.id, rest: g.restDays }, true);
    });
    if (local.length) { C.app.save(); C.app.toast('Moved ' + local.length + ' deadline' + (local.length === 1 ? '' : 's') + ' into your account'); }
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
  function saveOutbox() { lsSet(OUT, JSON.stringify(C.outbox)); }
  function keyOf(op) { return op.t === 'log' ? 'log:' + op.id + ':' + op.day : op.t + ':' + op.id; }
  function queue(op, quiet) {
    if (!C.enabled || !C.user) return;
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
    if (op.t === 'deadline') return sb.from('deadlines').upsert(op.row, { onConflict: 'id' });
    if (op.t === 'log') return op.amount > 0
      ? sb.from('logs').upsert({ deadline_id: op.id, user_id: me, day: op.day, amount: op.amount }, { onConflict: 'deadline_id,user_id,day' })
      : sb.from('logs').delete().match({ deadline_id: op.id, user_id: me, day: op.day });
    if (op.t === 'rest') return sb.from('members').update({ rest_days: op.rest }).match({ deadline_id: op.id, user_id: me });
    if (op.t === 'delete') return sb.from('deadlines').delete().eq('id', op.id);
    if (op.t === 'leave') return sb.from('members').delete().match({ deadline_id: op.id, user_id: me });
    return Promise.resolve({});
  }
  function flush() {
    if (!C.enabled || !C.user || C.flushing || !C.outbox.length) return Promise.resolve();
    C.flushing = true;
    var op = C.outbox[0];
    return Promise.resolve(send(op)).then(function (r) {
      if (r && r.error) throw r.error;
      if (C.outbox[0] === op) C.outbox.shift();
      saveOutbox(); C.err = '';
    }).then(function () { C.flushing = false; if (C.outbox.length) return flush(); C.lastSync = new Date(); }, function (e) {
      C.flushing = false;
      if (isNetwork(e)) { C.err = ''; return; }
      // The server refused it (no permission, or bad data): drop it so the rest can go, and say so.
      if (C.outbox[0] === op) C.outbox.shift();
      saveOutbox(); C.err = friendly(e); C.app.toast('Couldn\'t save a change: ' + C.err); C.app.render();
      if (C.outbox.length) return flush();
    });
  }

  // ---------- pull ----------
  function all(table, cols) {
    var out = [], size = 1000;
    function page(from) {
      return C.sb.from(table).select(cols).range(from, from + size - 1).then(function (r) {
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
    C.pulling = true;
    return Promise.all([
      all('deadlines', '*'), all('members', 'deadline_id,user_id,role,rest_days,joined_at'), all('logs', 'deadline_id,user_id,day,amount'),
      all('profiles', 'id,name,email'), all('invites', '*'), all('account_shares', '*')
    ]).then(function (r) {
      C.profiles = {}; r[3].forEach(function (p) { C.profiles[p.id] = p; });
      C.invites = r[4]; C.shares = r[5].filter(function (s) { return s.owner_id === C.user.id; });
      C.sharedWithMe = r[5].filter(function (s) { return s.member_id === C.user.id; });
      var goals = build(r[0], r[1], r[2]);
      lsSet(CACHE, JSON.stringify({ uid: C.user.id, goals: goals, profiles: C.profiles, invites: C.invites, shares: C.shares, sharedWithMe: C.sharedWithMe }));
      C.app.replaceGoals(applyOutbox(goals));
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
      C.app.replaceGoals(applyOutbox(c.goals || []));
    } catch (e) { /* ignore */ }
  }
  function build(rows, members, logs) {
    var me = C.user.id, prev = {};
    C.app.state().goals.forEach(function (g) { prev[g.id] = g; });
    return rows.map(function (r) {
      var ms = members.filter(function (m) { return m.deadline_id === r.id; });
      var mine = ms.filter(function (m) { return m.user_id === me; })[0];
      var people = {};
      ms.forEach(function (m) { people[m.user_id] = { role: m.role, restDays: m.rest_days || {}, logs: {}, joined: m.joined_at }; });
      logs.forEach(function (l) {
        if (l.deadline_id !== r.id) return;
        if (!people[l.user_id]) people[l.user_id] = { role: 'participant', restDays: {}, logs: {} };
        people[l.user_id].logs[l.day] = +l.amount;
      });
      var old = prev[r.id] || {};
      return {
        id: r.id, ownerId: r.owner_id, role: mine ? mine.role : 'account', name: r.name, unit: r.unit, target: +r.target,
        start: r.start_date, end: r.end_date, cadences: r.cadences || [], weekStart: r.week_start, custom: r.custom || [],
        offDays: r.off_days || [], catchUp: r.catch_up, people: people,
        logs: (people[me] && people[me].logs) || {}, restDays: (mine && mine.rest_days) || {},
        reminders: old.reminders || ['07:00', '19:00'], created: Date.parse(r.created_at) || 0
      };
    }).sort(function (a, b) { return a.created - b.created; });
  }
  function applyOutbox(goals) {
    var by = {}; goals.forEach(function (g) { by[g.id] = g; });
    C.outbox.forEach(function (op) {
      var g = by[op.id];
      if (op.t === 'deadline') {
        if (!g) { g = by[op.id] = { id: op.id, ownerId: C.user.id, role: 'owner', logs: {}, restDays: {}, people: {}, reminders: ['07:00', '19:00'], created: Date.now() }; goals.push(g); }
        var r = op.row;
        Object.assign(g, { name: r.name, unit: r.unit, target: r.target, start: r.start_date, end: r.end_date, cadences: r.cadences, weekStart: r.week_start, custom: r.custom, offDays: r.off_days, catchUp: r.catch_up });
      } else if (!g) return;
      else if (op.t === 'log') { if (op.amount > 0) g.logs[op.day] = op.amount; else delete g.logs[op.day]; }
      else if (op.t === 'rest') g.restDays = op.rest;
      else if (op.t === 'delete' || op.t === 'leave') { goals.splice(goals.indexOf(g), 1); delete by[op.id]; }
    });
    goals.forEach(function (g) { if (C.user) { g.people = g.people || {}; var p = g.people[C.user.id]; if (p) { p.logs = g.logs; p.restDays = g.restDays; } } });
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
    }).catch(function (e) { C.app.toast(friendly(e)); C.app.render(); });
  }
  function cancelInvite(code) {
    C.invites = C.invites.filter(function (i) { return i.code !== code; });
    C.app.render();
    return C.sb.from('invites').delete().eq('code', code);
  }
  function acceptInvite(code) {
    return C.sb.rpc('accept_invite', { p_code: code }).then(function (r) {
      lsSet(JOIN, null); C.joinCode = ''; C.joinInfo = null;
      if (r.error) throw r.error;
      return pull().then(function () {
        if (r.data && r.data.deadline_id) C.app.pick(r.data.deadline_id);
        C.app.toast(r.data && r.data.deadline_id ? 'You\'re in. Welcome to the deadline.' : 'You can now see ' + nameOf(r.data.owner_id) + '\'s deadlines.');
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

  // ---------- auth screen ----------
  function needsAuth() { return C.enabled && C.ready && !C.user && lsGet(LOCAL) !== '1'; }
  function renderAuth() {
    var up = C.auth.mode === 'up', forgot = C.auth.mode === 'forgot', inv = C.joinInfo;
    var h = '<main class="view auth"><section class="hero slim"><div class="kicker">Deadline</div><h1>' +
      (forgot ? 'Reset password' : up ? 'Create your account' : 'Sign in') + '</h1></section>';
    if (C.joinCode) h += '<section class="card soft"><p>' + (inv ? '<b>' + esc(inv.owner) + '</b> invited you ' + (inv.account ? 'to see all their deadlines.' : 'to ' + (inv.role === 'viewer' ? 'watch' : 'take on') + ' <b>' + esc(inv.deadline || 'a deadline') + '</b>' + (inv.role === 'viewer' ? '.' : ' with them.')) : 'You\'ve been invited to a deadline.') + ' ' + (up ? 'Create an account to join.' : 'Sign in to join.') + '</p></section>';
    h += '<form class="card form" data-cloud="auth">' + (up ? '<label>Your name<input name="name" autocomplete="name" required placeholder="What friends call you"></label>' : '') +
      '<label>Email<input name="email" type="email" autocomplete="email" required></label>' +
      (forgot ? '' : '<label>Password<input name="password" type="password" autocomplete="' + (up ? 'new-password' : 'current-password') + '" minlength="8" required></label>') +
      '<div class="btns"><button class="primary" type="submit"' + (C.auth.busy ? ' disabled' : '') + '>' + (forgot ? 'Send reset link' : up ? 'Create account' : 'Sign in') + '</button></div>' +
      (C.auth.msg ? '<p class="err">' + esc(C.auth.msg) + '</p>' : '') +
      '<div class="row-links">' + (up ? '<button type="button" class="link" data-cloud="mode" data-mode="in">I have an account</button>' : '<button type="button" class="link" data-cloud="mode" data-mode="up">Create an account</button>') +
      (forgot ? '<button type="button" class="link" data-cloud="mode" data-mode="in">Back</button>' : '<button type="button" class="link" data-cloud="mode" data-mode="forgot">Forgot password</button>') + '</div></form>' +
      (C.joinCode ? '' : '<p class="center"><button class="link" data-cloud="local">Use on this phone only, without an account</button></p>') + '</main>';
    return h;
  }
  function submitAuth(f) {
    var fd = new FormData(f), email = String(fd.get('email') || '').trim(), pw = String(fd.get('password') || ''), name = String(fd.get('name') || '').trim();
    C.auth.busy = true; C.auth.msg = ''; C.app.render();
    var p;
    if (C.auth.mode === 'forgot') p = C.sb.auth.resetPasswordForEmail(email, { redirectTo: appUrl() }).then(function (r) { if (r.error) throw r.error; C.auth.msg = 'If that email has an account, a reset link is on its way.'; });
    else if (C.auth.mode === 'up') p = C.sb.auth.signUp({ email: email, password: pw, options: { data: { name: name }, emailRedirectTo: appUrl() + (C.joinCode ? '?join=' + C.joinCode : '') } }).then(function (r) {
      if (r.error) throw r.error;
      if (!r.data.session) C.auth.msg = 'Check your email to confirm your account, then come back and sign in.';
    });
    else p = C.sb.auth.signInWithPassword({ email: email, password: pw }).then(function (r) { if (r.error) throw r.error; });
    p.catch(function (e) { C.auth.msg = friendly(e); }).then(function () { C.auth.busy = false; C.app.render(); });
  }
  function signOut() { C.sb.auth.signOut().then(function () { C.user = null; afterAuth(); }); }

  // ---------- account and people sections (Goals tab) ----------
  function renderAccount() {
    if (!C.enabled) return '';
    if (!C.user) return '<section class="card"><h2>Share deadlines</h2><p class="muted small">Sign in to sync across phones, invite people to your deadlines and see their progress.</p><div class="btns"><button class="primary" data-cloud="signin">Sign in or create an account</button></div></section>';
    var h = '<section class="card"><h2>Your account</h2><p class="muted small">' + esc(C.user.email) + (C.outbox.length ? ' · ' + C.outbox.length + ' change' + (C.outbox.length === 1 ? '' : 's') + ' waiting to sync' : C.lastSync ? ' · synced' : '') + '</p>' +
      (C.err ? '<p class="err small">' + esc(C.err) + '</p>' : '');
    h += '<h3 class="sub">People who can see all your deadlines</h3><ul class="list">' + (C.shares.length ? C.shares.map(function (s) {
      return '<li class="person"><span>' + esc(nameOf(s.member_id)) + '</span><button class="link danger" data-cloud="unshare" data-o="' + s.owner_id + '" data-m="' + s.member_id + '">Remove</button></li>';
    }).join('') : '<li class="muted small">No one yet.</li>') + '</ul>';
    var acc = C.invites.filter(function (i) { return !i.deadline_id; });
    h += acc.map(inviteRow).join('') + inviteLinkBox(null) + '<div class="btns"><button class="ghost" data-cloud="invite" data-role="viewer">Invite to my account</button></div>';
    if (C.sharedWithMe.length) h += '<h3 class="sub">Accounts shared with you</h3><ul class="list">' + C.sharedWithMe.map(function (s) {
      return '<li class="person"><span>' + esc(nameOf(s.owner_id)) + '</span><button class="link danger" data-cloud="unshare" data-o="' + s.owner_id + '" data-m="' + s.member_id + '">Leave</button></li>';
    }).join('') + '</ul>';
    h += '<div class="btns"><button class="link" data-cloud="signout">Sign out</button></div></section>';
    return h;
  }
  function inviteRow(i) {
    if (C.inviteLink && C.inviteLink.code === i.code) return '';
    return '<p class="small muted invite-row">Unused ' + (i.role === 'viewer' ? 'watch' : 'join') + ' link, good until ' + esc(new Date(i.expires_at).toLocaleDateString()) +
      ' <button class="link" data-cloud="copy" data-url="' + esc(appUrl() + '?join=' + i.code) + '">Copy</button> <button class="link danger" data-cloud="cancel-invite" data-code="' + esc(i.code) + '">Cancel</button></p>';
  }
  function inviteLinkBox(goalId) {
    var L = C.inviteLink;
    if (!L || L.goalId !== goalId) return '';
    return '<div class="linkbox"><p class="small">Send this link by text. It works once, for 14 days.</p><input readonly value="' + esc(L.url) + '" onclick="this.select()">' +
      '<div class="btns"><button class="primary" data-cloud="share" data-url="' + esc(L.url) + '">Share</button><button class="ghost" data-cloud="copy" data-url="' + esc(L.url) + '">Copy</button></div></div>';
  }
  function renderPeople(g) {
    if (!C.enabled || !C.user || !g.ownerId) return '';
    var owner = g.ownerId === C.user.id, ids = Object.keys(g.people || {});
    var roleName = { owner: 'Owner', participant: 'Doing it', viewer: 'Watching' };
    var h = '<section class="card"><h2>People in this deadline</h2><ul class="list">' + ids.map(function (u) {
      var p = g.people[u];
      return '<li class="person"><span>' + esc(nameOf(u)) + ' <span class="muted small">' + (roleName[p.role] || '') + '</span></span>' +
        (owner && u !== C.user.id ? '<button class="link danger" data-cloud="remove" data-g="' + g.id + '" data-u="' + u + '">Remove</button>' : '') + '</li>';
    }).join('') + '</ul>';
    if (owner) {
      h += C.invites.filter(function (i) { return i.deadline_id === g.id; }).map(inviteRow).join('') + inviteLinkBox(g.id) +
        '<div class="btns"><button class="ghost" data-cloud="invite" data-g="' + g.id + '" data-role="participant">Invite: do it with me</button><button class="ghost" data-cloud="invite" data-g="' + g.id + '" data-role="viewer">Invite: just watch</button></div>';
    } else if (g.role === 'account') {
      h += '<p class="muted small">You can see this because ' + esc(nameOf(g.ownerId)) + ' shared their account with you.</p><div class="btns"><button class="primary" data-cloud="join" data-g="' + g.id + '">Join in and do it too</button></div>';
    } else {
      h += '<div class="btns"><button class="link danger" data-cloud="leave" data-g="' + g.id + '">Leave this deadline</button></div>';
    }
    return h + '</section>';
  }

  // ---------- events ----------
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-cloud]'); if (!b || b.tagName === 'FORM') return;
    var a = b.getAttribute('data-cloud');
    if (a === 'mode') { C.auth.mode = b.getAttribute('data-mode'); C.auth.msg = ''; C.app.render(); }
    else if (a === 'local') { lsSet(LOCAL, '1'); C.app.render(); }
    else if (a === 'signin') { lsSet(LOCAL, null); C.app.render(); }
    else if (a === 'signout') signOut();
    else if (a === 'invite') createInvite(b.getAttribute('data-g'), b.getAttribute('data-role'));
    else if (a === 'cancel-invite') cancelInvite(b.getAttribute('data-code'));
    else if (a === 'copy') { var u = b.getAttribute('data-url'); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { C.app.toast('Link copied'); C.app.render(); }, function () { C.app.toast('Press and hold the link to copy it'); C.app.render(); }); }
    else if (a === 'share') { var url = b.getAttribute('data-url'); if (navigator.share) navigator.share({ title: 'Deadline', text: 'Join me on Deadline', url: url }).catch(function () {}); else b.parentNode.parentNode.querySelector('input').select(); }
    else if (a === 'remove') removeMember(b.getAttribute('data-g'), b.getAttribute('data-u'));
    else if (a === 'unshare') removeShare(b.getAttribute('data-o'), b.getAttribute('data-m'));
    else if (a === 'join') joinDeadline(b.getAttribute('data-g'));
    else if (a === 'leave') {
      if (b.getAttribute('data-armed') !== '1') { b.setAttribute('data-armed', '1'); b.textContent = 'Tap again to leave'; return; }
      var gid = b.getAttribute('data-g'); queue({ t: 'leave', id: gid }); C.app.replaceGoals(C.app.state().goals.filter(function (x) { return x.id !== gid; })); C.app.render();
    }
  });
  document.addEventListener('submit', function (e) {
    if (e.target.getAttribute('data-cloud') !== 'auth') return;
    e.preventDefault(); submitAuth(e.target);
  });

  window.DeadlineCloud = {
    init: init, queue: queue, pull: pull, needsAuth: needsAuth, renderAuth: renderAuth, renderAccount: renderAccount, renderPeople: renderPeople,
    toRow: toRow, nameOf: nameOf, uuid: uuid,
    get enabled() { return C.enabled; }, get user() { return C.user; }, get ready() { return C.ready; }
  };
})();
