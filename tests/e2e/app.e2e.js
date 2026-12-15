// One phone, no account: walks through every screen in all three looks and fails on any page error.
// Run with a static server on :8765:
//   python3 -m http.server 8765 &  node tests/e2e/app.e2e.js
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '/tmp/shots';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => m.type() === 'error' && errs.push(m.text()));
  const expect = (ok, what) => { if (!ok) throw new Error('FAIL: ' + what); console.log('ok:', what); };
  const text = sel => page.locator(sel).first().innerText();
  const shot = name => page.screenshot({ path: `${SHOTS}/${name}.png` });
  const noOverflow = async where => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), where + ' fits the screen width');

  await page.clock.setFixedTime(new Date('2027-01-06T09:00:00'));
  await page.goto(BASE);

  // A new deadline form is completely blank
  await page.waitForSelector('#ed');
  const blank = await page.evaluate(() => [...document.querySelectorAll('#ed input, #ed select')].every(el =>
    el.type === 'checkbox' || el.type === 'radio' ? !el.checked : el.value === '' && !el.placeholder));
  expect(blank, 'new deadline form starts blank with no suggestions');
  await page.click('#ed button[type=submit]');
  await page.fill('input[name=name]', '100K push-ups'); await page.fill('input[name=target]', '0');
  await page.fill('input[name=start]', '2027-01-01'); await page.fill('input[name=end]', '2026-12-31');
  await page.click('#ed button[type=submit]');
  expect((await text('#ed-err')).includes('above zero'), 'form rejects a zero total');
  await page.fill('input[name=target]', '100000'); await page.click('#ed button[type=submit]');
  expect((await text('#ed-err')).includes('on or after'), 'form rejects a deadline before the start');
  await page.fill('input[name=end]', '2027-12-31'); await page.fill('input[name=unit]', 'push-ups');
  await page.check('input[name=cad][value=weekly]'); await page.check('input[name=cad][value=quarterly]');
  await page.click('[data-act=custom-add]');
  await page.fill('input[name=cdate]', '2027-06-30'); await page.fill('input[name=ctarget]', '60000'); await page.fill('input[name=clabel]', 'Summer');
  await shot('a1-form'); await noOverflow('Deadline form');
  await page.click('#ed button[type=submit]');
  await page.waitForSelector('.log');

  // Earlier days: some hit, one short, two days off ahead
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('deadline.v1')), g = s.goals[0];
    g.logs = { '2027-01-01': 400, '2027-01-02': 400, '2027-01-03': 380, '2027-01-04': 25, '2027-01-05': 400 };
    g.restDays = { '2027-01-09': true, '2027-01-10': true };
    localStorage.setItem('deadline.v1', JSON.stringify(s));
  });
  await page.reload(); await page.waitForSelector('.log');
  expect((await text('.kicker')).toLowerCase().includes('day 6 of 365'), 'Today shows the day number');
  expect((await text('.big')) === '1,605', 'running total adds up');

  // Logging, typing survives a redraw, undo
  await page.fill('#amount', '12');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(await page.inputValue('#amount') === '12', 'a half-typed number survives a background redraw');
  await page.click('.log button');
  expect((await text('.big')) === '1,617', 'Add logs to today');
  expect(await page.inputValue('#amount') === '', 'the box clears after adding');
  await page.click('[data-act=undo]');
  expect((await text('.big')) === '1,605', 'Undo takes it back');
  await page.click('[data-act=quick][data-n="100"]');
  expect((await text('.big')) === '1,705', 'quick button adds 100');
  await page.waitForTimeout(600); await shot('a2-today'); await noOverflow('Today');
  await page.evaluate(() => window.scrollTo(0, 800)); await page.waitForTimeout(200); await shot('a3-today-lower');

  // Sub-deadline sheet, long period is trimmed
  await page.click('.period >> nth=0'); await page.waitForSelector('.sheet');
  expect(await page.locator('.day-rows li').count() === 7, 'week sheet lists its seven days');
  await shot('a4-week-sheet');
  await page.keyboard.press('Escape');
  await page.click('.period:has-text("Deadline")'); await page.waitForSelector('.sheet');
  expect(await page.locator('.day-rows li').count() <= 14, 'year-long sheet shows only the days around today');
  await page.click('.sheet [data-act=close]');

  // Day off today and back
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('.today [data-act=rest-toggle]');
  expect((await text('.ring-big')) === 'Rest', 'Take today off');
  await page.click('.today [data-act=rest-toggle]');

  // Calendar
  await page.click('[data-tab=calendar]'); await page.waitForSelector('.cal-grid');
  expect(await page.locator('.day.met').count() >= 3 && await page.locator('.day.miss, .day.part').count() >= 1, 'Calendar colours hit and missed days');
  expect(await page.locator('[data-act=cal][data-step="-1"]').isDisabled(), 'Calendar cannot go before the start month');
  await shot('a5-calendar'); await noOverflow('Calendar');
  await page.click('.day[data-key="2027-01-04"]'); await page.waitForSelector('#dayval');
  await page.fill('#dayval', '450'); await page.click('form[data-form=setday] button');
  expect(await page.locator('.day[data-key="2027-01-04"].met').count() === 1, 'fixing a past day updates the calendar');
  await page.click('[data-act=cal][data-step="1"]');
  expect((await text('.cal-head h2')).toLowerCase().includes('february'), 'next month');

  // Plan
  await page.click('[data-tab=plan]'); await page.waitForSelector('.offform');
  await page.fill('.offform input[name=from]', '2027-01-12'); await page.fill('.offform input[name=to]', '2027-01-13');
  await page.click('.offform button[value=off]');
  expect((await text('#toast')).includes('Took off 2 days'), 'Plan takes a range of days off');
  await shot('a6-plan'); await noOverflow('Plan');

  // Switch-deadline sheet
  await page.click('[data-act=switch]'); await page.waitForSelector('.sheet');
  expect(await page.locator('.sheet [data-act=pick]').count() === 1, 'header opens the deadline switcher');
  await shot('a7-switch'); await page.click('.sheet [data-act=close]');

  // Settings and each page
  await page.click('[data-tab=settings]'); await page.waitForSelector('.set-row');
  await shot('a8-settings'); await noOverflow('Settings');
  for (const name of ['deadlines', 'people', 'reminders', 'account', 'backup', 'about']) {
    await page.click(`[data-page=${name}]`); await page.waitForSelector('.page-head');
    await shot('a9-' + name); await noOverflow('Settings ' + name);
    if (name === 'reminders') {
      await page.click('[data-act=rem-add]');
      expect(await page.locator('.rem input').count() === 1, 'adds a reminder time');
      await page.fill('.rem input', '06:30');
      const ics = await page.evaluate(() => Deadline.reminders.calendarFile(Deadline.store.current()));
      expect(/DTSTART:20270106T063000/.test(ics) && /UNTIL=20271231T235959/.test(ics), 'calendar file uses the time and ends on the deadline');
    }
    await page.click('[data-act=back]');
  }
  // Help Center: every guide opens
  await page.click('[data-page=help]');
  const guides = await page.locator('[data-act=guide]').count();
  await shot('a10-help');
  for (let i = 0; i < guides; i++) {
    await page.click(`[data-act=guide] >> nth=${i}`); await page.waitForSelector('.guide ol li');
    if (i === 3) await shot('a11-guide');
    await page.click('[data-act=back]');
  }
  expect(guides >= 10, guides + ' help guides open');
  await page.click('[data-act=back]');

  // Appearance: three looks, remembered after reload
  await page.click('[data-page=appearance]');
  for (const [id, bg] of [['dim', 'rgb(34, 36, 43)'], ['light', 'rgb(255, 255, 255)'], ['black', 'rgb(6, 6, 8)']]) {
    await page.click(`[data-act=theme][data-id=${id}]`);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor) === bg, id + ' look applies');
    await shot('b-' + id + '-appearance');
    await page.click('[data-tab=today]'); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(500); await shot('b-' + id + '-today');
    await page.click('[data-tab=calendar]'); await shot('b-' + id + '-calendar');
    await page.click('[data-tab=settings]'); await shot('b-' + id + '-settings');
    await page.click('[data-page=appearance]');
  }
  await page.click('[data-act=theme][data-id=light]'); await page.reload(); await page.waitForSelector('.log');
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'light', 'the look is remembered');
  await page.evaluate(() => Deadline.store.setTheme('black'));

  // Edit keeps logs; second deadline; delete
  await page.click('[data-tab=settings]'); await page.click('[data-page=edit]'); await page.waitForSelector('#ed');
  expect((await text('.editor h1')).toLowerCase() === 'edit deadline', 'editing says Edit deadline');
  expect(await page.inputValue('input[name=clabel]') === 'Summer', 'custom checkpoint is kept');
  await page.fill('input[name=name]', '100K in 2027'); await page.click('#ed button[type=submit]'); await page.waitForSelector('.log');
  expect((await text('.goal-name')).includes('100K in 2027') && (await text('.big')) === '2,130', 'saving an edit keeps everything logged');
  await page.click('[data-act=switch]'); await page.click('.sheet [data-act=new]'); await page.waitForSelector('#ed');
  expect((await text('.editor h1')).toLowerCase() === 'new deadline', 'a second deadline says New deadline');
  await page.fill('input[name=name]', 'Read 24 books'); await page.fill('input[name=target]', '24');
  await page.fill('input[name=start]', '2027-02-01'); await page.fill('input[name=end]', '2027-12-31'); await page.click('#ed button[type=submit]');
  await page.waitForSelector('.hero');
  expect((await text('.kicker')).toLowerCase().includes('starts'), 'a deadline that has not started counts down');
  await shot('c1-before-start');
  await page.click('[data-tab=settings]'); await page.click('[data-page=edit]');
  await page.click('[data-act=delete]'); await page.click('[data-act=delete]'); await page.waitForSelector('.log');
  expect((await text('.goal-name')).includes('100K in 2027'), 'deleting returns to the remaining deadline');

  // Backup round trip
  const kept = await page.evaluate(async () => {
    const R = Deadline.reminders, S = Deadline.store;
    const file = new File([JSON.stringify({ goals: S.state.goals })], 'b.json');
    const goals = await R.readBackup(file);
    return goals.length === 1 && goals[0].logs['2027-01-01'] === 400;
  });
  expect(kept, 'a backup file reads back with its logs');

  expect(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close();
  console.log('ALL APP CHECKS PASSED');
})().catch(e => { console.error(e.message || e); process.exit(1); });
