// The header and the tab bar never move. Only the middle of the app scrolls and bounces.
// Run with a static server on :8765:  python3 -m http.server 8765 &  node tests/e2e/scroll.e2e.js
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '/tmp/scroll-shots';
require('fs').mkdirSync(SHOTS, { recursive: true });
const expect = (ok, what) => { if (!ok) throw new Error('FAIL: ' + what); console.log('ok:', what); };
const GOAL = { currentId: 'g1', goals: [{ id: 'g1', name: '10,000 Push-Ups', unit: '', target: 10000, start: '2027-01-01', end: '2027-04-30',
  cadences: ['week', 'month'], weekStart: 1, custom: [], offDays: [], catchUp: 'spread', restDays: {}, more: {}, logs: { '2027-02-09': 300 } }] };

(async () => {
  const browser = await chromium.launch();
  const errs = [];
  for (const size of [{ width: 390, height: 844 }, { width: 375, height: 667 }, { width: 430, height: 932 }]) {
    const ctx = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await ctx.route('**/js/config.js', r => r.fulfill({ body: "window.DEADLINE_CLOUD = { url: '', key: '', push: '' };", contentType: 'text/javascript' }));
    const page = await ctx.newPage(); page.on('pageerror', e => errs.push(e.message));
    await page.clock.setFixedTime(new Date('2027-02-10T09:00:00'));
    await page.goto(BASE);
    await page.evaluate(g => { localStorage.setItem('deadline.v1', JSON.stringify(g)); localStorage.setItem('deadline.seenVersion', Deadline.settings.APP_VERSION); }, GOAL);
    await page.reload(); await page.waitForSelector('.card.today');
    const tag = size.width + 'x' + size.height;
    const bars = () => page.evaluate(() => {
      const t = document.querySelector('.top').getBoundingClientRect(), n = document.querySelector('.tabs').getBoundingClientRect(), m = document.querySelector('#app > main.view');
      const r = m.getBoundingClientRect();
      return { top: t.top, headBottom: t.bottom, tabsTop: n.top, tabsBottom: n.bottom, h: innerHeight, mainTop: r.top, mainBottom: r.bottom, st: m.scrollTop, max: m.scrollHeight - m.clientHeight, pageY: scrollY,
        docExtra: document.scrollingElement.scrollHeight - innerHeight, bodyExtra: document.body.scrollHeight - innerHeight };
    });
    const pinned = (b, when) => expect(b.top === 0 && Math.abs(b.tabsBottom - b.h) < 0.5 && b.pageY === 0, tag + ': header at the very top and tab bar at the very bottom ' + when);

    // What iOS checks before blurring the top edge: the box 4px below the top middle, walking up to the first
    // fixed or sticky box that spans the screen, must give a plain background colour on the way.
    const edge = () => page.evaluate(() => {
      document.documentElement.style.setProperty('--safe-t', '62px');
      let el = document.elementFromPoint(innerWidth / 2, 4), found = null;
      // Only a fixed box counts here: a sticky one counts on an iPhone only while it is stuck to the screen.
      while (el && el !== document.body && el !== document.documentElement) {
        const cs = getComputedStyle(el), r = el.getBoundingClientRect();
        if (cs.backdropFilter && cs.backdropFilter !== 'none') { found = { glass: true }; break; }
        if (cs.position === 'fixed') {
          const solid = !/rgba\(.*, 0(\.0\d*)?\)$/.test(cs.backgroundColor) && cs.backgroundColor !== 'transparent';
          found = { box: el.id || el.className, colour: solid && r.width >= innerWidth * 0.9 && r.height > 10 && r.top <= 0 ? cs.backgroundColor : null }; break;
        }
        el = el.parentElement;
      }
      document.documentElement.style.removeProperty('--safe-t');
      return found || {};
    });
    for (const tab of ['today', 'calendar', 'goals', 'settings']) {
      if (tab === 'settings') await page.click('.gear'); else await page.click('.tabs [data-tab=' + tab + ']');
      await page.waitForTimeout(80);
      let b = await bars();
      pinned(b, 'on ' + tab);
      const e = await edge();
      expect(!e.glass && e.colour, tag + ': iOS finds a solid colour at the top edge on ' + tab + ', so no blur (' + JSON.stringify(e) + ')');
      expect(b.docExtra <= 0 && b.bodyExtra <= 0, tag + ': the page itself has nothing to scroll on ' + tab);
      expect(Math.abs(b.mainTop - b.headBottom) < 0.5 && Math.abs(b.mainBottom - b.tabsTop) < 0.5, tag + ': the scrolling part sits exactly between the two bars on ' + tab);
      expect(b.max >= 1, tag + ': ' + tab + ' can always bounce (it scrolls by ' + b.max + ')');
      // Try to drag the whole page: nothing may move.
      await page.evaluate(() => { window.scrollTo(0, 400); document.documentElement.scrollTop = 400; document.body.scrollTop = 400; });
      pinned(await bars(), 'after trying to scroll the whole page on ' + tab);
      // Real finger swipes, well past both ends.
      const cdp = await ctx.newCDPSession(page);
      // One finger drag from y to y, then let go. Repeated until the content stops moving.
      const drag = async (from, to) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: size.width / 2, y: from }] });
        for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: size.width / 2, y: from + (to - from) * i / 12 }] }); await page.waitForTimeout(12); }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(450);
      };
      const lo = Math.round(b.headBottom + 30), hi = Math.round(b.tabsTop - 30);
      const swipe = async d => { let prev = -1; for (let i = 0; i < 12; i++) { await drag(d < 0 ? hi : lo, d < 0 ? lo : hi); const now = (await bars()).st; const mid = await bars(); if (!(mid.top === 0 && Math.abs(mid.tabsBottom - mid.h) < 0.5 && mid.pageY === 0)) throw new Error('FAIL: bars moved mid-swipe on ' + tab); if (now === prev) break; prev = now; } };
      await swipe(-(b.max + 900)); await page.waitForTimeout(500);
      b = await bars();
      pinned(b, 'after swiping hard to the bottom of ' + tab);
      expect(Math.abs(b.st - b.max) <= 1, tag + ': the swipe reached the end of ' + tab + ' (' + b.st + ' of ' + b.max + ')');
      const last = await page.evaluate(() => { const m = document.querySelector('#app > main.view'); const kids = [...m.children]; const r = kids[kids.length - 1].getBoundingClientRect(); return r.bottom; });
      expect(last <= b.tabsTop + 0.5, tag + ': the last thing on ' + tab + ' clears the tab bar');
      await swipe(b.max + 900); await page.waitForTimeout(500);
      b = await bars();
      pinned(b, 'after swiping hard back to the top of ' + tab);
      expect(b.st === 0, tag + ': back at the top of ' + tab);
      await cdp.detach();
    }

    // What a bounce looks like: push the scrolling content 130px past each end, as the iPhone does, and look.
    if (size.width === 390) {
      for (const theme of ['black', 'light']) {
        await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
        await page.click('.tabs [data-tab=today]'); await page.waitForTimeout(80);
        const push = px => page.evaluate(px => { const m = document.querySelector('#app > main.view'); if (px < 0) m.scrollTop = m.scrollHeight; else m.scrollTop = 0; [...m.children].forEach(c => { c.style.transform = px ? 'translateY(' + px + 'px)' : ''; }); }, px);
        await push(130); pinned(await bars(), 'while bounced at the top (' + theme + ')'); await page.screenshot({ path: SHOTS + '/bounce-top-' + theme + '.png' });
        await push(-130); pinned(await bars(), 'while bounced at the bottom (' + theme + ')'); await page.screenshot({ path: SHOTS + '/bounce-bottom-' + theme + '.png' });
        await push(0);
      }
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'black'));
      // Sheets and the goal form
      await page.click('.tabs [data-tab=today]'); await page.click('.goal-switch'); await page.waitForSelector('.sheet');
      pinned(await bars(), 'with a sheet open');
      await page.reload(); await page.waitForSelector('.card.today');
      await page.click('.tabs [data-tab=goals]'); 
      const ed = await page.evaluate(() => { const m = Deadline.scroller(); return !!m; });
      expect(ed, 'the app knows its scrolling part');
    }
    // The goal form: Close and Save are whole, on the bottom edge, at the top of the form and at its end.
    await page.click('.tabs [data-tab=goals]'); await page.click('[data-act=open-goal]'); await page.click('[data-act=edit]'); await page.waitForSelector('.savebar');
    const bar = () => page.evaluate(() => { const r = document.querySelector('.savebar').getBoundingClientRect(), b = [...document.querySelectorAll('.savebar button')].map(x => x.getBoundingClientRect()); const m = Deadline.scroller(); return { top: r.top, bottom: r.bottom, h: innerHeight, btnBottom: Math.max(...b.map(x => x.bottom)), btnH: Math.min(...b.map(x => x.height)), max: m.scrollHeight - m.clientHeight, pageExtra: document.documentElement.scrollHeight - innerHeight }; });
    const fe = await edge();
    expect(!fe.glass && fe.colour, tag + ': iOS finds a solid colour at the top edge of the goal form too (' + JSON.stringify(fe) + ')');
    let sb = await bar();
    expect(Math.abs(sb.bottom - sb.h) < 0.5 && sb.btnBottom <= sb.h && sb.btnH >= 40, tag + ': Close and Save are whole and on the bottom edge of the goal form');
    expect(sb.pageExtra <= 0, tag + ': the goal form page itself has nothing to scroll');
    await page.evaluate(() => { const m = Deadline.scroller(); m.scrollTop = Math.round((m.scrollHeight - m.clientHeight) / 2); });
    sb = await bar();
    expect(Math.abs(sb.bottom - sb.h) < 0.5 && sb.btnBottom <= sb.h, tag + ': they stay there while the form scrolls');
    await page.screenshot({ path: SHOTS + '/form-' + tag + '.png' });
    await page.evaluate(() => { const m = Deadline.scroller(); m.scrollTop = m.scrollHeight; });
    sb = await bar();
    expect(sb.btnBottom <= sb.h && sb.top >= 0, tag + ': and they are whole at the end of the form');
    await page.screenshot({ path: SHOTS + '/form-end-' + tag + '.png' });
    await ctx.close();
  }
  expect(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log('ALL SCROLL CHECKS PASSED');
  await browser.close();
})().catch(e => { console.error(e.message); process.exit(1); });
