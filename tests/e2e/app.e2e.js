// One phone, no account: walks through every screen in all three looks and fails on any page error.
// Run with a static server on :8765:
//   python3 -m http.server 8765 &  node tests/e2e/app.e2e.js
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '/tmp/shots';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  // The walkthrough covers phone-only use; sharing.e2e.js covers accounts.
  await ctx.route('**/js/config.js', r => r.fulfill({ body: "window.DEADLINE_CLOUD = { url: '', key: '', push: '' };", contentType: 'text/javascript' }));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => m.type() === 'error' && errs.push(m.text()));
  const expect = (ok, what) => { if (!ok) throw new Error('FAIL: ' + what); console.log('ok:', what); };
  const text = sel => page.locator(sel).first().innerText();
  const shot = name => page.screenshot({ path: `${SHOTS}/${name}.png` });
  const noOverflow = async where => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), where + ' fits the screen width');

  await page.addInitScript(() => { navigator.setAppBadge = (n) => { window.__badge = n; return Promise.resolve(); }; navigator.clearAppBadge = () => { window.__badge = 0; return Promise.resolve(); }; });
  await page.clock.setFixedTime(new Date('2027-01-06T09:00:00'));
  await page.goto(BASE);

  // A new goal starts with the type picker; the form after it is completely blank
  await page.click('[data-act=kind][data-kind=total]');
  await page.waitForSelector('#ed');
  const blank = await page.evaluate(() => [...document.querySelectorAll('#ed input, #ed select')].filter(el => el.name !== 'xagg').every(el =>
    el.type === 'checkbox' || el.type === 'radio' ? !el.checked : el.value === ''));
  expect(blank, 'new goal form starts blank (questions only, no made-up values)');
  await page.click('#ed button[type=submit]');
  await page.fill('input[name=name]', '100K push-ups'); await page.fill('input[name=target]', '0');
  await page.fill('input[name=start]', '2027-01-01'); await page.fill('input[name=end]', '2026-12-31');
  await page.click('#ed button[type=submit]');
  expect((await text('#ed-err')).includes('above zero'), 'form rejects a zero total');
  await page.fill('input[name=target]', '');
  await page.type('input[name=target]', '100000');
  expect(await page.inputValue('input[name=target]') === '100,000', 'the total shows commas as you type');
  await page.click('#ed button[type=submit]');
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
  await page.evaluate(() => (Deadline.scroller().scrollTop = 800)); await page.waitForTimeout(200); await shot('a3-today-lower');

  // Sub-deadline sheet, long period is trimmed
  await page.click('.period >> nth=0'); await page.waitForSelector('.sheet');
  expect(await page.locator('.day-rows li').count() === 7, 'week sheet lists its seven days');
  await shot('a4-week-sheet');
  await page.keyboard.press('Escape');
  await page.click('.period:has-text("Deadline")'); await page.waitForSelector('.sheet');
  expect(await page.locator('.day-rows li').count() <= 14, 'year-long sheet shows only the days around today');
  await page.click('.sheet [data-act=close]');

  // Day off today and back
  await page.evaluate(() => (Deadline.scroller().scrollTop = 0));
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

  // Goals tab: list, a goal's page, days off, chart
  await page.click('[data-tab=goals]'); await page.waitForSelector('.goal-card');
  expect(await page.locator('[data-act=new]').count() === 1, 'Goals tab has Add Goal');
  await shot('a6-goals'); await noOverflow('Goals');
  await page.click('.goal-card'); await page.waitForSelector('.offform');
  expect(await page.locator('.page-bar [data-act=edit]').count() === 1, 'goal page has Edit at the top');
  expect(await page.locator('.chart svg path.you').count() === 1, 'goal page shows the 30-day chart');
  await page.locator('.chart svg').click({ position: { x: 60, y: 60 } });
  expect(!(await page.locator('.chart-tip').isHidden()) && /You .* Pace /.test(await text('.chart-tip')), 'touching the chart shows a day');
  await page.fill('.offform input[name=from]', '2027-01-12'); await page.fill('.offform input[name=to]', '2027-01-13');
  await page.click('.offform button[value=off]');
  expect((await text('#toast')).includes('Took off 2 days'), 'a goal page takes a range of days off');
  await shot('a6-goal-page'); await noOverflow('Goal page');
  await page.evaluate(() => (Deadline.scroller().scrollTop = 900)); await shot('a6-goal-page-2');

  // Quick-add buttons from the goal page
  await page.click('.set-row[data-page=quick]'); await page.waitForSelector('form[data-form=quick]');
  await page.fill('form[data-form=quick] input >> nth=0', '20'); await page.fill('form[data-form=quick] input >> nth=3', '');
  await page.click('form[data-form=quick] button[type=submit]');
  expect(await page.locator('.offform').count() === 1, 'saving quick-add returns to the goal page');
  await page.click('[data-tab=today]');
  expect((await page.locator('.chips button').allInnerTexts()).join(' ') === '+20 +25 +50', 'Today uses the custom quick-add buttons');

  // Calendar reminder
  await page.click('[data-tab=calendar]'); await page.click('[data-act=rem-new]'); await page.waitForSelector('form[data-form=reminder]');
  await shot('a12-reminder-sheet');
  await page.fill('form[data-form=reminder] input[name=date]', '2027-01-20'); await page.fill('form[data-form=reminder] input[name=time]', '18:30');
  await page.fill('form[data-form=reminder] input[name=note]', 'Max set test');
  await page.click('form[data-form=reminder] button[type=submit]');
  expect(await page.locator('.day[data-key="2027-01-20"].has-rem').count() === 1, 'a reminder marks its day');
  expect((await text('.rem-row')).includes('Max set test'), 'the reminder is listed under the calendar');
  await shot('a13-calendar-reminder');
  await page.click('.rem-row [data-act=rem-del]');
  expect(await page.locator('.rem-row').count() === 0, 'a reminder can be removed');
  await page.click('[data-act=undo]');
  expect(await page.locator('.rem-row').count() === 1, 'and put back');

  // Switch sheet
  await page.click('[data-act=switch]'); await page.waitForSelector('.sheet');
  expect(await page.locator('.sheet [data-act=pick]').count() === 1, 'header opens the goal switcher');
  await shot('a7-switch'); await page.click('.sheet [data-act=close]');

  // Settings (gear) and each page
  await page.click('.gear'); await page.waitForSelector('.set-row');
  await shot('a8-settings'); await noOverflow('Settings');
  expect((await page.locator('.set-row b').allInnerTexts()).join(',') === 'Account,Notifications,Share a Goal,Appearance,Screen Size,Add to Home Screen,Backup,Help Center,About', 'Settings lists Account first and has no goal rows');
  for (const name of ['account', 'notifications', 'backup', 'about']) {
    await page.click(`[data-page=${name}]`); await page.waitForSelector('.page-head');
    await shot('a9-' + name); await noOverflow('Settings ' + name);
    if (name === 'notifications') {
      await page.click('.pref input[data-key=evening]');
      expect(await page.evaluate(() => Deadline.reminders.prefs().evening === null), 'turning off the evening nudge is saved');
      await page.click('.pref input[data-key=evening]');
      await page.fill('.pref-time[data-key=morning]', '06:30'); await page.locator('.pref-time[data-key=morning]').dispatchEvent('change');
      const ics = await page.evaluate(() => Deadline.reminders.calendarFile(Deadline.store.current()));
      expect(/DTSTART:20270106T063000/.test(ics) && /DTSTART:20270106T190000/.test(ics) && /UNTIL=20271231T235959/.test(ics), 'calendar file uses the morning and evening times');
      expect((await text('.example')).includes('Today:'), 'shows what the morning message looks like');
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
    await page.click('[data-tab=today]'); await page.evaluate(() => (Deadline.scroller().scrollTop = 0)); await page.waitForTimeout(500); await shot('b-' + id + '-today');
    await page.click('[data-tab=calendar]'); await shot('b-' + id + '-calendar');
    await page.click('[data-tab=goals]'); await page.click('.goal-card'); await page.waitForTimeout(300); await shot('b-' + id + '-goal');
    await page.click('.gear'); await shot('b-' + id + '-settings');
    await page.click('[data-page=appearance]');
  }
  await page.click('[data-act=theme][data-id=light]'); await page.reload(); await page.waitForSelector('.log');
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'light', 'the look is remembered');
  await page.evaluate(() => Deadline.store.setTheme('black'));

  // Edit keeps logs; second goal; delete
  await page.click('[data-tab=goals]'); await page.click('.goal-card'); await page.click('.page-bar [data-act=edit]'); await page.waitForSelector('#ed');
  expect((await text('.editor h1')).toLowerCase() === 'edit goal', 'editing says Edit goal');
  expect(await page.locator('.savebar [data-act=edit-cancel]').count() === 1, 'Save and Close sit in the bottom bar');
  await shot('c0-edit');
  expect(await page.inputValue('input[name=clabel]') === 'Summer', 'custom checkpoint is kept');
  await page.fill('input[name=name]', '100K in 2027'); await page.click('#ed button[type=submit]'); await page.waitForSelector('.offform');
  expect((await text('.page-title')).includes('100K in 2027'), 'saving returns to the goal page');
  await page.click('[data-tab=today]');
  expect((await text('.big')) === '2,130', 'saving an edit keeps everything logged');
  await page.click('[data-tab=goals]'); await page.click('.page-head [data-act=new]'); await page.click('[data-act=kind][data-kind=total]'); await page.waitForSelector('#ed');
  expect((await text('.editor h1')).toLowerCase() === 'new goal', 'Add Goal opens a new goal');
  await page.fill('input[name=name]', 'Read 24 books'); await page.fill('input[name=target]', '24');
  await page.fill('input[name=start]', '2027-02-01'); await page.fill('input[name=end]', '2027-12-31'); await page.click('#ed button[type=submit]');
  await page.waitForSelector('.page-bar');
  expect((await text('.page-title')).includes('Read 24 books'), 'the new goal opens its page');
  await page.click('[data-act=goals-back]');
  expect(await page.locator('.goal-card').count() === 2, 'the new goal is listed');
  await page.click('[data-tab=today]');
  expect((await text('.kicker')).toLowerCase().includes('starts'), 'a goal that has not started counts down');
  await shot('c1-before-start');
  await page.click('[data-tab=goals]'); await page.click('.goal-card.cur'); await page.click('.page-bar [data-act=edit]');
  await page.click('[data-act=delete]'); await page.click('[data-act=delete]');
  await page.click('[data-tab=today]'); await page.waitForSelector('.log');
  expect((await text('.goal-name')).includes('100K in 2027'), 'deleting leaves the other goal');

  // Milestone moment: crossing 10%
  await page.fill('#amount', '8000'); await page.click('.log button');
  await page.waitForSelector('.moment');
  expect((await text('.moment h2')).toLowerCase() === '10% done', 'crossing 10% shows a milestone');
  await shot('c2-milestone');
  await page.click('.moment [data-act=moment-close]');
  expect(await page.locator('.moment').count() === 0, 'the milestone closes');

  // App icon badge
  await page.evaluate(() => Deadline.reminders.updateBadge());
  const badge = await page.evaluate(() => window.__badge);
  const left = await page.evaluate(() => Math.round(Deadline.engine.summary(Deadline.store.current(), Deadline.engine.localTodayKey()).todayLeft));
  expect(badge === left, 'app icon badge shows what is left today (' + badge + ')');

  // Smoothness: still background, local font
  expect(await page.evaluate(() => [...document.querySelectorAll('.fx *')].every(el => getComputedStyle(el).animationName === 'none')), 'nothing in the background animates');
  expect(await page.evaluate(() => document.querySelector('.smoke').complete && document.querySelector('.smoke').naturalWidth > 0), 'smoke image loads');
  expect(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('600 16px "Chakra Petch"'); }), 'bundled font loads');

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
