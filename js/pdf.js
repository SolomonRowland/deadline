// PDFs for a finished goal: the one-page sideways certificate, and the full record (every day, week and month).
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
  function newDoc(fonts, title, sideways) {
    var doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'letter', orientation: sideways ? 'landscape' : 'portrait', compress: true });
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

  // A small heading that has to fit: the letters move closer together first, then shrink a little.
  function fitLabel(doc, s, x, y, size, space, max) {
    doc.setFont(FONT.semi, 'normal'); doc.setFontSize(size);
    if (widthOf(doc, s.toUpperCase(), space) > max) space = space * 0.45;
    label(doc, s, x, y, { size: size, space: space, max: max, min: 4.6 });
  }

  // ---------- the certificate ----------
  // One sideways Letter page: a dark panel with the logo, goal and total on the left, the certificate and its numbers on the right.
  // r: a report from DeadlineReport.build. o: { owner: the person's name or '', issuedKey: 'YYYY-MM-DD' }
  function frame(doc, w, h, a, b) {
    doc.setDrawColor(INK); doc.setLineWidth(1.3); doc.rect(a, a, w - a * 2, h - a * 2);
    doc.setDrawColor(RED); doc.setLineWidth(0.6); doc.rect(b, b, w - b * 2, h - b * 2);
  }
  // The ring is the goal itself: full when it was finished. Good and bad days are plain numbers under it.
  function ringAt(doc, r, cx, cy, ro, ri) {
    var a = Math.max(0, Math.min(100, r.ring)) * 3.6;
    slice(doc, cx, cy, ro, ri, 0, 360, GREY);
    slice(doc, cx, cy, ro, ri, 0, a, RED);
    text(doc, num(Math.floor(r.ring + 1e-6), 0) + '%', cx, cy + ri * 0.17, { font: 'bold', size: ri * 0.56, color: WHITE, align: 'center' });
    text(doc, r.kind === 'event' && r.reached ? 'done' : 'of the goal', cx, cy + ri * 0.17 + ri * 0.36, { size: Math.max(5, ri * 0.22), color: SOFT, align: 'center' });
  }
  function unitOf(r, n) { return num(n) === '1' ? window.DeadlineNotify.singular(r.unit) : r.unit; }
  function daysLine(r) {
    var c = r.counts;
    return r.kind === 'count' ? num(r.done) + ' of ' + num(r.target) + ' ' + unitOf(r, r.target)
      : num(c.hit) + ' hit  ·  ' + num(c.partial) + ' partial  ·  ' + num(c.missed) + ' missed' + (c.off ? '  ·  ' + num(c.off) + ' off' : '');
  }
  function tile(doc, x, y, w, h, t, s) {
    s = s || 1; card(doc, x, y, w, h, 7);
    fitLabel(doc, t[0], x + 11 * s, y + h * 0.26, 6.3 * s, 1 * s, w - 18 * s);
    text(doc, t[1], x + 11 * s, y + h * 0.62, { font: 'bold', size: 20 * s, color: WHITE, max: w - 20 * s, min: 9 });
    text(doc, t[2], x + 11 * s, y + h * 0.83, { size: 7.2 * s, color: SOFT, max: w - 18 * s });
  }
  function tilesOf(r) {
    return window.DeadlineReport.tiles(r, { num: num, date: date, short: shortDate });
  }
  function chartAt(doc, r, x, y, w, h) {
    card(doc, x, y, w, h);
    label(doc, 'Progress over time, by ' + (r.days.length <= 14 ? 'day' : r.days.length <= 62 ? 'week' : r.days.length <= 730 ? 'month' : r.days.length <= 1830 ? 'quarter' : 'year'), x + 14, y + 19);
    var days = r.days, px = x + 16, pw = w - 32 - 58, py = y + 28, ph = h - 28 - 20;
    var high = Math.max(r.target, r.done, 1), step = Math.max(1, Math.ceil(days.length / 240)), you = [], pace = [];
    days.forEach(function (d, i) {
      if (i % step && i !== days.length - 1) return;
      var xx = px + (days.length > 1 ? i / (days.length - 1) : 1) * pw;
      you.push([xx, py + ph - d.cum / high * ph]); pace.push([xx, py + ph - d.pace / high * ph]);
    });
    doc.setDrawColor(CARD_LINE); doc.setLineWidth(0.6); doc.line(px, py + ph, px + pw, py + ph);
    if (pace.length > 1) { stroke(doc, pace, SOFT, 0.8, [2.5, 2.5]); stroke(doc, you, RED, 1.8); }
    var end = you[you.length - 1] || [px + pw, py];
    doc.setFillColor(WHITE); doc.circle(end[0], end[1], 2.6, 'F');
    text(doc, num(r.done), end[0] + 8, Math.max(py + 6, end[1] + 3), { font: 'bold', size: 9, color: WHITE, max: 52 });
    var k1 = text(doc, 'You', x + w - 14, y + 19, { size: 7, color: SOFT, align: 'right' }).width;
    stroke(doc, [[x + w - 32 - k1, y + 16.5], [x + w - 18 - k1, y + 16.5]], RED, 1.8);
    var k2 = text(doc, 'Steady Pace', x + w - 42 - k1, y + 19, { size: 7, color: SOFT, align: 'right' }).width;
    stroke(doc, [[x + w - 60 - k1 - k2, y + 16.5], [x + w - 46 - k1 - k2, y + 16.5]], SOFT, 0.8, [2.5, 2.5]);
    // Along the bottom: days for a short goal, then weeks, months, quarters or years as the goal gets longer.
    var n = days.length, by = n <= 14 ? 'day' : n <= 62 ? 'week' : n <= 730 ? 'month' : n <= 1830 ? 'quarter' : 'year';
    var weekOf = {}, segs = [];
    r.weeks.forEach(function (wk, i) { weekOf[wk.startKey] = i + 1; });
    days.forEach(function (d, i) {
      var p = parts(d.key), id, name;
      if (by === 'day') { id = d.key; name = String(p.d); }
      else if (by === 'week') { if (weekOf[d.key]) segs.push({ from: i, name: 'W' + weekOf[d.key] }); return; }
      else if (by === 'month') { id = p.y + '-' + p.m; name = MON[p.m]; }
      else if (by === 'quarter') { id = p.y + 'q' + Math.floor(p.m / 3); name = 'Q' + (Math.floor(p.m / 3) + 1) + " '" + String(p.y).slice(2); }
      else { id = String(p.y); name = id; }
      if (!segs.length || segs[segs.length - 1].id !== id) segs.push({ from: i, id: id, name: name });
    });
    var xAt = function (i) { return px + (n > 1 ? i / (n - 1) : 1) * pw; };
    doc.setFont(FONT.regular, 'normal'); doc.setFontSize(6.2);
    segs.forEach(function (sg, i) {
      var a = xAt(sg.from), b = i + 1 < segs.length ? xAt(segs[i + 1].from) : px + pw;
      if (i) { doc.setDrawColor(CARD_LINE); doc.setLineWidth(0.5); doc.line(a, py, a, py + ph + 3); }
      if (by === 'day') { if (segs.length <= 8 || i % 2 === 0) text(doc, sg.name, a, y + h - 7, { size: 6.2, color: SOFT, align: 'center' }); }
      else if (doc.getTextWidth(sg.name) <= b - a - 3) text(doc, sg.name, (a + b) / 2, y + h - 7, { size: 6.2, color: SOFT, align: 'center' });
    });
    if (pace.length > 1) { stroke(doc, pace, SOFT, 0.8, [2.5, 2.5]); stroke(doc, you, RED, 1.8); doc.setFillColor(WHITE); doc.circle(end[0], end[1], 2.6, 'F'); }
  }
  function certifies(r, o) {
    if (r.kind === 'event') return r.reached ? (o.owner ? 'This certifies that ' + o.owner + ' trained for this, showed up and did it.' : 'This certifies that this was trained for and done.')
      : (o.owner ? 'This records the training ' + o.owner + ' did and how far it went.' : 'This records the training that was done and how far it went.');
    return r.reached ? (o.owner ? 'This certifies that ' + o.owner + ' set this goal, did the work and finished it.' : 'This certifies that this goal was set, worked for and finished.')
      : (o.owner ? 'This records the goal ' + o.owner + ' set and how far it went.' : 'This records the goal that was set and how far it went.');
  }
  function doneLine(r) {
    var line = r.kind === 'event' ? (r.reached ? 'The big day: ' : 'Planned for ') + date(r.endKey) + '  ·  ' + plural(r.weeks.length, 'week') + ' of training'
      : r.reached ? 'Completed ' + date(r.finishedKey) + '  ·  ' + plural(r.daysTaken, 'day') + ' from start to finish'
      : 'Deadline Passed ' + date(r.endKey) + '  ·  ' + num(r.short) + ' ' + unitOf(r, r.short) + ' short';
    r.extras.forEach(function (x) { if (x.days) line += '  ·  ' + num(x.value, x.agg === 'average' ? 1 : undefined) + ' ' + x.name + (x.agg === 'average' ? ' average' : x.agg === 'best' ? ' best' : ''); });
    return line;
  }

  function drawCertificate(doc, r, o) {
    var w = 792, h = 612;
    frame(doc, w, h, 18, 23);
    var px = 38, py = 38, pw = 250, ph = h - 76, pcx = px + pw / 2;
    card(doc, px, py, pw, ph, 10);
    logo(doc, pcx, py + 74, 88, CARD, true);
    wordmark(doc, pcx, py + 142, 13, true);
    rule(doc, pcx - 22, py + 162, pcx + 22, RED, 1.4);
    label(doc, 'Goal', pcx, py + 204, { align: 'center', size: 7.5, space: 2 });
    text(doc, r.name, pcx, py + 236, { font: 'bold', size: 23, color: WHITE, align: 'center', max: pw - 36, min: 11 });
    text(doc, num(r.done), pcx, py + 318, { font: 'bold', size: 58, color: RED, align: 'center', max: pw - 36, min: 20 });
    text(doc, unitOf(r, r.done) + (r.kind === 'event' ? ' trained' : ' completed'), pcx, py + 342, { font: 'semi', size: 12, color: WHITE, align: 'center', max: pw - 36 });
    text(doc, (r.over > 0 ? num(Math.floor(r.percent), 0) + '% of the ' : 'of the ') + num(r.target) + (r.kind === 'event' ? ' planned' : ' goal'), pcx, py + 359, { size: 8.5, color: SOFT, align: 'center' });
    doc.setDrawColor(CARD_LINE); doc.setLineWidth(0.8); doc.line(px + 24, py + ph - 74, px + pw - 24, py + ph - 74);
    label(doc, 'Started', px + 24, py + ph - 48, { size: 6.5 });
    text(doc, date(r.startKey), px + 24, py + ph - 30, { font: 'semi', size: 10, color: WHITE });
    label(doc, r.kind === 'event' ? 'The Big Day' : r.reached ? 'Completed' : 'Deadline', px + pw - 24, py + ph - 48, { size: 6.5, align: 'right' });
    text(doc, date(r.reached ? r.finishedKey : r.endKey), px + pw - 24, py + ph - 30, { font: 'semi', size: 10, color: WHITE, align: 'right' });

    var x0 = px + pw + 30, x1 = w - 46, cw = x1 - x0;
    label(doc, r.reached ? 'Official Goal Achievement' : 'Official Goal Record', x0, 74, { size: 8, space: 2.6 });
    text(doc, r.reached ? 'Certificate of Completion' : 'Final Report', x0, 112, { font: 'bold', size: 33, max: cw });
    rule(doc, x0, 127, x0 + 60, RED, 1.8);
    text(doc, certifies(r, o), x0, 152, { size: 10.5, color: MUTE, max: cw });
    text(doc, r.headline, x0, 196, { font: 'bold', size: 22, max: cw });
    text(doc, doneLine(r), x0, 214, { size: 10, color: MUTE, max: cw });
    var top = 236, dh = 190, dw = 150;
    card(doc, x0, top, dw, dh);
    label(doc, r.reached ? 'Goal Completed' : 'How Far It Went', x0 + 14, top + 20);
    ringAt(doc, r, x0 + dw / 2, top + 96, 48, 33);
    text(doc, daysLine(r), x0 + dw / 2, top + dh - 14, { size: 6.8, color: SOFT, align: 'center', max: dw - 16 });
    var gx = x0 + dw + 8, tw = (cw - dw - 24) / 3, th = (dh - 8) / 2;
    tilesOf(r).forEach(function (t, i) { tile(doc, gx + (i % 3) * (tw + 8), top + Math.floor(i / 3) * (th + 8), tw, th, t, 0.95); });
    chartAt(doc, r, x0, top + dh + 8, cw, 104);
    text(doc, 'Issued ' + date(o.issuedKey), x0, h - 44, { size: 8, color: MUTE });
    text(doc, 'deadline.roveloper.com', x1, h - 44, { size: 8, color: MUTE, align: 'right' });
  }


  // ---------- the full record ----------
  var RESULT = { hit: 'Hit', partial: 'Partial', missed: 'Missed', off: 'Day Off', free: 'Nothing due' }, RESULT_COUNT = { hit: 'Logged', off: 'Day Off', free: '-' };
  function drawRecord(doc, r, o) {
    var M = 44, CW = W - M * 2, y = 0, BOTTOM = H - 54;
    function need(space) { if (y + space > BOTTOM) { doc.addPage(); y = 50; return true; } return false; }

    // Cover block.
    logo(doc, M + 17, 55, 34, WHITE, false);
    doc.setFont(FONT.bold, 'normal'); doc.setFontSize(13);
    wordmark(doc, M + 44 + (widthOf(doc, 'DEAD', 3.9) + 3.9 + widthOf(doc, 'LINE', 3.9)) / 2, 60, 13, false);
    label(doc, 'Goal Record', M + CW, 58, { align: 'right', size: 8, space: 2.2 });
    rule(doc, M, 80, M + CW, INK, 1.2);
    text(doc, r.name, M, 114, { font: 'bold', size: 24, max: CW, min: 13 });
    text(doc, num(r.target) + ' ' + unitOf(r, r.target) + '  ·  ' + date(r.startKey) + ' to ' + date(r.endKey) + (o.owner ? '  ·  ' + o.owner : ''), M, 132, { size: 10, color: MUTE, max: CW });
    card(doc, M, 146, CW, 66);
    var c = r.counts, four = tilesOf(r), stats = [[r.kind === 'event' ? 'Trained' : 'Completed', num(r.done), unitOf(r, r.done)], ['Result', r.reached ? (r.kind === 'event' ? 'Done' : 'Reached') : num(Math.floor(r.percent), 0) + '%', r.headline],
      four[0], four[1], four[2], four[3]];
    stats.forEach(function (s, i) {
      var x = M + 14 + i * (CW - 14) / 6, w = (CW - 14) / 6 - 10;
      fitLabel(doc, s[0], x, 164, 6.2, 1, w);
      text(doc, s[1], x, 187, { font: 'bold', size: 16, color: i === 0 ? RED : WHITE, max: w, min: 9 });
      text(doc, s[2], x, 200, { size: 6.8, color: SOFT, max: w });
    });
    y = 240;

    // Everything in a table lines up on the left, headers and numbers alike.
    // A table that carries its header onto each new page. cols: [{ title, w (share of the width), value(row), color(row), font(row) }]
    function table(title, note, cols, rows, o2) {
      o2 = o2 || {};
      var total = cols.reduce(function (n, col) { return n + col.w; }, 0), x = M, RH = 15;
      // Every column is at least as wide as its header and its longest number; what's left over is shared out by weight.
      doc.setFont(FONT.semi, 'normal'); doc.setFontSize(6.3);
      cols.forEach(function (col, i) { col.min = i ? widthOf(doc, col.title.toUpperCase(), 0.8) + 15 : 60; });
      doc.setFont(FONT.bold, 'normal'); doc.setFontSize(8.6);
      cols.forEach(function (col, i) {
        if (!i || col.dot) return;
        rows.map(function (row) { return row.group ? '' : col.value(row); }).concat(o2.total && o2.total[i] || '').forEach(function (v) {
          col.min = Math.max(col.min, Math.min(90, doc.getTextWidth(String(v)) + 13));
        });
      });
      var spare = CW - cols.reduce(function (n, col) { return n + col.min; }, 0);
      cols.forEach(function (col) { col.x = x; col.px = col.min + spare * col.w / total; x += col.px; });
      function head(again) {
        var tw = text(doc, title + (again ? ' (continued)' : ''), M, y, { font: 'bold', size: 13 }).width;
        if (note && !again) text(doc, note, M + tw + 10, y, { size: 8, color: MUTE });
        y += 9;
        doc.setFillColor(CARD); doc.roundedRect(M, y, CW, 18, 3, 3, 'F');
        cols.forEach(function (col) {
          text(doc, col.title.toUpperCase(), col.x + 8, y + 12, { font: 'semi', size: 6.3, space: 0.8, color: WHITE });
        });
        y += 18;
      }
      need(70); head(false);
      var stripe = 0;
      rows.forEach(function (row) {
        if (need(RH + 2)) { head(true); stripe = 0; }
        if (row.group) {            // a month heading inside the daily table
          doc.setFillColor(WHITE); rule(doc, M, y + RH + 3.5, M + CW, INK, 0.8);
          var gw = text(doc, row.group, M + 8, y + 13, { font: 'bold', size: 9 }).width;
          text(doc, row.note, M + 18 + gw, y + 13, { font: 'semi', size: 8, color: MUTE });
          y += RH + 4; stripe = 0; return;
        }
        if (stripe++ % 2) { doc.setFillColor(ZEBRA); doc.rect(M, y, CW, RH, 'F'); }
        cols.forEach(function (col) {
          var v = col.value(row);
          if (col.dot) { doc.setFillColor(col.dot(row)); doc.circle(col.x + 11, y + RH / 2, 2.4, 'F'); }
          text(doc, v, col.x + (col.dot ? 19 : 8), y + 10.6,
            { font: col.font ? col.font(row) : 'regular', size: 8.4, color: col.color ? col.color(row) : INK, max: col.px - (col.dot ? 24 : 12), min: 6 });
        });
        y += RH;
      });
      if (o2.total) {
        need(RH + 4); rule(doc, M, y + 1, M + CW, INK, 0.8);
        cols.forEach(function (col, i) {
          var v = o2.total[i]; if (v == null) return;
          text(doc, v, col.x + 8, y + 13, { font: 'bold', size: 8.6 });
        });
        y += RH + 4;
      }
      y += 22;
    }
    var bold = function () { return 'semi'; };
    var diff = { title: 'Diff', w: 12, value: function (p) { return signed(p.done - p.planned); },
      color: function (p) { return p.done - p.planned < -0.05 ? RED : INK; } };
    var oneGo = r.top.amount > 0;   // only when single entries were recorded
    var periodCols = function (first) {
      first.w = 200;   // the numbers are short: the room goes to the week's dates
      return [first,
        { title: 'Planned', w: 12, value: function (p) { return num(p.planned); }, color: function () { return MUTE; } },
        { title: 'Done', w: 12, value: function (p) { return num(p.done); }, font: bold }, diff].concat(r.kind === 'count' ? [] : [
        { title: 'Hit', w: 7, value: function (p) { return num(p.hit); } },
        { title: 'Partial', w: 8, value: function (p) { return num(p.partial); } },
        { title: 'Missed', w: 8, value: function (p) { return num(p.missed); } },
        { title: 'Off', w: 6, value: function (p) { return num(p.off); } }]).concat(oneGo ? [
        { title: r.inSets ? 'Single Set' : 'Most in One Go', w: 19, value: function (p) { return p.top ? num(p.top) : '-'; }, font: bold }] : []).concat([
        { title: 'So Far', w: 15, value: function (p) { return num(p.cum); }, font: bold }]);
    };
    var planned = r.months.reduce(function (n, m) { return n + m.planned; }, 0);
    var totals = [null, num(planned), num(r.done), signed(r.done - planned)].concat(r.kind === 'count' ? [] : [num(c.hit), num(c.partial), num(c.missed), num(c.off)]).concat(oneGo ? [num(r.top.amount)] : []).concat([num(r.done)]);
    table('By Month', r.kind === 'event' ? 'Planned is the training plan' : 'Planned is the steady pace to the deadline', periodCols({ title: 'Month', w: 20, value: function (p) { return p.label; }, font: bold }),
      r.months, { total: ['Whole Goal'].concat(totals.slice(1)) });
    table('By Week', plural(r.weeks.length, 'week'), periodCols({ title: 'Week', w: 20, value: function (p) {
      return p.label + '  ·  ' + shortDate(p.startKey) + (p.endKey === p.startKey ? '' : ' to ' + (parts(p.endKey).m === parts(p.startKey).m ? parts(p.endKey).d : shortDate(p.endKey))); } }),
      r.weeks, { total: ['Whole Goal'].concat(totals.slice(1)) });

    if (r.kind === 'count') {
      table('Each One', plural(r.wins.length, 'day') + ' logged', [
        { title: 'Date', w: 26, value: function (x) { var p = parts(x.key); return DOW[new Date(Date.UTC(p.y, p.m, p.d)).getUTCDay()] + ', ' + MON[p.m] + ' ' + p.d + ', ' + p.y; } },
        { title: 'Which One', w: 44, value: function (x) { return x.note || '-'; }, font: bold },
        { title: 'Logged', w: 12, value: function (x) { return num(x.amount); } },
        { title: 'Running Total', w: 18, value: function (x) { return num(x.cum); }, font: bold }], r.wins);
    }
    var extraCols = r.extras.map(function (x) {
      return { title: x.name, w: 12, value: function (d) { return d.more && +d.more[x.id] > 0 ? num(+d.more[x.id]) : '-'; }, color: function () { return MUTE; } };
    });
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
    if (r.kind !== 'count') table('Every Day', plural(r.days.length, 'day'), [
      { title: 'Date', w: 24, value: function (d) { var p = parts(d.key); return DOW[d.dow] + ', ' + MON[p.m] + ' ' + p.d + ', ' + p.y; } },
      { title: 'Target', w: 14, value: function (d) { return d.status === 'off' || d.status === 'free' ? '-' : num(d.target); }, color: function () { return MUTE; } },
      { title: 'Done', w: 14, value: function (d) { return d.done ? num(d.done) : '-'; }, font: bold },
      { title: 'Difference', w: 14, value: function (d) { return d.status === 'off' || d.status === 'free' ? '-' : signed(d.done - d.target); },
        color: function (d) { return d.status !== 'off' && d.done - d.target < -0.05 ? RED : INK; } },
      { title: 'Running Total', w: 17, value: function (d) { return num(d.cum); } }].concat(extraCols).concat([
      { title: 'Result', w: 17, value: function (d) { return (r.kind === 'count' ? RESULT_COUNT : RESULT)[d.status]; }, dot: function (d) { return tone[d.status]; },
        font: function (d) { return d.status === 'hit' || d.status === 'missed' ? 'semi' : 'regular'; },
        color: function (d) { return d.status === 'hit' ? RED : d.status === 'missed' ? INK : MUTE; } }
    ]), dayRows);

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
  // "Deadline Completion Certificate_100,000 Push-Ups.pdf" and "Deadline Data Report_100,000 Push-Ups.pdf".
  // Keeps the goal's name as typed, minus the characters phones and computers don't allow in file names.
  function fileName(r, kind) {
    var name = String(r.name || 'Goal').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 60).trim() || 'Goal';
    return 'Deadline ' + (kind === 'record' ? 'Data Report' : r.reached ? 'Completion Certificate' : 'Final Report') + '_' + name + '.pdf';
  }
  // kind: 'certificate' | 'record'. Resolves to { blob, name }.
  function make(kind, r, o) {
    o = Object.assign({ owner: '', issuedKey: D.engine.localTodayKey() }, o || {});
    return ready().then(function (fonts) {
      var doc = newDoc(fonts, r.name + (kind === 'record' ? ' record' : ' certificate'), kind !== 'record');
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

  D.pdf = { ready: ready, make: make, save: save, fileName: fileName };
})();
