// Settings: Screen Size (pinch or buttons, then lock) and Add to Home Screen (share page), on several iPhone sizes.
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/', SHOTS = process.env.SHOTS || '/tmp/size-shots';
require('fs').mkdirSync(SHOTS, { recursive: true });
const expect = (ok, what) => { if (!ok) throw new Error('FAIL: ' + what); console.log('ok:', what); };
const key = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const logs = {}; for (let i = -20; i <= 0; i++) logs[key(i)] = 100 + (i * 7) % 40;
const STATE = { version: 1, currentId: 'a', goals: [{ id: 'a', name: '100K Push-Ups in a Year', unit: 'push-ups', target: 100000, start: key(-20), end: key(345), cadences: [{ type: 'weekly' }], custom: [], offDays: [], restDays: {}, logs, catchUp: 'spread', weekStart: 1 }] };
(async () => {
  const browser = await chromium.launch();
  for (const [name, w, h] of [['SE', 320, 568], ['15', 393, 852], ['17 Pro Max', 440, 956]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' });
    await ctx.route('**/js/config.js', r => r.fulfill({ body: "window.DEADLINE_CLOUD = { url: '', key: '', push: '' };", contentType: 'text/javascript' }));
    await ctx.addInitScript(s => { if (!localStorage.getItem('deadline.v1')) localStorage.setItem('deadline.v1', s); window.shared = []; navigator.share = d => { window.shared.push(d); return Promise.resolve(); }; }, JSON.stringify(STATE));
    const page = await ctx.newPage(), errs = []; page.on('pageerror', e => errs.push(e.message));
    const at = () => page.evaluate(() => ({ size: Deadline.store.size(), saved: Deadline.store.savedSize() }));
    const settings = async p => { await page.click('.gear'); if (await page.$('.back')) await page.click('.back'); await page.click('.set-row[data-page=' + p + ']'); };
    const fits = async what => {
      const bad = await page.evaluate(() => {
        const out = [], W = innerWidth;
        document.querySelectorAll('#app *, .sheet *').forEach(el => {
          if (el.closest('svg, .chart, .chrome-clip')) return;
          const r = el.getBoundingClientRect(); if (r.width && (r.right > W + 1 || r.left < -1)) out.push((el.className || el.tagName) + ' ' + Math.round(r.left) + '-' + Math.round(r.right));
        });
        const t = document.querySelector('.tabs'); if (t && Math.abs(t.getBoundingClientRect().bottom - innerHeight) > 1) out.push('tab bar not at the bottom');
        return out;
      });
      expect(!bad.length, name + ' ' + what + ': everything fits ' + bad.slice(0, 4).join(' | '));
    };
    await page.goto(BASE); await page.waitForSelector('.tabs');
    expect(!(await page.evaluate(() => document.documentElement.classList.contains('sized'))), name + ': normal size changes nothing');

    // Pinch out with two real fingers.
    await settings('size');
    const cdp = await ctx.newCDPSession(page), mid = w / 2;
    const touch = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: d == null ? [] : [{ x: mid - d, y: 300, id: 1 }, { x: mid + d, y: 300, id: 2 }] });
    await touch('touchStart', 50); for (let d = 51; d <= 58; d++) await touch('touchMove', d); await touch('touchEnd');
    let s = await at(); expect(s.size > 1.1 && s.size < 1.2 && s.saved === 1, name + ': a pinch resizes, not locked yet (' + s.size + ')');
    expect(await page.evaluate(() => visualViewport.scale) === 1, name + ': the browser itself did not zoom');
    // Leaving without locking puts it back.
    await page.click('.tabs [data-tab=today]'); s = await at(); expect(s.size === 1, name + ': leaving without locking puts it back');

    for (const target of [1.3, 0.85, 1.15]) {
      await settings('size');
      for (let i = 0; i < 12; i++) { const now = (await at()).size; if (Math.abs(now - target) < 0.001) break; await page.click('[data-step="' + (now < target ? 1 : -1) + '"]'); }
      await page.click('[data-act=size-lock]'); s = await at(); expect(s.saved === target, name + ': locked at ' + target);
      await fits('size page at ' + target);
      if (target !== 0.85) await page.screenshot({ path: SHOTS + '/size-' + w + '-' + target + '.png' });
      await page.reload(); await page.waitForSelector('.tabs'); s = await at(); expect(s.size === target, name + ': still ' + target + ' after closing and reopening');
      await touch('touchStart', 50); for (let d = 51; d <= 80; d += 4) await touch('touchMove', d); await touch('touchEnd');
      expect((await at()).size === target && await page.evaluate(() => visualViewport.scale) === 1, name + ': a pinch anywhere else does nothing');
      await page.evaluate(() => { const n = document.querySelector('[data-act=news-close]'); if (n) n.click(); });
      await fits('Today at ' + target); await page.screenshot({ path: SHOTS + '/today-' + w + '-' + target + '.png' });
      for (const tab of ['calendar', 'goals']) { await page.click('.tabs [data-tab=' + tab + ']'); await fits(tab + ' at ' + target); }
      // The chart finds the day under the finger.
      await page.click('.goal-card'); await page.waitForSelector('.chart'); await fits('goal page at ' + target); {
        const last = await page.evaluate(() => { const c = document.querySelector('.chart'); c.scrollIntoView({ block: 'center' }); const r = c.querySelector('svg').getBoundingClientRect(); Deadline.views.chartTip(c, r.right - 2); const t = c.querySelector('.chart-tip').getBoundingClientRect(); return { x: +c.querySelector('.cursor').getAttribute('x1'), right: t.right, max: r.right, vb: c.querySelector('svg').viewBox.baseVal.width }; });
        expect(last.x === 256 && last.right <= last.max + 1, name + ': the chart reads the right day at ' + target + ' ' + JSON.stringify(last));
        // Older iPhones report positions inside a resized area in that area's own units: same answer.
        const old = await page.evaluate(() => { const real = Element.prototype.getBoundingClientRect, z = Deadline.store.size();
          Element.prototype.getBoundingClientRect = function () { const r = real.call(this), k = this.closest('.view') ? 1 / z : 1; return { left: r.left * k, right: r.right * k, width: r.width * k, top: r.top * k, bottom: r.bottom * k }; };
          const c = document.querySelector('.chart'), r = real.call(c.querySelector('svg')), at = x => { Deadline.views.chartTip(c, x); return +c.querySelector('.cursor').getAttribute('x1'); };
          const a = [at(r.left + r.width * 0.4), at(r.right - 2)]; Element.prototype.getBoundingClientRect = real; return a.concat([at(r.left + r.width * 0.4), at(r.right - 2)]); });
        expect(old[0] === old[2] && old[1] === old[3], name + ': and on older iPhones too');
      }
      await page.click('.tabs [data-tab=goals]');
      await page.click('.goal-switch'); await page.waitForSelector('.sheet'); await page.waitForTimeout(350);
      const sheet = await page.evaluate(() => { const r = document.querySelector('.sheet').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight }; });
      expect(sheet.top > 0 && Math.abs(sheet.bottom - sheet.h) < 2, name + ': the pop-up page fits at ' + target + ' ' + JSON.stringify(sheet));
      await page.click('.sheet-bg', { position: { x: 5, y: 5 } });
      await page.click('[data-act=new]').catch(() => {});
      if (await page.$('[data-act=kind]')) await page.click('[data-act=kind][data-kind=total]');
      if (await page.$('#ed')) {
        await fits('goal form at ' + target);
        const small = await page.evaluate(() => [...document.querySelectorAll('#ed input:not([type=checkbox]):not([type=radio]), #ed select')].filter(e => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) * (Deadline.store.size() < 1 ? 1 : Deadline.store.size()) < 16).length);
        expect(!small, name + ': fields stay at 16px or more at ' + target);
        const bar = await page.evaluate(() => { const r = document.querySelector('.savebar').getBoundingClientRect(); return [r.bottom, innerHeight]; });
        expect(bar[0] <= bar[1] + 1, name + ': Save bar is in view at ' + target);
        await page.click('[data-act=edit-cancel]');
      } else throw new Error('FAIL: goal form did not open');
      await page.click('.tabs [data-tab=today]');
    }
    await settings('size'); await page.click('[data-act=size-reset]'); await page.click('[data-act=size-lock]');
    expect((await at()).saved === 1 && !(await page.evaluate(() => document.documentElement.classList.contains('sized'))), name + ': Normal Size puts everything back');

    await settings('install'); await fits('Add to Home Screen'); await page.screenshot({ path: SHOTS + '/install-' + w + '.png' });
    await page.click('[data-act=install]');
    const sent = await page.evaluate(() => window.shared);
    expect(sent.length === 1 && Object.keys(sent[0]).join() === 'url' && sent[0].url === BASE, name + ': the button opens the share page with just the app address');
    expect(errs.length === 0, name + ': no page errors ' + errs.join()); await ctx.close();
  }
  console.log('ALL SIZE CHECKS PASSED'); await browser.close();
})().catch(e => { console.error(e.message); process.exit(1); });
