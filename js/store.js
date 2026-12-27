// Deadline store: saved data, on-screen state, formatting helpers and who-can-do-what.
// Everything hangs off one global, `Deadline`, that the other files add to.
(function () {
  'use strict';
  var D = window.Deadline = window.Deadline || {};
  var E = D.engine = window.DeadlineEngine;

  var DATA_KEY = 'deadline.v1';      // { goals: [...], currentId }
  var THEME_KEY = 'deadline.theme';  // 'black' | 'dim' | 'light'
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // ---------- saved data ----------
  function load() {
    try {
      var saved = JSON.parse(localStorage.getItem(DATA_KEY));
      if (saved && Array.isArray(saved.goals)) return saved;
    } catch (e) { /* nothing saved yet, or storage is unavailable */ }
    return { goals: [], currentId: null };
  }
  var state = load();
  function save() {
    try { localStorage.setItem(DATA_KEY, JSON.stringify(state)); } catch (e) { /* keep working in memory */ }
  }
  function goalById(id) {
    for (var i = 0; i < state.goals.length; i++) if (state.goals[i].id === id) return state.goals[i];
    return null;
  }
  // The deadline on screen. Falls back to the first one if the saved choice is gone.
  function current() {
    var g = goalById(state.currentId) || state.goals[0] || null;
    if (g) state.currentId = g.id;
    return g;
  }
  function replaceGoals(goals) {
    state.goals = goals;
    if (!goalById(state.currentId)) state.currentId = goals[0] ? goals[0].id : null;
    save();
  }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function newId() {
    if (D.cloud && D.cloud.user) return D.cloud.uuid();
    return 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  // A new deadline starts completely blank: no dates, sub-deadlines, reminders or suggestions.
  function newGoal() {
    return {
      id: newId(), name: '', unit: '', target: '', start: '', end: '',
      cadences: [], weekStart: null, custom: [], offDays: [], catchUp: null,
      restDays: {}, logs: {}, more: {}, kind: null, train: null, extras: [], reminders: [], created: Date.now(), isNew: true
    };
  }

  // ---------- on-screen state (not saved) ----------
  var ui = {
    tab: 'today',     // today | calendar | plan | settings | edit
    page: null,       // which Settings page is open, or null for the Settings list
    guide: null,      // which Help Center guide is open
    calMonth: null,   // [year, month] shown on the calendar
    sheet: null,      // { type: 'day', key } | { type: 'period', index } | { type: 'switch' }
    report: false,    // the completion report is open
    who: null,        // teammate whose progress is on screen (shared deadlines)
    whoGoal: null,
    editing: null,    // the copy of a deadline being edited
    toast: null
  };

  // ---------- appearance ----------
  var THEMES = [
    { id: 'black', name: 'Black', note: 'Black with red lasers. The original.', color: '#060608' },
    { id: 'dim', name: 'Graphite', note: 'A softer dark grey.', color: '#22242B' },
    { id: 'light', name: 'White', note: 'White with black smoke and red lines.', color: '#FFFFFF' },
    { id: 'auto', name: 'Automatic', note: 'Follows your phone: White by day, Black at night.' }
  ];
  var darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  // The look actually showing: Automatic picks Black or White from the phone's Light or Dark setting.
  function shownTheme() { var id = theme(); return id === 'auto' ? (darkQuery && !darkQuery.matches ? 'light' : 'black') : id; }
  function theme() {
    var saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) { /* default */ }
    return THEMES.some(function (t) { return t.id === saved; }) ? saved : 'black';
  }
  function applyTheme() {
    var id = shownTheme(), meta = document.querySelector('meta[name=theme-color]');
    document.documentElement.setAttribute('data-theme', id);
    if (meta) meta.setAttribute('content', THEMES.filter(function (t) { return t.id === id; })[0].color);
  }
  if (darkQuery) {
    var follow = function () { if (theme() === 'auto') applyTheme(); };
    if (darkQuery.addEventListener) darkQuery.addEventListener('change', follow); else if (darkQuery.addListener) darkQuery.addListener(follow);
  }
  function setTheme(id) {
    try { localStorage.setItem(THEME_KEY, id); } catch (e) { /* this visit only */ }
    applyTheme();
  }

  // ---------- screen size ----------
  // How big everything in the app is drawn on this phone. 1 is normal. Saved per phone, like the theme.
  // `preview` is a size being tried out on the Screen Size page; it is only kept once the person locks it.
  var SIZE_KEY = 'deadline.size', SIZE_MIN = 0.85, SIZE_MAX = 1.3, preview = null, kept = null;
  function fitSize(n) { n = Math.round(n * 100) / 100; return n >= SIZE_MIN && n <= SIZE_MAX ? n : n > SIZE_MAX ? SIZE_MAX : n > 0 ? SIZE_MIN : 1; }
  function savedSize() {
    var saved = null;
    if (kept != null) return kept;
    try { saved = localStorage.getItem(SIZE_KEY); } catch (e) { /* normal size */ }
    return saved ? fitSize(+saved) : 1;
  }
  function size() { return preview == null ? savedSize() : preview; }
  function applySize() {
    var n = size(), root = document.documentElement;
    root.classList.toggle('sized', n !== 1);
    root.classList.toggle('sized-down', n < 1);
    if (n === 1) { root.style.removeProperty('--size'); root.style.removeProperty('--unsize'); }
    else { root.style.setProperty('--size', n); root.style.setProperty('--unsize', Math.round(10000 / n) / 10000); }
  }
  function trySize(n) { preview = n == null ? null : fitSize(n); if (preview === savedSize()) preview = null; applySize(); }
  function lockSize() {
    var n = size();
    kept = n; preview = null;
    try { if (n === 1) localStorage.removeItem(SIZE_KEY); else localStorage.setItem(SIZE_KEY, String(n)); } catch (e) { /* this visit only */ }
    applySize();
  }

  // ---------- who can do what (shared deadlines) ----------
  function me() { return D.cloud && D.cloud.user ? D.cloud.user.id : null; }
  function shared(g) { return !!(me() && g && g.ownerId); }
  function canEdit(g) { return !shared(g) || g.ownerId === me(); }
  // Taking part (owner or "do it with me"), as opposed to only watching.
  function takesPart(g) { return !shared(g) || g.role === 'owner' || g.role === 'participant'; }
  // Whose progress is on screen: yours, or a teammate you tapped on the Team board.
  function viewedUser(g) {
    if (!shared(g)) return null;
    if (ui.who && ui.whoGoal === g.id && g.people && g.people[ui.who]) return ui.who;
    return takesPart(g) ? me() : g.ownerId;
  }
  // The deadline with the viewed person's logs and days off.
  function viewedGoal(g) {
    var who = viewedUser(g);
    if (!who || who === me()) return g;
    var person = (g.people || {})[who] || {};
    return Object.assign({}, g, { logs: person.logs || {}, restDays: person.restDays || {}, more: person.more || {} });
  }
  function canLog(g) { return takesPart(g) && (!shared(g) || viewedUser(g) === me()); }

  // ---------- formatting ----------
  var ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESCAPES[c]; }); }
  // 1234.5 -> "1,234.5". Whole numbers show no decimals unless `decimals` says so.
  function num(n, decimals) {
    if (n == null || !isFinite(n)) return '0';
    var d = decimals == null ? (Math.abs(n - Math.round(n)) > 1e-9 ? 1 : 0) : decimals;
    return Number(n).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: d });
  }
  // Typed numbers: "1,000" and "1000" both read as 1000.
  function parseNum(s) { var n = parseFloat(String(s == null ? '' : s).replace(/,/g, '')); return isFinite(n) ? n : NaN; }
  // What a number field shows: "1000" -> "1,000", keeping any decimals as typed.
  function inputNum(v) {
    var s = String(v == null ? '' : v).replace(/[^\d.]/g, ''), dot = s.indexOf('.');
    var whole = dot < 0 ? s : s.slice(0, dot), frac = dot < 0 ? '' : '.' + s.slice(dot + 1).replace(/\./g, '');
    whole = whole.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return whole + frac;
  }
  // For small tiles: 1,234,567 -> "1.23M", 125,000 -> "125K"; smaller numbers as usual.
  function short(n) {
    var a = Math.abs(n);
    if (a >= 999500) return (n / 1e6).toLocaleString(undefined, { maximumFractionDigits: a >= 1e8 ? 0 : 2 }) + 'M';
    if (a >= 1e5) return Math.round(n / 1e3).toLocaleString() + 'K';
    return num(n);
  }
  // A percentage, rounded down so it only reads 100% when the goal is really done.
  function percent(p, decimals) { var k = decimals ? 10 : 1; return num(Math.floor(p * k + 1e-6) / k, decimals || 0) + '%'; }
  function plural(n, word) { return num(n) + ' ' + word + (Math.round(n) === 1 ? '' : 's'); }
  function shortDate(key) { var p = E.parts(E.keyToDay(key)); return MON[p.m] + ' ' + p.d; }
  function longDate(key) { var p = E.parts(E.keyToDay(key)); return DOW[p.dow] + ', ' + MON[p.m] + ' ' + p.d + ', ' + p.y; }
  function dayLabel(key, todayKey) {
    var diff = E.keyToDay(key) - E.keyToDay(todayKey);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff === -1) return 'Yesterday';
    var p = E.parts(E.keyToDay(key));
    return DOW[p.dow] + ' ' + MON[p.m] + ' ' + p.d;
  }
  // The unit after a number: pass the number and 1 reads "1 Push-Up".
  function unit(g, n) { return !g.unit ? 'done' : n != null && num(n) === '1' ? window.DeadlineNotify.singular(g.unit) : g.unit; }

  D.store = {
    state: state, ui: ui, save: save, current: current, goalById: goalById, replaceGoals: replaceGoals,
    clone: clone, newGoal: newGoal, newId: newId,
    size: size, savedSize: savedSize, trySize: trySize, lockSize: lockSize, applySize: applySize, SIZE_MIN: SIZE_MIN, SIZE_MAX: SIZE_MAX,
    THEMES: THEMES, theme: theme, setTheme: setTheme, applyTheme: applyTheme,
    me: me, shared: shared, canEdit: canEdit, takesPart: takesPart, viewedUser: viewedUser, viewedGoal: viewedGoal, canLog: canLog
  };
  D.fmt = { DOW: DOW, esc: esc, num: num, short: short, parseNum: parseNum, inputNum: inputNum, percent: percent, plural: plural, shortDate: shortDate, longDate: longDate, dayLabel: dayLabel, unit: unit };
  applyTheme(); applySize();
})();
