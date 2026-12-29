// Most in One Go: each entry is remembered for the certificate, through the database and back.
// Run with a static server on :8765:  python3 -m http.server 8765 &  SHOTS=/tmp/shots node tests/e2e/onego.e2e.js
const { chromium } = require('playwright'), fs = require('fs');
const { makeStore, handle, CLIENT } = require('./fake-supabase');
const BASE = process.env.BASE || 'http://localhost:8765/', SHOTS = process.env.SHOTS || '/tmp/shots';
const expect = (ok, what) => { if (!ok) throw new Error('FAIL: ' + what); console.log('ok:', what); };

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const db = makeStore(), browser = await chromium.launch(), errs = [];
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.exposeFunction('__db', s => JSON.stringify(handle(db, JSON.parse(s)))); await ctx.addInitScript(CLIENT);
  for (const f of ['**/js/config.js', '**/vendor/supabase.js']) await ctx.route(f, r => r.fulfill({ body: '', contentType: 'text/javascript' }));
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.clock.setFixedTime(new Date('2026-12-28T18:30:00'));
  await p.goto(BASE); await p.click('[data-cloud=mode][data-mode=up]');
  await p.fill('input[name=name]', 'Sam Lee'); await p.fill('input[name=email]', 's@example.test'); await p.fill('input[name=password]', 'password1');
  await p.click('form[data-cloud=auth] button[type=submit]'); await p.click('[data-act=kind][data-kind=total]'); await p.waitForSelector('#ed');
  await p.fill('input[name=name]', '1,000 Push-Ups'); await p.fill('input[name=target]', '1000'); await p.fill('input[name=unit]', 'Push-Ups');
  await p.fill('input[name=start]', '2026-12-01'); await p.fill('input[name=end]', '2026-12-31');
  await p.selectOption('select[name=weekStart]', '1').catch(() => {});
  for (const r of await p.locator('#ed input[type=radio][name=catchUp]').all()) { await r.check(); break; }
  await p.click('#ed button[type=submit]'); await p.waitForSelector('.log');
  const id = db.deadlines[0].id, uid = db.users[0].id;
  // Earlier days, logged before single entries were recorded
  for (let d = 1; d < 28; d++) if (d % 6) db.logs.push({ deadline_id: id, user_id: uid, day: '2026-12-' + String(d).padStart(2, '0'), amount: 20 + d % 4 * 5, extra: null });
  await p.evaluate(() => window.Deadline.cloud.pull()); await p.waitForTimeout(300);
  const row = day => db.logs.find(l => l.day === day), top = day => (row(day).extra || {}).top;
  const log = async n => { await p.fill('#amount', String(n)); await p.click('.log button[type=submit]'); await p.waitForTimeout(150);
    const said = await p.evaluate(() => { const m = document.querySelector('#moment'), t = m.innerText; const c = m.querySelector('button[data-act=moment-close]'); if (c) c.click(); return t; });
    return said.replace(/\s+/g, ' '); };
  const isRecord = t => /new (single set )?record/i.test(t);

  expect(!isRecord(await log(10)), 'the first set on a goal has nothing to beat, so no New Record');
  await log(10); expect(!isRecord(await log(10)), 'nor does the rest of that first day');
  expect(row('2026-12-28').amount === 30 && top('2026-12-28') === 10, 'three sets of 10 are 30 for the day and 10 in one go');
  await log(42); expect(top('2026-12-28') === 42, 'a set of 42 becomes the most in one go');
  await log(75); await p.click('[data-act=undo]'); await p.waitForTimeout(150);
  expect(row('2026-12-28').amount === 72 && top('2026-12-28') === 42, 'undoing a set takes its record back too');
  expect(!/one go|single set/i.test((await p.innerText('main.view')).replace(/VERSION[\s\S]*?(?=DAY \d)/i, '')), 'nothing about it on Today');

  await p.click('[data-tab=calendar]'); await p.click('[data-act=day][data-key="2026-12-16"]'); await p.waitForSelector('#daytop'); await p.waitForTimeout(350);
  await p.screenshot({ path: SHOTS + '/onego-day.png' });
  const had = row('2026-12-16').amount; await p.fill('#daytop', '500'); await p.click('[data-form=setday] button[type=submit]'); await p.waitForTimeout(200);
  expect(top('2026-12-16') === had, 'an old day can be filled in, but never above that day\'s total');
  await p.click('[data-act=day][data-key="2026-12-16"]'); await p.fill('#daytop', '15'); await p.click('[data-form=setday] button[type=submit]'); await p.waitForTimeout(200);
  expect(top('2026-12-16') === 15, 'and corrected afterwards');
  await p.reload(); await p.waitForSelector('.log'); await p.waitForTimeout(400);
  // The next day: matching the best says nothing, beating it does, and beating it again does again
  await p.clock.setFixedTime(new Date('2026-12-29T18:30:00')); await p.reload(); await p.waitForSelector('.log'); await p.waitForTimeout(400);
  expect(!isRecord(await log(42)), 'matching the best is not a record');
  await p.fill('#amount', '43'); await p.click('.log button[type=submit]'); await p.waitForSelector('.moment'); await p.waitForTimeout(350);
  const pop = (await p.innerText('.moment')).replace(/\s+/g, ' ');
  expect(/New Single Set Record 43 Push-Ups Your last best was 42 on Dec 28\./i.test(pop), 'one more than the best: ' + pop);
  await p.screenshot({ path: SHOTS + '/onego-record-pop.png' }); await p.click('.moment button[data-act=moment-close]');
  const next = await log(62); expect(isRecord(next) && /62/.test(next) && /43/.test(next), 'beating it again the same day: ' + next);
  for (let left; (left = 1000 - db.logs.reduce((n, l) => n + l.amount, 0)) > 0;) await log(Math.min(left, 40));
  await p.waitForTimeout(300); expect(top('2026-12-29') === 62, 'the record is still 62 at the finish');
  await p.evaluate(() => { const c = document.querySelector('[data-act=moment-close]'); c && c.click(); });
  await p.click('[data-act=report]'); await p.waitForTimeout(300);
  expect(/single set record/i.test(await p.innerText('main.view')), 'the report shows it once the goal is done');
  await p.screenshot({ path: SHOTS + '/onego-report.png', fullPage: true });
  for (const kind of ['certificate', 'record']) {
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click('[data-act=pdf][data-kind=' + kind + ']')]);
    await d.saveAs(SHOTS + '/onego-' + kind + '.pdf'); await p.waitForTimeout(300);
  }
  expect(!errs.length, 'no page errors ' + errs.join(' | '));
  await browser.close(); console.log('ALL ONE GO CHECKS PASSED');
})().catch(e => { console.error(e); process.exit(1); });
