// Two phones, one fake database: Sam creates a deadline, invites Alex to do it with them,
// both log, and each sees the other's progress. Run with a static server on :8765:
//   python3 -m http.server 8765 &  node tests/e2e/sharing.e2e.js
const { chromium } = require('playwright');
const { makeStore, handle, CLIENT } = require('./fake-supabase');
const BASE = process.env.BASE || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '/tmp/shots';

(async () => {
  const db = makeStore();
  const browser = await chromium.launch();
  const errs = [];
  async function phone(name) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await ctx.exposeFunction('__db', s => JSON.stringify(handle(db, JSON.parse(s))));
    await ctx.addInitScript(CLIENT);
    await ctx.addInitScript(() => { navigator.share = d => { window.__shared = d; return Promise.resolve(); }; }); // stands in for the phone's share sheet
    // config.js would overwrite the fake settings, so serve a fake one
    await ctx.route('**/js/config.js', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
    await ctx.route('**/vendor/supabase.js', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date('2027-01-06T09:00:00'));
    page.on('pageerror', e => errs.push(name + ': ' + e.message));
    page.on('console', m => m.type() === 'error' && errs.push(name + ': ' + m.text()));
    return page;
  }
  const expect = (ok, what) => { if (!ok) throw new Error('FAIL: ' + what); console.log('ok:', what); };

  // Sam signs up and creates a deadline
  const sam = await phone('sam');
  await sam.goto(BASE);
  await sam.click('[data-cloud=mode][data-mode=up]');
  await sam.fill('input[name=name]', 'Sam'); await sam.fill('input[name=email]', 'sam@example.test'); await sam.fill('input[name=password]', 'password1');
  await sam.click('form[data-cloud=auth] button[type=submit]');
  await sam.click('[data-act=kind][data-kind=total]');
  await sam.waitForSelector('#ed');
  await sam.fill('input[name=name]', '100K push-ups'); await sam.fill('input[name=target]', '100000'); await sam.fill('input[name=unit]', 'push-ups');
  await sam.fill('input[name=start]', '2027-01-01'); await sam.fill('input[name=end]', '2027-12-31');
  await sam.click('#ed button[type=submit]');
  await sam.waitForSelector('.log');
  await sam.fill('#amount', '300'); await sam.click('.log button');
  await sam.waitForTimeout(300);
  expect(db.deadlines.length === 1 && db.logs.length === 1, 'deadline and log reach the server');

  // Invite Alex to do it together
  await sam.click('[data-tab=goals]'); if (await sam.locator('[data-page=people]').count() === 0) await sam.click('[data-act=open-goal]'); await sam.click('[data-page=people]');
  await sam.click('[data-cloud=invite][data-role=participant]');
  await sam.waitForSelector('.linkbox input');
  const link = await sam.inputValue('.linkbox input');
  expect(/\?join=[0-9a-f]+$/.test(link), 'invite link created');
  const shared = await sam.evaluate(() => window.__shared);
  expect(shared && !shared.url && shared.text === '\u200B' + link + '\nSam has invited you to join a goal:\n\n100K push-ups\n100,000 push-ups by Dec 31, 2027\n\nTo get the app: open the link in Safari, tap Share, then Add to Home Screen.' && !URL.canParse(shared.text), 'Invite opens the share sheet with: ' + JSON.stringify(shared && shared.text));
  expect(await sam.locator('[data-cloud=invite][data-role=viewer][data-g]').count() === 0, 'there is no watch-only invite on a goal');
  await sam.screenshot({ path: SHOTS + '/share-invite.png' });

  // Settings > Share a Goal: pick the goal and Invite
  await sam.click('[data-tab=settings]'); await sam.click('[data-page=share]');
  expect(await sam.locator('[data-cloud=share-pick]').count() === 1 && await sam.locator('[data-cloud=share-pick].cur').count() === 1, 'Share a Goal lists the goal and has it picked');
  await sam.evaluate(() => { window.__shared = null; });
  await sam.click('.card [data-cloud=invite]'); await sam.waitForSelector('.linkbox input');
  const shared2 = await sam.evaluate(() => window.__shared);
  expect(shared2 && /has invited you to join a goal:\n\n100K push-ups\n100,000 push-ups by Dec 31, 2027/.test(shared2.text), 'Invite from Settings opens the share sheet for that goal');
  await sam.screenshot({ path: SHOTS + '/share-from-settings.png' });

  // Alex opens the link, signs up, and lands in the deadline
  const alex = await phone('alex');
  await alex.goto(link);
  await alex.waitForSelector('form[data-cloud=auth]');
  expect((await alex.textContent('main')).includes('invited you'), 'join screen says who invited');
  await alex.setViewportSize({ width: 375, height: 560 });
  const joinTop = await alex.evaluate(() => { const m = document.querySelector('#app > main.view'); const logo = document.querySelector('.login-logo').getBoundingClientRect(); return { st: m.scrollTop, logoTop: logo.top, tall: m.scrollHeight > m.clientHeight }; });
  expect(joinTop.tall && joinTop.st === 0 && joinTop.logoTop >= 0, 'on a short screen the invite opens at the very top with the logo in view ' + JSON.stringify(joinTop));
  await alex.screenshot({ path: SHOTS + '/join-top.png' });
  await alex.setViewportSize({ width: 390, height: 844 });
  await alex.fill('input[name=name]', 'Alex'); await alex.fill('input[name=email]', 'alex@example.test'); await alex.fill('input[name=password]', 'password2');
  await alex.click('form[data-cloud=auth] button[type=submit]');
  await alex.waitForSelector('.log');
  expect((await alex.textContent('.goal-name')).includes('100K push-ups'), 'Alex is in the shared deadline');
  await alex.fill('#amount', '450'); await alex.click('.log button');
  await alex.waitForTimeout(300);
  expect((await alex.textContent('.team')).includes('Sam'), 'Alex sees Sam on the team board');

  // Sam sees Alex's progress
  await sam.click('[data-tab=today]');
  await sam.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await sam.waitForSelector('.team');
  const team = await sam.textContent('.team');
  expect(team.includes('Alex') && team.includes('450'), 'Sam sees Alex\'s 450');
  await sam.evaluate(() => { const t = document.querySelector('.toast'); if (t) t.remove(); document.querySelector('.team').scrollIntoView({ block: 'center' }); });
  await sam.screenshot({ path: SHOTS + '/share-team.png' });
  await sam.click('.mate:has-text("Alex")');
  await sam.waitForSelector('.viewing');
  expect((await sam.textContent('.big')) === '450' && !(await sam.$('.log')), 'Sam can view Alex\'s days but not log for Alex');
  await sam.screenshot({ path: SHOTS + '/share-viewing.png' });
  await sam.click('.viewing [data-act=who]');
  expect((await sam.textContent('.big')) === '300', 'back to Sam\'s own numbers');

  // Account invite: Jo can see all of Sam's deadlines and joins in
  await sam.click('[data-tab=goals]'); if (await sam.locator('[data-page=people]').count() === 0) await sam.click('[data-act=open-goal]'); await sam.click('[data-page=people]');
  await sam.click('[data-cloud=invite][data-role=viewer]:not([data-g])');
  await sam.waitForSelector('.linkbox input');
  const acc = await sam.inputValue('.linkbox input');
  const jo = await phone('jo');
  await jo.goto(acc);
  await jo.fill('input[name=name]', 'Jo'); await jo.fill('input[name=email]', 'jo@example.test'); await jo.fill('input[name=password]', 'password3');
  await jo.click('form[data-cloud=auth] button[type=submit]');
  await jo.waitForSelector('.top');
  expect(!(await jo.$('.log')), 'account viewer cannot log before joining');
  await jo.click('[data-tab=goals]'); if (await jo.locator('[data-page=people]').count() === 0) await jo.click('[data-act=open-goal]'); await jo.click('[data-page=people]');
  await jo.click('[data-cloud=join]');
  await jo.waitForTimeout(400);
  await jo.click('[data-tab=today]');
  expect(!!(await jo.$('.log')), 'after joining, Jo can log');

  console.log(errs.length ? 'ERRORS ' + JSON.stringify(errs) : 'no page errors');
  await browser.close();
  if (errs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
