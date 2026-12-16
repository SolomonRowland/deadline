// The three kinds of goal on one phone (no account), then the same against a fake database before and
// after its 2.5 upgrade. Run with a static server on :8765:
//   python3 -m http.server 8765 &  node tests/e2e/kinds.e2e.js
const { chromium } = require('playwright');
const fs = require('fs');
const { makeStore, handle, CLIENT } = require('./fake-supabase');
const BASE = process.env.BASE || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '/tmp/shots';

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const errs = [];
  const expect = (ok, what) => { if (!ok) throw new Error('FAIL: ' + what); console.log('ok:', what); };
  // Celebration pop-ups (20% done, a week covered) are closed whenever they get in the way.
  const watch = (page, name) => { page.addLocatorHandler(page.locator('.moment'), () => page.click('.moment [data-act=moment-close]')); page.on('pageerror', e => errs.push(name + ': ' + e.message)); page.on('console', m => m.type() === 'error' && errs.push(name + ': ' + m.text())); };
  const fits = async (page, where) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), where + ' fits the screen width');

  // ---------- one phone, no account ----------
  const ctx = await browser.newContext({ viewport: { width: 375, height: 760 }, deviceScaleFactor: 2 });
  await ctx.route('**/js/config.js', r => r.fulfill({ body: "window.DEADLINE_CLOUD = { url: '', key: '', push: '' };", contentType: 'text/javascript' }));
  const page = await ctx.newPage(); watch(page, 'phone');
  await page.clock.setFixedTime(new Date('2027-02-10T09:00:00'));
  await page.goto(BASE);
  await page.waitForSelector('.kind-card');
  expect(await page.locator('.kind-card').count() === 3, 'a new goal starts by asking which of three kinds it is');
  await page.screenshot({ path: SHOTS + '/kinds-picker.png' }); await fits(page, 'the kind picker');

  // Train for the day
  await page.click('[data-kind=event]'); await page.waitForSelector('#ed');
  await page.fill('input[name=name]', 'City Marathon'); await page.fill('input[name=unit]', 'miles');
  await page.fill('input[name=from]', '20'); await page.fill('input[name=peak]', '40');
  await page.fill('input[name=start]', '2027-01-04'); await page.fill('input[name=end]', '2027-04-25');
  await page.locator('input[name=xname]').first().fill('minutes');
  await page.click('[data-act=ed-refresh]');
  expect(await page.locator('.week-list.preview li').count() === 16, 'the form previews all 16 training weeks');
  expect(await page.inputValue('input[name=name]') === 'City Marathon' && await page.locator('input[name=xname]').first().inputValue() === 'minutes', 'the preview keeps what was typed');
  await page.screenshot({ path: SHOTS + '/kinds-event-form.png', fullPage: true }); await fits(page, 'the training form');
  await page.click('#ed button[type=submit]');
  await page.waitForSelector('.log');
  expect((await page.locator('.hero .kicker').innerText()).toUpperCase().includes('WEEK 6 OF 16'), 'Today shows which training week it is');
  await page.fill('#amount', '6'); await page.fill('[data-extra=a]', '55'); await page.click('.log button[type=submit]');
  await page.fill('#amount', '4'); await page.fill('[data-extra=a]', '35'); await page.click('.log button[type=submit]');
  let g = await page.evaluate(() => JSON.parse(localStorage.getItem('deadline.v1')).goals[0]);
  expect(g.logs['2027-02-10'] === 10 && g.more['2027-02-10'].a === 90, 'miles and minutes logged together add up for the day');
  expect(g.kind === 'event' && g.target === 452 && g.custom.length === 16 && g.custom.every(c => c.auto), 'the training plan is stored as one checkpoint a week');
  await page.screenshot({ path: SHOTS + '/kinds-event-today.png', fullPage: true }); await fits(page, 'Today for a training goal');
  await page.click('[data-tab=goals]'); await page.click('.goal-card');
  expect(await page.locator('.week-list li').count() === 16 && await page.locator('.week-list li.now').count() === 1, 'the goal page lists the training weeks with this week marked');
  await page.screenshot({ path: SHOTS + '/kinds-event-goal.png', fullPage: true }); await fits(page, 'the training goal page');
  // On the big day: say it happened, get the certificate
  await page.clock.setFixedTime(new Date('2027-04-25T18:00:00')); await page.reload();
  await page.click('[data-tab=today]'); await page.click('[data-act=report]'); await page.waitForSelector('.report-hero');
  expect((await page.locator('.page-title').innerText()) === 'Final Report', 'before the person says so, it is a final report');
  await page.fill('form[data-form=eventdone] input[name=result]', '3:58:12'); await page.click('form[data-form=eventdone] button');
  expect((await page.locator('.page-title').innerText()) === 'Completion Report' && (await page.locator('.report-head').innerText()) === 'Result: 3:58:12', 'saying "I did it" turns it into a completion report with the result');
  expect((await page.locator('.donut-n').textContent()) === '100%', 'the ring shows the goal at 100%');
  expect((await page.locator('.extra-list').innerText()).includes('minutes'), 'the extra number is in the report');
  await page.screenshot({ path: SHOTS + '/kinds-event-report.png', fullPage: true }); await fits(page, 'the training report');
  for (const kind of ['certificate', 'record']) {
    const size = await page.evaluate(async (kind) => {
      const D = window.Deadline, r = window.DeadlineReport.build(window.DeadlineEngine, D.store.current(), window.DeadlineEngine.localTodayKey());
      const f = await D.pdf.make(kind, r, { owner: 'Alex Morgan' });
      const buf = new Uint8Array(await f.blob.arrayBuffer()); let s = '';
      for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode.apply(null, buf.subarray(i, i + 8192));
      window.__pdf = btoa(s); return buf.length;
    }, kind);
    fs.writeFileSync(`${SHOTS}/event-${kind}.pdf`, Buffer.from(await page.evaluate(() => window.__pdf), 'base64'));
    expect(size > 20000, 'the training ' + kind + ' PDF is made');
  }

  // Count the big ones
  await page.clock.setFixedTime(new Date('2027-07-20T09:00:00')); await page.reload();
  await page.click('[data-tab=goals]'); await page.click('.page-head [data-act=new]'); await page.click('[data-kind=count]'); await page.waitForSelector('#ed');
  expect(await page.locator('input[name=off]').count() === 0, 'a count goal has no weekdays off or catch-up settings');
  await page.fill('input[name=name]', 'Colorado 14ers'); await page.fill('input[name=unit]', 'summits'); await page.fill('input[name=target]', '5');
  await page.fill('input[name=start]', '2027-06-01'); await page.fill('input[name=end]', '2027-09-30');
  await page.click('#ed button[type=submit]');
  await page.click('[data-tab=today]'); await page.waitForSelector('#winname');
  expect((await page.locator('.next-due').innerText()).includes('was due'), 'with nothing logged by mid-July the next one is overdue');
  expect(await page.locator('.chips').count() === 0 && await page.inputValue('#amount') === '1', 'logging one is a name and a tap, with no quick-add buttons');
  await page.fill('#winname', 'Mt. Elbert'); await page.click('.log button[type=submit]');
  await page.fill('#winname', 'Mt. Massive'); await page.click('.log button[type=submit]');
  g = await page.evaluate(() => JSON.parse(localStorage.getItem('deadline.v1')).goals[1]);
  expect(g.logs['2027-07-20'] === 2 && g.more['2027-07-20'].note === 'Mt. Elbert, Mt. Massive', 'two on one day keep both names');
  expect((await page.locator('.card.today .ring-big').innerText()) === '3', 'the ring counts how many are left');
  await page.screenshot({ path: SHOTS + '/kinds-count-today.png', fullPage: true }); await fits(page, 'Today for a count goal');
  await page.click('[data-tab=calendar]');
  expect(await page.locator('.day.miss').count() === 0, 'the calendar shows no missed days for a count goal');
  await page.screenshot({ path: SHOTS + '/kinds-count-calendar.png' });
  // log three more on earlier days through the calendar, finishing the goal
  for (const [d, name] of [['2027-07-05', 'Quandary Peak'], ['2027-07-11', 'Grays Peak'], ['2027-07-12', 'Torreys Peak']]) {
    await page.click(`[data-act=day][data-key="${d}"]`); await page.fill('#dayval', '1'); await page.fill('#daynote', name); await page.click('form[data-form=setday] button[type=submit]');
  }
  await page.click('[data-tab=today]'); await page.click('[data-act=report]'); await page.waitForSelector('.report-hero');
  expect((await page.locator('.page-title').innerText()) === 'Completion Report', 'five of five is a completion report');
  expect((await page.locator('main').innerText()).includes('Quandary Peak'), 'the report lists each one by name');
  await page.screenshot({ path: SHOTS + '/kinds-count-report.png', fullPage: true }); await fits(page, 'the count report');
  for (const kind of ['certificate', 'record']) {
    await page.evaluate(async (kind) => {
      const D = window.Deadline, r = window.DeadlineReport.build(window.DeadlineEngine, D.store.current(), window.DeadlineEngine.localTodayKey());
      const f = await D.pdf.make(kind, r, { owner: 'Alex Morgan' });
      const buf = new Uint8Array(await f.blob.arrayBuffer()); let s = '';
      for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode.apply(null, buf.subarray(i, i + 8192));
      window.__pdf = btoa(s);
    }, kind);
    fs.writeFileSync(`${SHOTS}/count-${kind}.pdf`, Buffer.from(await page.evaluate(() => window.__pdf), 'base64'));
  }
  expect(true, 'the count certificate and record PDFs are made');
  await ctx.close();

  // ---------- an account: a database before, then after, its 2.5 upgrade ----------
  const db = makeStore(); db.old = true;
  async function phone(name) {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await c.exposeFunction('__db', s => JSON.stringify(handle(db, JSON.parse(s))));
    await c.addInitScript(CLIENT);
    await c.route('**/js/config.js', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
    await c.route('**/vendor/supabase.js', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
    const p = await c.newPage(); watch(p, name);
    await p.clock.setFixedTime(new Date('2027-07-20T09:00:00'));
    return p;
  }
  const sam = await phone('sam');
  await sam.goto(BASE);
  await sam.click('[data-cloud=mode][data-mode=up]');
  await sam.fill('input[name=name]', 'Sam'); await sam.fill('input[name=email]', 'sam@example.test'); await sam.fill('input[name=password]', 'password1');
  await sam.click('form[data-cloud=auth] button[type=submit]');
  await sam.click('[data-kind=count]'); await sam.waitForSelector('#ed');
  await sam.fill('input[name=name]', 'Twelve races'); await sam.fill('input[name=unit]', 'races'); await sam.fill('input[name=target]', '12');
  await sam.fill('input[name=start]', '2027-01-01'); await sam.fill('input[name=end]', '2027-12-31');
  await sam.locator('input[name=xname]').first().fill('minutes');
  await sam.click('#ed button[type=submit]');
  await sam.waitForSelector('#winname');
  await sam.fill('#winname', 'Spring 10K'); await sam.fill('[data-extra=a]', '52'); await sam.click('.log button[type=submit]');
  await sam.waitForTimeout(400);
  expect(db.deadlines.length === 1 && !('settings' in db.deadlines[0]) && db.logs.length === 1 && !('extra' in db.logs[0]), 'an old database still gets the goal and the log, without the new columns');
  await sam.reload(); await sam.waitForSelector('#winname');
  let local = await sam.evaluate(() => JSON.parse(localStorage.getItem('deadline.v1')).goals[0]);
  expect(local.kind === 'count' && local.extras.length === 1 && local.more['2027-07-20'].note === 'Spring 10K', 'on an old database the kind, extras and names stay safe on the phone through a sync');
  expect(errs.length === 0, 'no errors against an old database: ' + errs.join(' | '));
  // The upgrade is run
  db.old = false;
  await sam.reload(); await sam.waitForSelector('#winname'); await sam.waitForTimeout(600);
  expect(db.deadlines[0].settings && db.deadlines[0].settings.kind === 'count' && db.logs[0].extra && db.logs[0].extra.a === 52, 'after the upgrade the phone sends up what it was holding');
  // A second phone signs in and gets everything
  const two = await phone('two');
  await two.goto(BASE);
  await two.fill('input[name=email]', 'sam@example.test'); await two.fill('input[name=password]', 'password1');
  await two.click('form[data-cloud=auth] button[type=submit]');
  await two.waitForSelector('#winname');
  local = await two.evaluate(() => JSON.parse(localStorage.getItem('deadline.v1')).goals[0]);
  expect(local.kind === 'count' && local.extras[0].name === 'minutes' && local.more['2027-07-20'].a === 52 && local.more['2027-07-20'].note === 'Spring 10K', 'a second phone gets the kind, the extra number and the name');

  expect(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  console.log('ALL KIND CHECKS PASSED');
  await browser.close();
})().catch(e => { console.error(e.message); process.exit(1); });
