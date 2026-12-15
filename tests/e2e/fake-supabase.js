// A tiny in-memory stand-in for the Supabase client, for browser tests of the sharing flow.
// The browser side (CLIENT) forwards every call to Node (handle), where one shared store lives,
// so two browser contexts act like two phones on one database. Access rules are a simplified copy
// of supabase/schema.sql; the real rules are tested against Postgres in tests/sql.
const crypto = require('crypto');

function makeStore() {
  return { users: [], profiles: [], deadlines: [], members: [], logs: [], invites: [], account_shares: [] };
}

function visibleDeadline(db, uid, id) {
  const d = db.deadlines.find(x => x.id === id);
  if (!d) return false;
  return db.members.some(m => m.deadline_id === id && m.user_id === uid) ||
    db.account_shares.some(s => s.owner_id === d.owner_id && s.member_id === uid);
}
function canLog(db, uid, id) { return db.members.some(m => m.deadline_id === id && m.user_id === uid && m.role !== 'viewer'); }

function handle(db, req) {
  const uid = req.uid;
  if (req.kind === 'auth') {
    if (req.op === 'signUp') {
      if (db.users.some(u => u.email === req.email)) return { error: { message: 'User already registered' } };
      const u = { id: crypto.randomUUID(), email: req.email, password: req.password };
      db.users.push(u); db.profiles.push({ id: u.id, email: u.email, name: req.name || u.email.split('@')[0] });
      return { data: { user: { id: u.id, email: u.email }, session: { user: { id: u.id, email: u.email } } } };
    }
    if (req.op === 'signIn') {
      const u = db.users.find(x => x.email === req.email && x.password === req.password);
      return u ? { data: { user: { id: u.id, email: u.email }, session: { user: { id: u.id, email: u.email } } } } : { error: { message: 'Invalid login credentials' } };
    }
  }
  if (req.kind === 'rpc') {
    const a = req.args;
    if (req.fn === 'invite_info') {
      const i = db.invites.find(x => x.code === a.p_code); if (!i) return { data: null };
      const p = db.profiles.find(x => x.id === i.owner_id), d = db.deadlines.find(x => x.id === i.deadline_id);
      return { data: { owner: p && p.name, deadline: d && d.name, role: i.role, account: !i.deadline_id, expired: false } };
    }
    if (req.fn === 'accept_invite') {
      const i = db.invites.find(x => x.code === a.p_code);
      if (!i) return { error: { message: 'That invite link was already used or cancelled.' } };
      if (i.owner_id === uid) return { error: { message: 'That\'s your own invite link.' } };
      if (!i.deadline_id) db.account_shares.push({ owner_id: i.owner_id, member_id: uid, created_at: new Date().toISOString() });
      else if (!db.members.some(m => m.deadline_id === i.deadline_id && m.user_id === uid)) db.members.push({ deadline_id: i.deadline_id, user_id: uid, role: i.role, rest_days: {}, joined_at: new Date().toISOString() });
      db.invites = db.invites.filter(x => x !== i);
      return { data: { deadline_id: i.deadline_id, owner_id: i.owner_id, role: i.role } };
    }
    if (req.fn === 'delete_account') {
      if (db.noDelete) return { error: { code: 'PGRST202', message: 'Could not find the function public.delete_account without parameters in the schema cache' } };
      if (!uid) return { error: { message: 'Sign in first.' } };
      const mine = db.deadlines.filter(d => d.owner_id === uid).map(d => d.id);
      db.users = db.users.filter(u => u.id !== uid); db.profiles = db.profiles.filter(x => x.id !== uid);
      db.deadlines = db.deadlines.filter(d => d.owner_id !== uid);
      db.members = db.members.filter(m => m.user_id !== uid && !mine.includes(m.deadline_id));
      db.logs = db.logs.filter(l => l.user_id !== uid && !mine.includes(l.deadline_id));
      db.invites = db.invites.filter(i => i.owner_id !== uid);
      db.account_shares = db.account_shares.filter(a => a.owner_id !== uid && a.member_id !== uid);
      return { data: null };
    }
    if (req.fn === 'join_deadline') {
      if (!visibleDeadline(db, uid, a.p_deadline)) return { error: { message: 'No access' } };
      const m = db.members.find(x => x.deadline_id === a.p_deadline && x.user_id === uid);
      if (m) { if (m.role !== 'owner') m.role = 'participant'; } else db.members.push({ deadline_id: a.p_deadline, user_id: uid, role: 'participant', rest_days: {}, joined_at: new Date().toISOString() });
      return { data: null };
    }
  }
  const t = req.table, f = req.filters || {};
  const match = r => Object.keys(f).every(k => String(r[k]) === String(f[k]));
  const vis = {
    deadlines: r => visibleDeadline(db, uid, r.id),
    members: r => visibleDeadline(db, uid, r.deadline_id),
    logs: r => visibleDeadline(db, uid, r.deadline_id),
    invites: r => r.owner_id === uid,
    account_shares: r => r.owner_id === uid || r.member_id === uid,
    profiles: () => true
  }[t];
  // db.old acts like a database that hasn't had the 2.5 upgrade: no settings or extra columns.
  const newCol = p => db.old && [].concat(p || []).some(r => r && ('settings' in r || 'extra' in r));
  if (db.old && req.op === 'select' && /\b(settings|extra)\b/.test(req.cols || '')) return { error: { message: 'column does not exist' } };
  if ((req.op === 'insert' || req.op === 'upsert') && newCol(req.payload)) return { error: { message: "Could not find the 'settings' column" } };
  if (req.op === 'select') {
    const rows = db[t].filter(vis).filter(match);
    const [a, b] = req.range || [0, 999];
    return { data: JSON.parse(JSON.stringify(rows.slice(a, b + 1))) };
  }
  if (req.op === 'insert' || req.op === 'upsert') {
    const rows = [].concat(req.payload).map(r => Object.assign({}, r));
    const out = [];
    for (const r of rows) {
      if (t === 'deadlines') {
        const ex = db.deadlines.find(x => x.id === r.id);
        if (ex) { if (ex.owner_id !== uid) return { error: { message: 'permission denied' } }; Object.assign(ex, r); out.push(ex); continue; }
        r.owner_id = uid; r.created_at = new Date().toISOString(); db.deadlines.push(r);
        db.members.push({ deadline_id: r.id, user_id: uid, role: 'owner', rest_days: {}, joined_at: r.created_at }); out.push(r); continue;
      }
      if (t === 'logs') {
        r.user_id = r.user_id || uid;
        if (r.user_id !== uid || !canLog(db, uid, r.deadline_id)) return { error: { message: 'new row violates row-level security policy' } };
        const ex = db.logs.find(x => x.deadline_id === r.deadline_id && x.user_id === r.user_id && x.day === r.day);
        if (ex) { ex.amount = r.amount; if ('extra' in r) ex.extra = r.extra; } else db.logs.push(r); out.push(r); continue;
      }
      if (t === 'invites') {
        if (r.deadline_id && !db.deadlines.some(d => d.id === r.deadline_id && d.owner_id === uid)) return { error: { message: 'permission denied' } };
        r.code = crypto.randomBytes(6).toString('hex'); r.owner_id = uid; r.created_at = new Date().toISOString(); r.expires_at = new Date(Date.now() + 14 * 864e5).toISOString();
        db.invites.push(r); out.push(r); continue;
      }
      db[t].push(r); out.push(r);
    }
    return { data: req.single ? out[0] : out };
  }
  if (req.op === 'update') {
    db[t].filter(vis).filter(match).forEach(r => {
      if (t === 'members' && r.user_id !== uid) return;
      Object.assign(r, req.payload);
    });
    return { data: null };
  }
  if (req.op === 'delete') {
    const kill = db[t].filter(vis).filter(match).filter(r => {
      if (t === 'members') return r.role !== 'owner' && (r.user_id === uid || db.deadlines.some(d => d.id === r.deadline_id && d.owner_id === uid));
      if (t === 'logs') return r.user_id === uid;
      if (t === 'deadlines') return r.owner_id === uid;
      return true;
    });
    db[t] = db[t].filter(r => !kill.includes(r));
    if (t === 'deadlines') { const ids = kill.map(r => r.id); db.members = db.members.filter(m => !ids.includes(m.deadline_id)); db.logs = db.logs.filter(m => !ids.includes(m.deadline_id)); }
    return { data: null };
  }
  return { error: { message: 'unsupported ' + JSON.stringify(req) } };
}

// Runs in the page.
const CLIENT = `
window.supabase = { createClient: function () {
  var KEY = 'fake.session', listeners = [];
  function sess() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  function call(req) { var s = sess(); req.uid = s && s.user.id; return window.__db(JSON.stringify(req)).then(JSON.parse); }
  function setSession(s) { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); listeners.forEach(function (f) { f(s ? 'SIGNED_IN' : 'SIGNED_OUT', s); }); }
  function Q(table) { this.req = { kind: 'table', table: table, op: 'select', filters: {} }; }
  Q.prototype.select = function (c) { if (this.req.op === 'select') this.req.cols = c || '*'; return this; };
  Q.prototype.insert = function (p) { this.req.op = 'insert'; this.req.payload = p; return this; };
  Q.prototype.upsert = function (p) { this.req.op = 'upsert'; this.req.payload = p; return this; };
  Q.prototype.update = function (p) { this.req.op = 'update'; this.req.payload = p; return this; };
  Q.prototype.delete = function () { this.req.op = 'delete'; return this; };
  Q.prototype.eq = function (k, v) { this.req.filters[k] = v; return this; };
  Q.prototype.match = function (o) { Object.assign(this.req.filters, o); return this; };
  Q.prototype.range = function (a, b) { this.req.range = [a, b]; return this; };
  Q.prototype.order = function () { return this; };
  Q.prototype.single = function () { this.req.single = true; return this; };
  Q.prototype.then = function (a, b) { return call(this.req).then(a, b); };
  return {
    from: function (t) { return new Q(t); },
    rpc: function (fn, args) { return call({ kind: 'rpc', fn: fn, args: args }); },
    channel: function () { var c = { on: function () { return c; }, subscribe: function () { return c; } }; return c; },
    auth: {
      getSession: function () { return Promise.resolve({ data: { session: sess() } }); },
      onAuthStateChange: function (f) { listeners.push(f); return { data: { subscription: { unsubscribe: function () {} } } }; },
      signUp: function (o) { return call({ kind: 'auth', op: 'signUp', email: o.email, password: o.password, name: o.options && o.options.data && o.options.data.name }).then(function (r) { if (r.data) setSession(r.data.session); return r; }); },
      signInWithPassword: function (o) { return call({ kind: 'auth', op: 'signIn', email: o.email, password: o.password }).then(function (r) { if (r.data) setSession(r.data.session); return r; }); },
      signOut: function () { setSession(null); return Promise.resolve({}); },
      resetPasswordForEmail: function () { return Promise.resolve({}); }
    }
  };
} };
window.DEADLINE_CLOUD = { url: 'https://fake.supabase.co', key: 'fake' };
`;

module.exports = { makeStore, handle, CLIENT };
