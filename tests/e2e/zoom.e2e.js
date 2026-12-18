// The app can't be zoomed: page setting, no double-tap zoom, pinch cancelled, fields big enough not to zoom.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/';
const expect = (ok, what) => { if (!ok) throw new Error('FAIL: ' + what); console.log('ok:', what); };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.route('**/js/config.js', r => r.fulfill({ body: "window.DEADLINE_CLOUD = { url: '', key: '', push: '' };", contentType: 'text/javascript' }));
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto(BASE); await page.waitForSelector('[data-act=kind]');
  const vp = await page.getAttribute('meta[name=viewport]', 'content');
  expect(/maximum-scale=1/.test(vp) && /user-scalable=no/.test(vp), 'the page says it cannot be zoomed: ' + vp);
  expect(await page.evaluate(() => getComputedStyle(document.body).touchAction) === 'pan-x pan-y', 'double-tap zoom is off');
  const pinch = await page.evaluate(() => { const e = new Event('gesturestart', { cancelable: true }); document.dispatchEvent(e); return e.defaultPrevented; });
  expect(pinch, 'a pinch is cancelled');
  const two = await page.evaluate(() => { const t = document.body; const mk = id => new Touch({ identifier: id, target: t, clientX: 100 + id * 50, clientY: 300 }); const e = new TouchEvent('touchmove', { cancelable: true, touches: [mk(1), mk(2)] }); document.dispatchEvent(e); return e.defaultPrevented; });
  expect(two, 'a two-finger move is cancelled');
  const one = await page.evaluate(() => { const t = document.body; const e = new TouchEvent('touchmove', { cancelable: true, touches: [new Touch({ identifier: 1, target: t, clientX: 100, clientY: 300 })] }); document.dispatchEvent(e); return e.defaultPrevented; });
  expect(!one, 'one finger still scrolls normally');
  await page.click('[data-act=kind][data-kind=total]'); await page.waitForSelector('#ed');
  const small = await page.evaluate(() => [...document.querySelectorAll('input, select, textarea')].filter(el => el.offsetParent && parseFloat(getComputedStyle(el).fontSize) < 16).map(el => el.name || el.className));
  expect(small.length === 0, 'every field is at least 16px, so tapping one does not zoom ' + small.join(','));
  expect(errs.length === 0, 'no page errors');
  console.log('ALL ZOOM CHECKS PASSED'); await browser.close();
})().catch(e => { console.error(e.message); process.exit(1); });
