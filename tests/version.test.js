// The update check compares version.json on the server with APP_VERSION in the code, so the two must match.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

test('version.json matches the version in the app', () => {
  const app = /APP_VERSION = '([\d.]+)'/.exec(read('js/settings.js'))[1];
  assert.strictEqual(JSON.parse(read('version.json')).version, app);
});
test("What's new starts with the current version", () => {
  const s = read('js/settings.js');
  const app = /APP_VERSION = '([\d.]+)'/.exec(s)[1];
  const first = /WHATS_NEW = \[\s*\{ v: '([\d.]+)'/.exec(s)[1];
  assert.strictEqual(first, app);
});
test('every Help Center picture exists and is small', () => {
  const names = [...read('js/help.js').matchAll(/img: '([a-z-]+)'/g)].map(m => m[1]);
  assert.ok(names.length >= 8);
  names.forEach(n => { const size = fs.statSync(path.join(root, 'help/img', n + '.webp')).size; assert.ok(size > 2000 && size < 120000, n + ' is ' + size); });
});
