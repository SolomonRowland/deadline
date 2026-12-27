// Bad connections: no signal at opening, a set logged mid-sync, a server that's down, a sign-in that ran out,
// someone removed from the team, and a form open while the app syncs. Run with a static server on :8765:
//   python3 -m http.server 8765 &  node tests/e2e/sync.e2e.js
const { chromium } = require('playwright');
const { makeStore, handle, CLIENT } = require('./fake-supabase');
const BASE = process.env.BASE || 'http://localhost:8765/';
const expect = (ok, what) => { if (!ok) throw new Error('FAIL: ' + what); console.log('ok:', what); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const today = (() => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); })();
const year = +today.slice(0, 4);
const until = async (f, what, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await f()) return expect(true, what); expect(false, what); };

(async () => {
  const browser = await chromium.launch(), errs = [];

  // ---------- the real Supabase library, with a sign-in that needs renewing ----------
  async function real(answer) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx.route('**/js/config.js', r => r.fulfill({ body: "window.DEADLINE_CLOUD = { url: 'https://abc.supabase.co', key: 'sb_publishable_x', push: '' };", contentType: 'text/javascript' }));
    await ctx.route('https://abc.supabase.co/**', answer);
    await ctx.addInitScript(([today, year]) => {
      if (localStorage.getItem('seeded')) return;
      localStorage.setItem('seeded', '1');
      const u = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.test', aud: 'authenticated' };
      const jwt = [btoa('{"alg":"HS256","typ":"JWT"}'), btoa(JSON.stringify({ sub: u.id, exp: 1700000000 })), 'x'].join('.').replace(/=/g, '');
      localStorage.setItem('sb-abc-auth-token', JSON.stringify({ access_token: jwt, refresh_token: 'r', expires_at: 1700000000, expires_in: 3600, token_type: 'bearer', user: u }));
      const g = { id: '22222222-2222-4222-8222-222222222222', ownerId: u.id, role: 'owner', name: 'Offline Goal', unit: 'laps', target: 100000, start: year + '-01-01', end: (year + 1) + '-12-31', cadences: [], custom: [], offDays: [], logs: {}, restDays: {}, people: {} };
      g.people[u.id] = { role: 'owner', logs: {}, restDays: {} };
      localStorage.setItem('deadline.v1', JSON.stringify({ currentId: g.id, goals: [g] }));
      localStorage.setItem('deadline.cloud', JSON.stringify({ uid: u.id, goals: [g] }));
    }, [today, year]);
    const page = await ctx.newPage(); page.on('pageerror', e => errs.push(e.message));
    return page;
  }
  for (const [name, answer] of [['no connection', r => r.abort('internetdisconnected')], ['a connection that never answers', () => new Promise(() => {})]]) {
    const p = await real(answer), t = Date.now();
    await p.goto(BASE, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.log', { timeout: 3000 });
    expect(Date.now() - t < 3000, 'with ' + name + ' the goals show right away (' + (Date.now() - t) + ' ms)');
    await p.fill('#amount', '25'); await p.click('.log button'); await wait(1500);
    expect(await p.evaluate(() => JSON.parse(localStorage.getItem('deadline.outbox')).length) === 1, 'with ' + name + ' a logged set waits on the phone');
    expect(await p.locator('.log').count() === 1, 'with ' + name + ' it stays on Today');
    await p.context().close();
  }
  {
    const p = await real(r => r.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '{"code":"refresh_token_not_found","message":"Invalid Refresh Token: Refresh Token Not Found"}' }));
    await p.goto(BASE); await p.waitForSelector('form[data-cloud=auth]', { timeout: 10000 });
    expect(true, 'a sign-in that is no longer good goes to the sign-in page');
    await p.context().close();
  }

  // ---------- the fake database, with a line that can be slow or down ----------
  const db = makeStore(), line = { hold: null, down: false };
  async function phone() {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx.exposeFunction('__db', async s => {
      const req = JSON.parse(s);
      if (line.down && req.kind === 'table') return JSON.stringify({ error: { message: 'upstream unavailable' }, status: 503 });
      const out = JSON.stringify(handle(db, req));               // what the server held when it was asked
      if (line.hold && req.table === 'logs' && req.op === 'select') await line.hold;
      return out;
    });
    await ctx.addInitScript(CLIENT);
    for (const f of ['config', 'x']) await ctx.route(f === 'x' ? '**/vendor/supabase.js' : '**/js/config.js', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
    const page = await ctx.newPage(); page.on('pageerror', e => errs.push(e.message)); return page;
  }
  async function join(p, name) {
    await p.goto(BASE); await p.click('[data-cloud=mode][data-mode=up]');
    await p.fill('input[name=name]', name); await p.fill('input[name=email]', name + '@example.test'); await p.fill('input[name=password]', 'password1');
    await p.click('form[data-cloud=auth] button[type=submit]'); await p.waitForSelector('[data-act=kind]');
    return db.users.find(u => u.email === name + '@example.test').id;
  }
  const signIn = async (p, name) => { await p.fill('input[name=email]', name + '@example.test'); await p.fill('input[name=password]', 'password1'); await p.click('form[data-cloud=auth] button[type=submit]'); };
  const pull = p => p.evaluate(() => { window.Deadline.cloud.pull(); });
  const logged = uid => { const l = db.logs.find(x => x.user_id === uid && x.day === today); return l ? l.amount : 0; };

  const sam = await phone(), samId = await join(sam, 'sam');
  // First goal: ticks stay put while the app syncs behind the form
  await sam.click('[data-act=kind][data-kind=total]'); await sam.waitForSelector('#ed');
  await sam.fill('input[name=name]', 'Laps');
  const box = sam.locator('#ed input[type=checkbox][name=cad][value=quarterly]').first(), was = await box.isChecked();
  await box.evaluate(b => b.click()); await pull(sam); await wait(400);
  expect(await box.isChecked() === !was && await sam.inputValue('input[name=name]') === 'Laps', 'a sync does not clear the first goal form');
  await sam.fill('input[name=target]', '100000'); await sam.fill('input[name=unit]', 'laps');
  await sam.fill('input[name=start]', year + '-01-01'); await sam.fill('input[name=end]', (year + 1) + '-12-31');
  await sam.click('#ed button[type=submit]'); await sam.waitForSelector('.log');
  await until(() => db.deadlines.length === 1, 'the goal reaches the server');
  const id = db.deadlines[0].id, log = async n => { await sam.fill('#amount', String(n)); await sam.click('.log button'); };

  // A set logged while a sync is on its way back
  await wait(300); let go; line.hold = new Promise(r => { go = r; });
  await pull(sam); await wait(150); await log(20);
  await until(() => logged(samId) === 20, 'the first set reaches the server during a sync');
  go(); line.hold = null; await wait(300); await log(30);
  await until(() => logged(samId) === 50, 'the next set adds to it instead of replacing it');

  // The server is down
  line.down = true; await log(10); await wait(500);
  expect(logged(samId) === 50 && await sam.evaluate(() => JSON.parse(localStorage.getItem('deadline.outbox')).length) === 1, 'with the server down the set waits on the phone');
  line.down = false; await sam.evaluate(() => window.dispatchEvent(new Event('online')));
  await until(() => logged(samId) === 60, 'and goes up when it is back');

  // Signed out with something unsent: it waits for the same person
  line.down = true; await log(5); await wait(300);
  await sam.evaluate(() => { localStorage.removeItem('fake.session'); }); await sam.reload();
  await sam.waitForSelector('form[data-cloud=auth]'); line.down = false;
  const jo = await join(sam, 'jo').catch(async e => { throw e; });
  await wait(300); expect(!db.logs.some(l => l.user_id === jo), 'someone else signing in on this phone does not get the unsent set');
  await sam.evaluate(() => { localStorage.removeItem('fake.session'); }); await sam.reload(); await sam.waitForSelector('form[data-cloud=auth]');
  if (await sam.locator('input[name=name]').count()) await sam.click('[data-cloud=mode][data-mode=in]');
  await signIn(sam, 'sam'); await until(() => logged(samId) === 65, 'it goes up when they sign back in');

  // More than a thousand days of logs come in key order; someone who left stays off the team
  db.members.push({ deadline_id: id, user_id: jo, role: 'participant', rest_days: {}, joined_at: new Date().toISOString() });
  db.logs.push({ deadline_id: id, user_id: jo, day: today, amount: 7 });
  await pull(sam); await wait(400); await sam.click('[data-tab=goals]');
  if (!await sam.locator('[data-page=people]').count()) await sam.click('[data-act=open-goal]');
  await sam.click('[data-page=people]');
  const kick = sam.locator('[data-cloud=remove]'); await kick.waitFor();
  await kick.click(); await wait(300);
  expect(db.members.length === 2 && await kick.innerText() === 'Tap Again', 'Remove asks for a second tap');
  await kick.click(); await until(() => db.members.length === 1, 'the second tap removes them');
  await pull(sam); await wait(400);
  expect(!/\bjo\b/.test(await sam.innerText('#app')), 'and their old days do not put them back on the team');

  // ---------- weak signal: the app itself opens from the saved copy ----------
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), p = await ctx.newPage();
  await p.goto(BASE); await p.evaluate(() => navigator.serviceWorker.ready); await wait(800);
  await ctx.route('**/*', () => new Promise(() => {}));   // every request from here on hangs
  const t = Date.now(); await p.reload({ waitUntil: 'domcontentloaded', timeout: 15000 }); await p.waitForFunction(() => document.querySelector('#app').innerText.length > 40, null, { timeout: 15000 });
  expect(Date.now() - t < 6000, 'on a signal too weak to load anything the app still opens (' + (Date.now() - t) + ' ms)');

  expect(!errs.length, 'no page errors ' + errs.join(' | '));
  await browser.close(); console.log('ALL SYNC CHECKS PASSED');
})().catch(e => { console.error(e); process.exit(1); });
