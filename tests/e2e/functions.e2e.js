// Runs the two built server functions in Deno against a fake Supabase and a fake push service.
//   npx deno --version   (first time downloads Deno)
//   node tests/e2e/functions.e2e.js
// Needs web-push for the keys: NODE_PATH=<dir with web-push installed>.
const http = require('http');
const https = require('https');
const { execFileSync } = require('child_process');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const webpush = require('web-push');

const vapid = webpush.generateVAPIDKeys();
const b64u = (b) => Buffer.from(b).toString('base64url');
const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
const keys = { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(crypto.randomBytes(16)) };
const expect = (ok, what) => { if (!ok) throw new Error('FAIL: ' + what); console.log('ok:', what); };

// A morning time one minute ago in Chicago, so a message is always due when the test runs.
const chicago = new Date(Date.now() - 60000).toLocaleTimeString('en-GB', { timeZone: 'America/Chicago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dueNow = { morning: chicago, evening: null, weekly: null };
const PORT = 54390, PUSH_PORT = 54392, FN_PORT = 8000;   // Deno.serve's default port
const pushes = [], patches = [];
const tables = {
  push_subscriptions: [
    { endpoint: `https://localhost:${PUSH_PORT}/push/sam`, user_id: 'sam', ...keys, time_zone: 'America/Chicago', prefs: dueNow, last_sent: {} },
    { endpoint: `https://localhost:${PUSH_PORT}/push/alex`, user_id: 'alex', ...keys, time_zone: 'America/Chicago', prefs: { morning: null, evening: null, weekly: null, checkpoints: false }, last_sent: {} }
  ],
  members: [{ deadline_id: 'd1', user_id: 'sam', role: 'owner', rest_days: {} }, { deadline_id: 'd1', user_id: 'alex', role: 'participant', rest_days: {} }],
  deadlines: [{ id: 'd1', name: '100K', unit: 'push-ups', target: 100000, start_date: '2020-01-01', end_date: '2099-12-31', cadences: [{ type: 'weekly' }], week_start: 1, custom: [], off_days: [], catch_up: 'spread' }],
  logs: [{ deadline_id: 'd1', user_id: 'alex', day: '2020-01-01', amount: 450, updated_at: '2020-01-01T12:00:00Z' },
    // Alex finished a workout 20 minutes ago.
    { deadline_id: 'd1', user_id: 'alex', day: new Date(Date.now() - 20 * 60000).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }), amount: 100, updated_at: new Date(Date.now() - 20 * 60000).toISOString() }],
  profiles: [{ id: 'alex', name: 'Alex', email: 'alex@example.test' }]
};
// Just enough PostgREST: eq. and in. filters on GET, PATCH and DELETE.
function filtered(table, params) {
  return tables[table].filter((row) => [...params].every(([k, v]) => {
    if (['select', 'order', 'limit', 'offset'].includes(k)) return true;
    if (v.startsWith('eq.')) return String(row[k]) === v.slice(3);
    if (v.startsWith('gte.')) return String(row[k]) >= v.slice(4);
    if (v.startsWith('in.')) return v.slice(4, -1).split(',').map((x) => x.replace(/"/g, '')).includes(String(row[k]));
    return true;
  }));
}
// Push services are https only, so the fake one uses a throwaway certificate.
const certDir = require('fs').mkdtempSync(os.tmpdir() + '/push-cert-');
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-keyout', certDir + '/k.pem', '-out', certDir + '/c.pem'], { stdio: 'ignore' });
const pushServer = https.createServer({ key: require('fs').readFileSync(certDir + '/k.pem'), cert: require('fs').readFileSync(certDir + '/c.pem') }, (req, res) => {
  let body = Buffer.alloc(0);
  req.on('data', (c) => (body = Buffer.concat([body, c])));
  req.on('end', () => { pushes.push({ who: req.url.split('/').pop(), headers: req.headers, size: body.length }); res.writeHead(201); res.end(); });
});
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/push/')) { pushes.push({ who: url.pathname.slice(6), headers: req.headers, size: body.length }); res.writeHead(201); return res.end(); }
    if (url.pathname === '/auth/v1/user') {
      const ok = req.headers.authorization === 'Bearer alex-token';
      res.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(ok ? { id: 'alex', aud: 'authenticated' } : { msg: 'bad jwt' }));
    }
    const m = /^\/rest\/v1\/(\w+)$/.exec(url.pathname);
    if (!m) { res.writeHead(404); return res.end(); }
    const rows = filtered(m[1], url.searchParams);
    if (req.method === 'PATCH') { patches.push({ table: m[1], rows: rows.length, body: JSON.parse(body) }); rows.forEach((r) => Object.assign(r, JSON.parse(body))); }
    if (req.method === 'DELETE') tables[m[1]] = tables[m[1]].filter((r) => !rows.includes(r));
    const single = (req.headers.accept || '').includes('vnd.pgrst.object');
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Range': `0-${Math.max(0, rows.length - 1)}/${rows.length}` });
    res.end(JSON.stringify(single ? rows[0] || null : rows));
  });
});

function runFunction(name) {
  const env = { ...process.env, SUPABASE_URL: `http://localhost:${PORT}`, SUPABASE_SERVICE_ROLE_KEY: 'service', CRON_SECRET: 'cron-secret',
    VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: 'mailto:test@example.test', DENO_CERT: certDir + '/c.pem', NODE_EXTRA_CA_CERTS: certDir + '/c.pem' };
  const child = spawn('npx', ['-y', 'deno', 'run', '-A', '--node-modules-dir=none', `${__dirname}/../../supabase/functions/${name}/index.ts`], { env, detached: true });
  let log = '';
  child.stdout.on('data', (d) => (log += d)); child.stderr.on('data', (d) => (log += d));
  return { child, log: () => log };
}
async function waitUp() {
  for (let i = 0; i < 240; i++) {
    try { await fetch(`http://localhost:${FN_PORT}/`, { method: 'OPTIONS' }); return; } catch (e) { await new Promise((r) => setTimeout(r, 500)); }
  }
  throw new Error('function did not start');
}

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  await new Promise((r) => pushServer.listen(PUSH_PORT, r));
  // Morning job: the clock in Chicago decides what's due, so allow for any hour.
  let fn = runFunction('notify');
  try {
    await waitUp();
    const denied = await fetch(`http://localhost:${FN_PORT}/`, { method: 'POST' });
    expect(denied.status === 401, 'notify refuses calls without the schedule secret');
    const r = await fetch(`http://localhost:${FN_PORT}/`, { method: 'POST', headers: { 'x-cron-secret': 'cron-secret' } });
    const report = await r.json();
    expect(r.status === 200 && report.phones === 2, 'notify runs: ' + JSON.stringify(report));
    if (report.failed) console.log(fn.log());
    expect(report.failed === 0, 'no push failed');
    expect(report.sent === 2 && pushes.every((x) => x.who === 'sam'), 'the teammate gets a morning number and one alert for the workout');
    const again = await (await fetch(`http://localhost:${FN_PORT}/`, { method: 'POST', headers: { 'x-cron-secret': 'cron-secret' } })).json();
    expect(again.sent === 0, 'and nothing again on the next run');
    {
      const p = pushes[0];
      expect(p.headers['content-encoding'] === 'aes128gcm' && /^vapid t=/.test(p.headers.authorization) && p.size > 0, 'push is encrypted and signed');
      expect(patches.some((x) => x.table === 'push_subscriptions'), 'what was sent is remembered');
    }
  } finally { try { process.kill(-fn.child.pid); } catch (e) { /* already gone */ } await new Promise((r) => setTimeout(r, 1500)); }
  

  // Team ping: retired, but older app versions still call it.
  pushes.length = 0;
  fn = runFunction('team-ping');
  try {
    await waitUp();
    const r = await fetch(`http://localhost:${FN_PORT}/`, { method: 'POST', headers: { Authorization: 'Bearer alex-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ deadline_id: 'd1', amount: 450, day: '2020-01-01' }) });
    expect(r.status === 200 && (await r.json()).sent === 0 && pushes.length === 0, 'the old per-set alert answers but sends nothing');
  } finally { try { process.kill(-fn.child.pid); } catch (e) { /* already gone */ } await new Promise((r) => setTimeout(r, 1500)); }
  server.close(); pushServer.close();
  console.log('ALL FUNCTION CHECKS PASSED');
  process.exit(0);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
