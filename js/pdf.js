// PDFs for a finished goal: the one-page certificate, and the full record (every day, week and month).
// Drawn as vectors with jsPDF, in black, white and red with dark grey cards. The PDF library and its
// fonts are only fetched the first time someone opens a completion report.
(function () {
  'use strict';
  var D = window.Deadline;
  var INK = '#0B0B0D', RED = '#E3111F', WHITE = '#FFFFFF', CARD = '#1D1F25', CARD_LINE = '#34373F';
  var MUTE = '#6B6F7A', SOFT = '#BFC2CA', RULE = '#E3E4E8', ZEBRA = '#F5F5F7', RED_DIM = '#F4B4B8', RED_DARK = '#6B1017', GREY = '#5A5E6A';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var W = 612, H = 792;   // US Letter, in points

  // ---------- loading ----------
  var loading = null;
  function loadScript(src) {
    return new Promise(function (done, fail) {
      if (window.jspdf) return done();
      var s = document.createElement('script');
      s.src = src; s.onload = function () { done(); }; s.onerror = function () { fail(new Error('Could not load the PDF maker')); };
      document.head.appendChild(s);
    });
  }
  function loadFont(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error('Could not load a font'); return r.arrayBuffer(); }).then(function (buf) {
      var bytes = new Uint8Array(buf), bin = '';
      for (var i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
      return btoa(bin);
    });
  }
  // Fetch the library and fonts once. Called when a report opens, so the buttons answer straight away.
  function ready() {
    if (!loading) {
      loading = Promise.all([loadScript('vendor/jspdf.umd.min.js'), loadFont('fonts/pdf/ChakraPetch-Regular.ttf'),
        loadFont('fonts/pdf/ChakraPetch-SemiBold.ttf'), loadFont('fonts/pdf/ChakraPetch-Bold.ttf')])
        .then(function (r) { return { regular: r[1], semi: r[2], bold: r[3] }; });
      loading.catch(function () { loading = null; });
    }
    return loading;
  }
  function newDoc(fonts, title) {
    var doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'letter', orientation: 'portrait', compress: true });
    [['regular', 'Regular'], ['semi', 'SemiBold'], ['bold', 'Bold']].forEach(function (f) {
      doc.addFileToVFS('ChakraPetch-' + f[1] + '.ttf', fonts[f[0]]);
      doc.addFont('ChakraPetch-' + f[1] + '.ttf', 'Chakra' + f[1], 'normal');
    });
    doc.setProperties({ title: title, creator: 'Deadline', author: 'Deadline' });
    return doc;
  }

  // ---------- words and numbers ----------
  function num(n, decimals) {
    if (n == null || !isFinite(n)) return '0';
    var d = decimals == null ? (Math.abs(n - Math.round(n)) > 1e-9 ? 1 : 0) : decimals;
    return Number(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: d });
  }
  function parts(key) { var p = key.split('-'); return { y: +p[0], m: +p[1] - 1, d: +p[2] }; }
  function date(key) { var p = parts(key); return MON[p.m] + ' ' + p.d + ', ' + p.y; }
  function shortDate(key) { var p = parts(key); return MON[p.m] + ' ' + p.d; }
  function plural(n, word) { return num(n) + ' ' + word + (n === 1 ? '' : 's'); }
  function signed(n) { var r = Math.round(n * 10) / 10; return (r > 0 ? '+' : r < 0 ? '-' : '') + num(Math.abs(r)); }

  // ---------- drawing ----------
  var FONT = { regular: 'ChakraRegular', semi: 'ChakraSemiBold', bold: 'ChakraBold' };
  // o: { font, size, color, align: 'left' | 'center' | 'right', space (letter spacing), max (shrink to fit this width), min }
  function widthOf(doc, s, space) { return doc.getTextWidth(s) + (space || 0) * Math.max(0, s.length - 1); }
  function text(doc, s, x, y, o) {
    s = String(s); o = o || {};
    var size = o.size || 10, space = o.space || 0;
    doc.setFont(FONT[o.font || 'regular'], 'normal'); doc.setFontSize(size); doc.setTextColor(o.color || INK);
    if (o.max) {
      var floor = o.min || Math.min(size, 7);
      while (size > floor && widthOf(doc, s, space) > o.max) { size -= 0.5; doc.setFontSize(size); }
      while (s.length > 4 && widthOf(doc, s, space) > o.max) s = s.slice(0, -4).replace(/\s+$/, '') + '...';
    }
    var w = widthOf(doc, s, space);
    var left = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
    doc.text(s, left, y, space ? { charSpace: space } : undefined);
    return { width: w, size: size };
  }
  // Two-colour wordmark: DEAD in ink (or white), LINE in red.
  function wordmark(doc, cx, y, size, onDark) {
    var space = size * 0.3;
    doc.setFont(FONT.bold, 'normal'); doc.setFontSize(size);
    var w1 = widthOf(doc, 'DEAD', space) + space, w2 = widthOf(doc, 'LINE', space), x = cx - (w1 + w2) / 2;
    text(doc, 'DEAD', x, y, { font: 'bold', size: size, space: space, color: onDark ? WHITE : INK });
    text(doc, 'LINE', x + w1, y, { font: 'bold', size: size, space: space, color: RED });
  }
  function arc(cx, cy, r, from, to) {
    var steps = Math.max(2, Math.ceil(Math.abs(to - from) / 4)), pts = [];
    for (var i = 0; i <= steps; i++) { var a = (from + (to - from) * i / steps) * Math.PI / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    return pts;
  }
  function path(doc, pts, style, closed) {
    var deltas = [];
    for (var i = 1; i < pts.length; i++) deltas.push([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]);
    doc.lines(deltas, pts[0][0], pts[0][1], [1, 1], style, !!closed);
  }
  function fill(doc, pts, color) { doc.setFillColor(color); path(doc, pts, 'F', true); }
  function stroke(doc, pts, color, width, dash) {
    doc.setDrawColor(color); doc.setLineWidth(width); doc.setLineCap('butt'); doc.setLineJoin('round');
    doc.setLineDashPattern(dash || [], 0); path(doc, pts, 'S', false); doc.setLineDashPattern([], 0);
  }
  function card(doc, x, y, w, h, r) { doc.setFillColor(CARD); doc.roundedRect(x, y, w, h, r == null ? 8 : r, r == null ? 8 : r, 'F'); }
  function rule(doc, x1, y, x2, color, width) { doc.setDrawColor(color || RULE); doc.setLineWidth(width || 0.6); doc.line(x1, y, x2, y); }
  // A slice of a donut, angles in degrees clockwise from the top.
  function slice(doc, cx, cy, outer, inner, from, to, color) {
    if (to - from < 0.01) return;
    fill(doc, arc(cx, cy, outer, from - 90, to - 90).concat(arc(cx, cy, inner, to - 90, from - 90)), color);
  }
  // The DL mark, the same drawing as the app icon. `bg` is the colour behind it (for the D's counter).
  var D_OUT = [[269.2, 346.8], [482.8, 346.8], [546.8, 410.8], [546.8, 546.8], [482.8, 610.8], [269.2, 610.8]];
  var D_IN = [[330, 407.6], [457.6, 407.6], [486, 436], [486, 521.6], [457.6, 550], [330, 550]];
  var L_SHAPE = [[567.6, 405.2], [628.4, 405.2], [628.4, 580.6], [592.6, 616.4], [754.8, 616.4], [694, 677.2], [445.8, 677.2], [567.6, 555.4]];
  function logo(doc, cx, cy, size, bg, onDark) {
    var k = size / 768, at = function (pts) { return pts.map(function (p) { return [cx + (p[0] - 512) * k, cy + (p[1] - 512) * k]; }); };
    stroke(doc, arc(cx, cy, 360 * k, 167, 270), onDark ? RED_DARK : RED_DIM, 44 * k);
    stroke(doc, arc(cx, cy, 360 * k, -90, 167), RED, 44 * k);
    var ink = onDark ? WHITE : INK;
    doc.setFillColor(ink); doc.circle(cx + (161.2 - 512) * k, cy + (593 - 512) * k, 34 * k, 'F');
    fill(doc, at(D_OUT), ink); fill(doc, at(D_IN), bg); fill(doc, at(L_SHAPE), ink);
  }
  function label(doc, s, x, y, o) { return text(doc, s.toUpperCase(), x, y, Object.assign({ font: 'semi', size: 7, space: 1.4, color: RED }, o || {})); }

  // ---------- the certificate ----------
  // r: a report from DeadlineReport.build. o: { owner: the person's name or '', issuedKey: 'YYYY-MM-DD' }
  function drawCertificate(doc, r, o) {
    var M = 56, CW = W - M * 2, cx = W / 2, reached = r.reached;

    // Frame: a black keyline, a red hairline inside it, and red corner brackets.
    doc.setDrawColor(INK); doc.setLineWidth(1.4); doc.rect(20, 20, W - 40, H - 40);
    doc.setDrawColor(RED); doc.setLineWidth(0.6); doc.rect(26, 26, W - 52, H - 52);
    [[32, 32, 1, 1], [W - 32, 32, -1, 1], [32, H - 32, 1, -1], [W - 32, H - 32, -1, -1]].forEach(function (c) {
      stroke(doc, [[c[0] + 22 * c[2], c[1]], [c[0], c[1]], [c[0], c[1] + 22 * c[3]]], RED, 2.6);
    });

    logo(doc, cx, 92, 74, WHITE, false);
    wordmark(doc, cx, 152, 15, false);
    label(doc, reached ? 'Official goal achievement' : 'Official goal record', cx, 184, { align: 'center', size: 8, space: 2.6 });
    text(doc, reached ? 'Certificate of Completion' : 'Final Report', cx, 218, { font: 'bold', size: 30, align: 'center' });
    rule(doc, cx - 30, 232, cx + 30, RED, 1.6);
    var who = o.owner ? o.owner + ' ' : '';
    text(doc, reached ? (o.owner ? 'This certifies that ' + o.owner + ' set this goal, did the work and finished it.' : 'This certifies that this goal was set, worked for and finished.')
      : (o.owner ? 'This records the goal ' + who + 'set and how far it went.' : 'This records the goal that was set and how far it went.'),
      cx, 256, { size: 10.5, color: MUTE, align: 'center', max: CW });

    // Goal name on the left, the number on the right.
    card(doc, M, 274, CW, 106, 10);
    var split = M + CW - 190;
    label(doc, 'Goal', M + 22, 300);
    text(doc, r.name, M + 22, 334, { font: 'bold', size: 27, color: WHITE, max: split - M - 44, min: 13 });
    text(doc, date(r.startKey) + ' to ' + date(r.endKey) + '  ·  ' + plural(r.totalDays, 'day'), M + 22, 358, { size: 9, color: SOFT, max: split - M - 44 });
    doc.setDrawColor(CARD_LINE); doc.setLineWidth(0.8); doc.line(split, 292, split, 362);
    label(doc, 'Completed', M + CW - 22, 300, { align: 'right' });
    text(doc, num(r.done), M + CW - 22, 336, { font: 'bold', size: 36, color: RED, align: 'right', max: 150, min: 16 });
    text(doc, r.unit, M + CW - 22, 352, { font: 'semi', size: 10, color: WHITE, align: 'right', max: 150 });
    text(doc, (r.over > 0 ? num(r.percent, 0) + '% of the ' : 'of the ') + num(r.target) + ' goal', M + CW - 22, 366, { size: 8, color: SOFT, align: 'right', max: 150 });

    text(doc, r.headline, cx, 410, { font: 'bold', size: 18, align: 'center', max: CW });
    text(doc, reached ? 'Completed ' + date(r.finishedKey) + '  ·  ' + plural(r.daysTaken, 'day') + ' from start to finish'
      : 'Deadline passed ' + date(r.endKey) + '  ·  ' + num(r.short) + ' ' + r.unit + ' short', cx, 427, { size: 10, color: MUTE, align: 'center', max: CW });

    // Donut: how the days went.
    var top = 446, dh = 164, dw = 190;
    card(doc, M, top, dw, dh);
    label(doc, 'How the days went', M + 16, top + 22);
    var c = r.counts, all = r.counted || 1, dcx = M + dw / 2, dcy = top + 82, a1 = c.hit / all * 360, a2 = a1 + c.partial / all * 360;
    if (!r.counted) slice(doc, dcx, dcy, 44, 30, 0, 360, GREY);
    slice(doc, dcx, dcy, 44, 30, 0, a1, RED); slice(doc, dcx, dcy, 44, 30, a1, a2, WHITE); slice(doc, dcx, dcy, 44, 30, a2, 360, GREY);
    // Hairline gaps between the slices.
    if (r.counted && c.hit !== all) [0, a1, a2].forEach(function (a) {
      var rad = (a - 90) * Math.PI / 180;
      stroke(doc, [[dcx + 29 * Math.cos(rad), dcy + 29 * Math.sin(rad)], [dcx + 45 * Math.cos(rad), dcy + 45 * Math.sin(rad)]], CARD, 1.4);
    });
    text(doc, num(r.hitRate, 0) + '%', dcx, dcy + 5, { font: 'bold', size: 17, color: WHITE, align: 'center' });
    text(doc, 'days hit', dcx, dcy + 16, { size: 6.5, color: SOFT, align: 'center' });
    var legend = [[RED, num(c.hit) + ' hit'], [WHITE, num(c.partial) + ' partial'], [GREY, num(c.missed) + ' missed']];
    doc.setFont(FONT.regular, 'normal'); doc.setFontSize(7.5);
    var lw = legend.reduce(function (n, l) { return n + 9 + doc.getTextWidth(l[1]); }, 0) + 20, lx = dcx - lw / 2;
    legend.forEach(function (l) {
      doc.setFillColor(l[0]); doc.circle(lx + 3, top + dh - 19.5, 2.6, 'F');
      lx += 9 + text(doc, l[1], lx + 9, top + dh - 17, { size: 7.5, color: SOFT }).width + 10;
    });

    // Six numbers.
    var gx = M + dw + 10, gap = 8, tw = (CW - dw - 10 - gap * 2) / 3, th = (dh - gap) / 2;
    var tiles = [
      ['Days hit', num(c.hit), 'of ' + plural(r.counted, 'active day')],
      ['Days missed', num(c.missed), c.partial ? 'plus ' + num(c.partial) + ' partial' : 'nothing logged'],
      ['Days off', num(c.off), 'planned rest'],
      ['Longest streak', num(r.longestStreak), r.longestStreak === 1 ? 'day in a row' : 'days in a row'],
      ['Best day', num(r.best.amount), r.best.key ? date(r.best.key) : ''],
      ['Daily average', num(r.average, r.decimals), 'per active day']
    ];
    tiles.forEach(function (t, i) {
      var x = gx + (i % 3) * (tw + gap), y = top + Math.floor(i / 3) * (th + gap);
      card(doc, x, y, tw, th);
      label(doc, t[0], x + 12, y + 20, { size: 6.5, space: 1.1, max: tw - 20 });
      text(doc, t[1], x + 12, y + 48, { font: 'bold', size: 21, color: WHITE, max: tw - 22, min: 11 });
      text(doc, t[2], x + 12, y + 63, { size: 7.5, color: SOFT, max: tw - 20 });
    });

    // Running total against the steady pace.
    var ctop = top + dh + 10, ch = 104;
    card(doc, M, ctop, CW, ch);
    label(doc, 'Progress over time', M + 16, ctop + 22);
    var days = r.days, px = M + 18, pw = CW - 36 - 64, py = ctop + 34, ph = ch - 34 - 22;
    var high = Math.max(r.target, r.done, 1), step = Math.max(1, Math.ceil(days.length / 240)), you = [], pace = [];
    days.forEach(function (d, i) {
      if (i % step && i !== days.length - 1) return;
      var x = px + (days.length > 1 ? i / (days.length - 1) : 1) * pw;
      you.push([x, py + ph - d.cum / high * ph]); pace.push([x, py + ph - d.pace / high * ph]);
    });
    doc.setDrawColor(CARD_LINE); doc.setLineWidth(0.6); doc.line(px, py + ph, px + pw, py + ph);
    if (pace.length > 1) { stroke(doc, pace, SOFT, 0.8, [2.5, 2.5]); stroke(doc, you, RED, 1.8); }
    var end = you[you.length - 1] || [px + pw, py];
    doc.setFillColor(WHITE); doc.circle(end[0], end[1], 2.6, 'F');
    text(doc, num(r.done), end[0] + 8, Math.max(py + 6, end[1] + 3), { font: 'bold', size: 9, color: WHITE, max: 56 });
    text(doc, shortDate(r.startKey), px, ctop + ch - 9, { size: 7, color: SOFT });
    text(doc, shortDate(r.lastKey), px + pw, ctop + ch - 9, { size: 7, color: SOFT, align: 'right' });
    var key = text(doc, 'You', M + CW - 16, ctop + 22, { size: 7, color: SOFT, align: 'right' }).width;
    stroke(doc, [[M + CW - 34 - key, ctop + 19.5], [M + CW - 20 - key, ctop + 19.5]], RED, 1.8);
    var key2 = text(doc, 'Steady pace', M + CW - 44 - key, ctop + 22, { size: 7, color: SOFT, align: 'right' }).width;
    stroke(doc, [[M + CW - 62 - key - key2, ctop + 19.5], [M + CW - 48 - key - key2, ctop + 19.5]], SOFT, 0.8, [2.5, 2.5]);

    text(doc, 'Issued ' + date(o.issuedKey), M, 750, { size: 8, color: MUTE });
    wordmark(doc, cx, 750, 8, false);
    text(doc, 'deadline.roveloper.com', M + CW, 750, { size: 8, color: MUTE, align: 'right' });
  }

  // ---------- the full record ----------
  var RESULT = { hit: 'Hit', partial: 'Partial', missed: 'Missed', off: 'Day off', free: 'Nothing due' };
  function drawRecord(doc, r, o) {
    var M = 44, CW = W - M * 2, y = 0, BOTTOM = H - 54;
    function need(space) { if (y + space > BOTTOM) { doc.addPage(); y = 50; return true; } return false; }

    // Cover block.
    logo(doc, M + 17, 55, 34, WHITE, false);
    doc.setFont(FONT.bold, 'normal'); doc.setFontSize(13);
    wordmark(doc, M + 44 + (widthOf(doc, 'DEAD', 3.9) + 3.9 + widthOf(doc, 'LINE', 3.9)) / 2, 60, 13, false);
    label(doc, 'Goal record', M + CW, 58, { align: 'right', size: 8, space: 2.2 });
    rule(doc, M, 80, M + CW, INK, 1.2);
    text(doc, r.name, M, 114, { font: 'bold', size: 24, max: CW, min: 13 });
    text(doc, num(r.target) + ' ' + r.unit + '  ·  ' + date(r.startKey) + ' to ' + date(r.endKey) + (o.owner ? '  ·  ' + o.owner : ''), M, 132, { size: 10, color: MUTE, max: CW });
    card(doc, M, 146, CW, 66);
    var c = r.counts, stats = [['Completed', num(r.done), r.unit], ['Result', r.reached ? 'Reached' : num(r.percent, 0) + '%', r.headline],
      ['Days hit', num(c.hit), 'of ' + num(r.counted) + ' active'], ['Missed', num(c.missed), c.partial ? '+ ' + num(c.partial) + ' partial' : 'days'],
      ['Days off', num(c.off), 'planned rest'], ['Best streak', num(r.longestStreak), 'days in a row']];
    stats.forEach(function (s, i) {
      var x = M + 14 + i * (CW - 14) / 6, w = (CW - 14) / 6 - 10;
      label(doc, s[0], x, 164, { size: 6.2, space: 1 });
      text(doc, s[1], x, 187, { font: 'bold', size: 16, color: i === 0 ? RED : WHITE, max: w, min: 9 });
      text(doc, s[2], x, 200, { size: 6.8, color: SOFT, max: w });
    });
    y = 240;

    // A table that carries its header onto each new page. cols: [{ title, w (share of the width), align, value(row), color(row), font(row) }]
    function table(title, note, cols, rows, o2) {
      o2 = o2 || {};
      var total = cols.reduce(function (n, col) { return n + col.w; }, 0), x = M, RH = 15;
      cols.forEach(function (col) { col.x = x; col.px = col.w / total * CW; x += col.px; });
      function head(again) {
        text(doc, title + (again ? ' (continued)' : ''), M, y, { font: 'bold', size: 13 });
        if (note && !again) text(doc, note, M + CW, y, { size: 8, color: MUTE, align: 'right' });
        y += 9;
        doc.setFillColor(CARD); doc.roundedRect(M, y, CW, 18, 3, 3, 'F');
        cols.forEach(function (col) {
          text(doc, col.title.toUpperCase(), col.align === 'right' ? col.x + col.px - 8 : col.x + 8, y + 12, { font: 'semi', size: 6.3, space: 0.8, color: WHITE, align: col.align });
        });
        y += 18;
      }
      need(70); head(false);
      var stripe = 0;
      rows.forEach(function (row) {
        if (need(RH + 2)) { head(true); stripe = 0; }
        if (row.group) {            // a month heading inside the daily table
          doc.setFillColor(WHITE); rule(doc, M, y + RH + 3.5, M + CW, INK, 0.8);
          text(doc, row.group, M + 8, y + 13, { font: 'bold', size: 9 });
          text(doc, row.note, M + CW - 8, y + 13, { font: 'semi', size: 8, color: MUTE, align: 'right' });
          y += RH + 4; stripe = 0; return;
        }
        if (stripe++ % 2) { doc.setFillColor(ZEBRA); doc.rect(M, y, CW, RH, 'F'); }
        cols.forEach(function (col) {
          var v = col.value(row);
          if (col.dot) { doc.setFillColor(col.dot(row)); doc.circle(col.x + 11, y + RH / 2, 2.4, 'F'); }
          text(doc, v, col.align === 'right' ? col.x + col.px - 8 : col.x + (col.dot ? 19 : 8), y + 10.6,
            { font: col.font ? col.font(row) : 'regular', size: 8.4, color: col.color ? col.color(row) : INK, align: col.align, max: col.px - (col.dot ? 24 : 12) });
        });
        y += RH;
      });
      if (o2.total) {
        need(RH + 4); rule(doc, M, y + 1, M + CW, INK, 0.8);
        cols.forEach(function (col, i) {
          var v = o2.total[i]; if (v == null) return;
          text(doc, v, col.align === 'right' ? col.x + col.px - 8 : col.x + 8, y + 13, { font: 'bold', size: 8.6, align: col.align });
        });
        y += RH + 4;
      }
      y += 22;
    }
    var right = 'right', bold = function () { return 'semi'; };
    var diff = { title: 'Difference', w: 12, align: right, value: function (p) { return signed(p.done - p.planned); },
      color: function (p) { return p.done - p.planned < -0.05 ? RED : INK; } };
    var periodCols = function (first, firstW) {
      return [first,
        { title: 'Planned', w: 12, align: right, value: function (p) { return num(p.planned); }, color: function () { return MUTE; } },
        { title: 'Done', w: 12, align: right, value: function (p) { return num(p.done); }, font: bold }, diff,
        { title: 'Hit', w: 7, align: right, value: function (p) { return num(p.hit); } },
        { title: 'Partial', w: 8, align: right, value: function (p) { return num(p.partial); } },
        { title: 'Missed', w: 8, align: right, value: function (p) { return num(p.missed); } },
        { title: 'Off', w: 6, align: right, value: function (p) { return num(p.off); } },
        { title: 'Running total', w: 15, align: right, value: function (p) { return num(p.cum); }, font: bold }];
    };
    var planned = r.months.reduce(function (n, m) { return n + m.planned; }, 0);
    var totals = [null, num(planned), num(r.done), signed(r.done - planned), num(c.hit), num(c.partial), num(c.missed), num(c.off), num(r.done)];
    table('By month', 'Planned is the steady pace to the deadline', periodCols({ title: 'Month', w: 20, value: function (p) { return p.label; }, font: bold }),
      r.months, { total: ['Whole goal'].concat(totals.slice(1)) });
    table('By week', plural(r.weeks.length, 'week'), periodCols({ title: 'Week', w: 20, value: function (p) {
      return p.label + '  ·  ' + shortDate(p.startKey) + (p.endKey === p.startKey ? '' : ' to ' + shortDate(p.endKey)); } }),
      r.weeks, { total: ['Whole goal'].concat(totals.slice(1)) });

    // Every day, grouped under its month.
    var dayRows = [], mi = 0;
    r.days.forEach(function (d) {
      var p = parts(d.key);
      if (!dayRows.length || parts(dayRows[dayRows.length - 1].key || d.key).m !== p.m || dayRows[dayRows.length - 1].group) {
        if (!dayRows.length || !dayRows[dayRows.length - 1].group) {
          var m = r.months[mi++];
          if (m) dayRows.push({ group: m.label, note: num(m.done) + ' of ' + num(m.planned) + ' planned  ·  ' + num(m.hit) + ' hit, ' + num(m.missed) + ' missed, ' + num(m.off) + ' off' });
        }
      }
      dayRows.push(d);
    });
    var tone = { hit: RED, partial: MUTE, missed: INK, off: SOFT, free: SOFT };
    table('Every day', plural(r.days.length, 'day'), [
      { title: 'Date', w: 24, value: function (d) { var p = parts(d.key); return DOW[d.dow] + ', ' + MON[p.m] + ' ' + p.d + ', ' + p.y; } },
      { title: 'Target', w: 14, align: right, value: function (d) { return d.status === 'off' || d.status === 'free' ? '-' : num(d.target); }, color: function () { return MUTE; } },
      { title: 'Done', w: 14, align: right, value: function (d) { return d.done ? num(d.done) : '-'; }, font: bold },
      { title: 'Difference', w: 14, align: right, value: function (d) { return d.status === 'off' || d.status === 'free' ? '-' : signed(d.done - d.target); },
        color: function (d) { return d.status !== 'off' && d.done - d.target < -0.05 ? RED : INK; } },
      { title: 'Running total', w: 17, align: right, value: function (d) { return num(d.cum); } },
      { title: 'Result', w: 17, value: function (d) { return RESULT[d.status]; }, dot: function (d) { return tone[d.status]; },
        font: function (d) { return d.status === 'hit' || d.status === 'missed' ? 'semi' : 'regular'; },
        color: function (d) { return d.status === 'hit' ? RED : d.status === 'missed' ? INK : MUTE; } }
    ], dayRows);

    // Page footers, once the page count is known.
    var pages = doc.getNumberOfPages();
    for (var i = 1; i <= pages; i++) {
      doc.setPage(i);
      rule(doc, M, H - 40, M + CW, RULE, 0.6);
      text(doc, 'DEADLINE  ·  Goal record  ·  ' + r.name, M, H - 27, { size: 7.5, color: MUTE, max: CW - 150 });
      text(doc, 'Issued ' + date(o.issuedKey) + '  ·  Page ' + i + ' of ' + pages, M + CW, H - 27, { size: 7.5, color: MUTE, align: 'right' });
    }
  }

  // ---------- making and saving ----------
  function fileName(r, kind) {
    var slug = (r.name || 'goal').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'goal';
    return 'deadline-' + slug + (kind === 'record' ? '-record' : r.reached ? '-certificate' : '-report') + '.pdf';
  }
  // kind: 'certificate' | 'record'. Resolves to { blob, name }.
  function make(kind, r, o) {
    o = Object.assign({ owner: '', issuedKey: D.engine.localTodayKey() }, o || {});
    return ready().then(function (fonts) {
      var doc = newDoc(fonts, r.name + (kind === 'record' ? ' record' : ' certificate'));
      (kind === 'record' ? drawRecord : drawCertificate)(doc, r, o);
      return { blob: doc.output('blob'), name: fileName(r, kind) };
    });
  }
  // On a phone, hand the file to the share sheet (Save to Files, Print, Messages). Elsewhere, download it.
  function save(file) {
    var asFile = null;
    try { asFile = new File([file.blob], file.name, { type: 'application/pdf' }); } catch (e) { /* older browsers */ }
    if (asFile && navigator.maxTouchPoints > 0 && navigator.canShare && navigator.canShare({ files: [asFile] })) {
      return navigator.share({ files: [asFile], title: file.name }).catch(function (e) { if (!e || e.name !== 'AbortError') download(file); });
    }
    download(file); return Promise.resolve();
  }
  function download(file) {
    var link = document.createElement('a');
    link.href = URL.createObjectURL(file.blob); link.download = file.name;
    document.body.appendChild(link); link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); link.remove(); }, 60000);
  }

  D.pdf = { ready: ready, make: make, save: save };
})();
