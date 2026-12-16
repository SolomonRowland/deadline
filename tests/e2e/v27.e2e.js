// Version 2.7: the update dot, What's new, Help Center pictures and Delete my account.
// Run with a static server on :8765:  python3 -m http.server 8765 &  node tests/e2e/v27.e2e.js
const { chromium } = require('playwright');
const { makeStore, handle, CLIENT } = require('./fake-supabase');
const BASE = process.env.BASE || 'http://localhost:8765/';
const expect = (ok, what) => { if (!ok) throw new Error('FAIL: ' + what); console.log('ok:', what); };
const GOAL = { currentId: 'g1', goals: [{ id: 'g1', name: '10,000 Push-Ups', unit: 'push-ups', target: 10000, start: '2027-01-01', end: '2027-04-30',
  cadences: [], weekStart: 1, custom: [], offDays: [], catchUp: 'spread', restDays: {}, more: {}, logs: { '2027-02-09': 300 } }] };

(async () => {
  const browser = await chromium.launch();
  const errs = [];
  const watch = (page, name) => { page.on('pageerror', e => errs.push(name + ': ' + e.message)); };

  // ---------- no account: update dot, What's new, pictures ----------
  let served = null; // what version.json says; null = same as the app
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.route('**/js/config.js', r => r.fulfill({ body: "window.DEADLINE_CLOUD = { url: '', key: '', push: '' };", contentType: 'text/javascript' }));
  await ctx.route('**/version.json*', async r => { if (served) return r.fulfill({ body: JSON.stringify({ version: served }), contentType: 'application/json' }); return r.continue(); });
  const page = await ctx.newPage(); watch(page, 'phone');
  await page.clock.setFixedTime(new Date('2027-02-10T09:00:00'));

  await page.goto(BASE); await page.waitForSelector('[data-act=kind]');
  const version = await page.evaluate(() => Deadline.settings.APP_VERSION);
  expect(await page.evaluate(() => localStorage.getItem('deadline.seenVersion')) === version, 'a brand new install notes the version quietly');
  expect(await page.locator('.whatsnew').count() === 0, 'and shows no What\'s new card');

  await page.evaluate(g => { localStorage.setItem('deadline.v1', JSON.stringify(g)); localStorage.removeItem('deadline.seenVersion'); }, GOAL);
  await page.reload(); await page.waitForSelector('.card.today');
  expect(await page.locator('.whatsnew').count() === 1, 'someone updating from an older version sees What\'s new on Today');
  expect((await page.locator('.whatsnew').textContent()).includes('Version ' + version), 'it names the new version');
  expect(await page.locator('.gear-dot').count() === 0, 'no dot on the gear when the app is current');
  await page.click('[data-act=news-close]');
  expect(await page.locator('.whatsnew').count() === 0, 'closing it hides it');
  await page.reload(); await page.waitForSelector('.card.today');
  expect(await page.locator('.whatsnew').count() === 0, 'and it stays closed');
  const prev = await page.evaluate(() => { const v = Deadline.settings.WHATS_NEW[1].v; localStorage.setItem('deadline.seenVersion', v); return v; });
  await page.reload(); await page.waitForSelector('.whatsnew');
  const news = await page.locator('.whatsnew').textContent();
  expect(news.includes('Version ' + version) && !news.includes('Version ' + prev), 'the card lists only what came after the version last seen');
  await page.click('[data-act=news-close]');

  served = '99.0';
  await page.reload(); await page.waitForSelector('.gear-dot');
  expect(true, 'a newer version on the server puts a dot on the gear');
  await page.click('[data-tab=settings]'); await page.waitForSelector('.update-card');
  expect((await page.locator('.update-card').innerText()).includes('99.0'), 'Settings offers the update');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Settings still fits the screen');
  served = null;
  await Promise.all([page.waitForEvent('load'), page.click('[data-act=update-now]')]);
  await page.waitForSelector('.page-title');
  expect(await page.locator('.page-title').innerText() === 'Settings', 'tapping it reloads and comes back to the same screen');
  await page.waitForTimeout(500);
  expect(await page.locator('.gear-dot').count() === 0 && await page.locator('.update-card').count() === 0, 'and the dot is gone once the app is current');

  await page.click('[data-page=about]');
  expect((await page.locator('main').textContent()).includes('Version 2.5'), 'About lists every version');
  await page.click('[data-act=back]'); await page.click('[data-page=help]');
  const ids = await page.evaluate(() => [].concat.apply([], Deadline.help.GROUPS.map(g => g.guides)).filter(g => g.img).map(g => g.id));
  for (const id of ids) {
    await page.click('[data-act=guide][data-id=' + id + ']'); await page.waitForSelector('.guide-shot img');
    await page.locator('.guide-shot img').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => { const i = document.querySelector('.guide-shot img'); return i && i.complete && i.naturalWidth > 0; });
    await page.click('[data-act=back]');
  }
  expect(ids.length >= 10, 'all ' + ids.length + ' guide pictures load');
  await ctx.close();

  // ---------- with an account: delete it ----------
  const db = makeStore();
  const c2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await c2.exposeFunction('__db', s => JSON.stringify(handle(db, JSON.parse(s))));
  await c2.addInitScript(CLIENT);
  await c2.route('**/js/config.js', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
  await c2.route('**/vendor/supabase.js', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
  const sam = await c2.newPage(); watch(sam, 'sam');
  await sam.clock.setFixedTime(new Date('2027-01-06T09:00:00'));
  await sam.goto(BASE);
  await sam.click('[data-cloud=mode][data-mode=up]');
  await sam.fill('input[name=name]', 'Sam'); await sam.fill('input[name=email]', 'sam@example.test'); await sam.fill('input[name=password]', 'password1');
  await sam.click('form[data-cloud=auth] button[type=submit]');
  await sam.click('[data-act=kind][data-kind=total]'); await sam.waitForSelector('#ed');
  await sam.fill('input[name=name]', '100K push-ups'); await sam.fill('input[name=target]', '100000'); await sam.fill('input[name=unit]', 'push-ups');
  await sam.fill('input[name=start]', '2027-01-01'); await sam.fill('input[name=end]', '2027-12-31');
  await sam.click('#ed button[type=submit]'); await sam.waitForSelector('.log');
  await sam.fill('#amount', '300'); await sam.click('.log button'); await sam.waitForTimeout(300);
  expect(db.users.length === 1 && db.deadlines.length === 1 && db.logs.length === 1, 'an account with a goal and a log exists');

  await sam.click('[data-tab=settings]'); await sam.click('[data-page=account]');
  await sam.click('[data-cloud=delete-start]'); await sam.waitForSelector('.delete-card');
  await sam.fill('.delete-card [name=confirm]', 'nope'); await sam.click('.delete-card button[type=submit]');
  expect((await sam.locator('.delete-card .err').innerText()).includes('DELETE') && db.users.length === 1, 'nothing is deleted without typing DELETE');
  db.noDelete = true;
  await sam.fill('.delete-card [name=confirm]', 'delete'); await sam.click('.delete-card button[type=submit]');
  await sam.waitForSelector('.delete-card .err');
  expect((await sam.locator('.delete-card .err').innerText()).includes('switched on') && db.users.length === 1, 'before the database upgrade it says so and deletes nothing');
  db.noDelete = false;
  await sam.click('[data-cloud=delete-cancel]');
  expect(await sam.locator('.delete-card').count() === 0, 'Keep my account closes the form');
  await sam.click('[data-cloud=delete-start]');
  await sam.fill('.delete-card [name=confirm]', 'DELETE'); await sam.click('.delete-card button[type=submit]');
  await sam.waitForSelector('form[data-cloud=auth]');
  expect(db.users.length === 0 && db.deadlines.length === 0 && db.logs.length === 0 && db.members.length === 0, 'typing DELETE removes the account and everything in it');
  expect(await sam.evaluate(() => JSON.parse(localStorage.getItem('deadline.v1') || '{"goals":[]}').goals.length) === 0, 'the phone is cleared too');
  await sam.click('[data-cloud=mode][data-mode=in]').catch(() => {});
  await sam.fill('input[name=email]', 'sam@example.test'); await sam.fill('input[name=password]', 'password1');
  await sam.click('form[data-cloud=auth] button[type=submit]'); await sam.waitForTimeout(300);
  expect(await sam.locator('form[data-cloud=auth]').count() === 1, 'the old login no longer works');
  await c2.close();

  // ---------- 2.16: the tab bar is put back in place after the keyboard closes ----------
  const c4 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await c4.route('**/js/config.js', r => r.fulfill({ body: "window.DEADLINE_CLOUD = { url: '', key: '', push: '' };", contentType: 'text/javascript' }));
  const kb = await c4.newPage(); watch(kb, 'keyboard');
  await kb.clock.setFixedTime(new Date('2027-02-10T09:00:00'));
  await kb.addInitScript(g => { localStorage.setItem('deadline.v1', JSON.stringify(g)); localStorage.setItem('deadline.seenVersion', '99'); }, GOAL);
  await kb.goto(BASE); await kb.waitForSelector('.log');
  await kb.evaluate(() => { window.__settled = 0; const f = Deadline.settleAfterKeyboard; window.scrollTo = (function (orig) { return function () { window.__settled++; return orig.apply(window, arguments); }; })(window.scrollTo); });
  await kb.focus('#amount'); await kb.fill('#amount', '35'); await kb.click('.log button');
  await kb.evaluate(() => document.activeElement && document.activeElement.blur()); await kb.waitForTimeout(600);
  expect(await kb.evaluate(() => window.__settled) >= 1, 'closing the keyboard snaps the page back into place');
  const bar = await kb.evaluate(() => [Math.round(document.querySelector('.tabs').getBoundingClientRect().bottom), innerHeight, getComputedStyle(document.querySelector('.tabs')).display]);
  expect(bar[0] === bar[1] && bar[2] !== 'none', 'and the tab bar is shown at the very bottom (' + bar[0] + ' of ' + bar[1] + ')');
  await c4.close();

  // ---------- 2.8: finishing a goal offers the report or extending it ----------
  const c3 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await c3.route('**/js/config.js', r => r.fulfill({ body: "window.DEADLINE_CLOUD = { url: '', key: '', push: '' };", contentType: 'text/javascript' }));
  const fin = await c3.newPage(); watch(fin, 'finish');
  await fin.clock.setFixedTime(new Date('2027-02-10T09:00:00'));
  await fin.addInitScript(g => { if (!localStorage.getItem('deadline.v1')) { g.goals[0].target = 500; localStorage.setItem('deadline.v1', JSON.stringify(g)); localStorage.setItem('deadline.seenVersion', '99'); } }, GOAL);
  await fin.goto(BASE); await fin.waitForSelector('.log');
  await fin.fill('#amount', '200'); await fin.click('.log button'); await fin.waitForSelector('.moment');
  const done = await fin.locator('.moment').innerText();
  expect(/goal complete/i.test(done) && !/keep going/i.test(done), 'finishing the goal says Goal complete, not Keep going');
  expect(await fin.locator('.moment [data-act=moment-report]').count() === 1 && await fin.locator('.moment [data-act=moment-extend]').count() === 1, 'it offers the report and extending the goal');
  expect(await fin.evaluate(() => document.querySelector('.moment').getBoundingClientRect().bottom <= innerHeight), 'the pop-up fits the screen');
  await fin.waitForTimeout(700);
  await fin.screenshot({ path: (process.env.SHOTS || '/tmp') + '/goal-complete.png' });
  await fin.click('[data-act=moment-extend]'); await fin.waitForSelector('#ed');
  expect(await fin.inputValue('#ed [name=target]') === '500', 'Extend the goal opens that goal for editing');
  await fin.fill('#ed [name=target]', '1000'); await fin.click('#ed button[type=submit]'); await fin.waitForSelector('.log');
  expect(/50/.test(await fin.locator('.hero-foot').innerText()), 'after raising the total the goal is running again at 50%');
  await fin.fill('#amount', '500'); await fin.click('.log button'); await fin.waitForSelector('.moment');
  await fin.click('[data-act=moment-report]'); await fin.waitForSelector('.report-hero');
  expect(await fin.locator('.moment').count() === 0 && (await fin.locator('.page-title').innerText()) === 'Completion Report', 'See completion report opens the report');
  const names = await fin.evaluate(() => [Deadline.pdf.fileName({ name: '100,000 Push-Ups', reached: true }, 'certificate'), Deadline.pdf.fileName({ name: 'Run 5k / day: "fast"?', reached: true }, 'record'), Deadline.pdf.fileName({ name: '', reached: false }, 'certificate')]);
  expect(names[0] === 'Deadline Completion Certificate_100,000 Push-Ups.pdf', 'the certificate file is named ' + names[0]);
  expect(names[1] === 'Deadline Data Report_Run 5k day fast.pdf', 'the data report file is named ' + names[1]);
  expect(names[2] === 'Deadline Final Report_Goal.pdf', 'an unfinished goal gets ' + names[2]);
  await c3.close();

  await browser.close();
  if (errs.length) { console.log(errs.join('\n')); throw new Error('page errors'); }
  console.log('ALL 2.7 CHECKS PASSED');
})().catch(e => { console.error(e.message || e); process.exit(1); });
