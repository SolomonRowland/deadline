// Takes the pictures shown in the Help Center guides (help/img/*.webp) from the real app with sample data.
// Usage: serve the repo (python3 -m http.server 8765), then: node tools/help_shots.js && python3 tools/help_shots.py
// Run again whenever a screen changes enough that its picture looks out of date.
const { chromium } = require('playwright');
const OUT = process.env.OUT || '/tmp/help-shots', URL = process.env.URL || 'http://localhost:8765/';
const W = 390, H = 560;

function seed() {
  localStorage.setItem('deadline.theme', 'black');
  localStorage.setItem('deadline.seenVersion', '99');
  const base = { weekStart: 1, custom: [], offDays: [], catchUp: 'spread', restDays: {}, more: {} };
  const logs = {};
  for (let d = new Date('2027-01-01T12:00:00'); d < new Date('2027-02-10T12:00:00'); d.setDate(d.getDate() + 1)) {
    const k = d.toISOString().slice(0, 10), n = d.getDate();
    if (n % 9 !== 4) logs[k] = 240 + ((n * 37) % 90);
  }
  logs['2027-02-10'] = 120;
  const done = {};
  for (let d = new Date('2026-10-01T12:00:00'); d < new Date('2026-12-30T12:00:00'); d.setDate(d.getDate() + 1)) {
    const n = d.getDate(); if (n % 11 !== 5) done[d.toISOString().slice(0, 10)] = 11 + (n % 5);
  }
  localStorage.setItem('deadline.v1', JSON.stringify({ currentId: 'g1', goals: [
    Object.assign({ id: 'g1', name: '100,000 Push-Ups', unit: 'push-ups', target: 100000, start: '2027-01-01', end: '2027-12-31', cadences: [{ type: 'weekly' }, { type: 'monthly' }], logs: logs }, base),
    Object.assign({ id: 'g2', name: 'Read 1,000 pages', unit: 'pages', target: 1000, start: '2026-10-01', end: '2026-12-31', cadences: [], logs: done }, base)] }));
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await ctx.route('**/js/config.js', r => r.fulfill({ body: "window.DEADLINE_CLOUD = { url: '', key: '', push: '' };", contentType: 'text/javascript' }));
  let newVersion = false;
  await ctx.route('**/version.json*', r => r.fulfill({ body: JSON.stringify({ version: newVersion ? '3.0' : '0' }), contentType: 'application/json' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.log('PAGE ERROR', e.message); process.exitCode = 1; });
  await page.clock.setFixedTime(new Date('2027-02-10T09:00:00'));
  await page.addInitScript(seed);
  const open = async () => { await page.goto(URL); await page.waitForSelector('.card.today'); };
  // Scroll so `sel` sits near the top, then save what a phone would show.
  const shot = async (name, sel, gap) => {
    await page.evaluate(([s, g]) => { const el = s && document.querySelector(s); const m = Deadline.scroller(); if (m) m.scrollTop = el ? Math.max(0, el.getBoundingClientRect().top - m.getBoundingClientRect().top + m.scrollTop - g) : 0; }, [sel || null, gap == null ? 12 : gap]);
    await page.waitForTimeout(350);
    await page.screenshot({ path: OUT + '/' + name + '.png' });
    console.log('saved', name);
  };

  await open(); await shot('log', '.card.today', 84);
  await shot('subs', '.card.period, .period', 70);
  await page.click('[data-tab=calendar]'); await page.waitForSelector('[data-act=day]'); await shot('calendar', null);
  await page.click('.cal [data-act=day][data-key="2027-02-12"], [data-act=day][data-key="2027-02-12"]'); await page.waitForSelector('.sheet'); await shot('rest', null);
  await open(); await page.click('[data-tab=calendar]'); await page.click('[data-act=rem-new]'); await page.waitForSelector('.sheet'); await shot('once', null);
  await open(); await page.click('[data-tab=goals]'); await page.click('.add-btn[data-act=new]'); await page.waitForSelector('[data-act=kind]'); await shot('kinds', null);
  await page.click('[data-act=kind][data-kind=total]'); await page.waitForSelector('#ed');
  await page.fill('#ed [name=name]', '100,000 Push-Ups'); await page.fill('#ed [name=target]', '100000'); await page.fill('#ed [name=unit]', 'push-ups');
  await page.evaluate(() => document.activeElement && document.activeElement.blur()); await shot('start', null);
  await open(); await page.click('[data-tab=settings]'); await page.click('[data-page=notifications]'); await page.waitForSelector('.page-title'); await shot('remind', null);
  await page.click('[data-act=back]'); await page.click('[data-page=backup]'); await shot('backup', null);
  newVersion = true; await open(); await page.click('[data-tab=settings]'); await page.waitForSelector('.update-card'); await shot('update', null);
  newVersion = false;
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('deadline.v1')); s.currentId = 'g2'; localStorage.setItem('deadline.v1', JSON.stringify(s)); });
  await page.addInitScript(() => { const s = JSON.parse(localStorage.getItem('deadline.v1')); s.currentId = 'g2'; localStorage.setItem('deadline.v1', JSON.stringify(s)); });
  await open().catch(async () => { await page.waitForSelector('[data-act=report]'); });
  await page.click('[data-act=report]'); await page.waitForSelector('.report-hero'); await shot('report', null);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
