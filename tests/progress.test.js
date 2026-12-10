// Progress codes: carry stars and the last mission between devices (src/share.js).  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const S = require('../src/share.js');
const M = require('../src/missions.js');

const ids = M.MISSIONS.map((m) => m.id);
const latest = Math.max(...Object.keys(S.PROGRESS_ORDER).map(Number));

test('the newest code format lists every mission, so no mission is left out of a code', () => {
  assert.deepStrictEqual(S.PROGRESS_ORDER[latest].slice().sort(), ids.slice().sort());
  // an older format's list is a prefix of each newer one, so old codes keep their meaning
  Object.keys(S.PROGRESS_ORDER).forEach((v) => {
    assert.deepStrictEqual(S.PROGRESS_ORDER[latest].slice(0, S.PROGRESS_ORDER[v].length), S.PROGRESS_ORDER[v]);
  });
});

test('stars and the last mission survive a round trip, for every mission and the free build', () => {
  const progress = {};
  ids.forEach((id, i) => { progress[id] = i % 4; });
  ids.concat(['sandbox', null]).forEach((last) => {
    const code = S.progressCode(progress, last);
    assert.match(code, /^MF1-[0-3]{11}-[0-9A-Z]-[0-9A-Z]{2}$/);
    const o = S.parseProgressCode(code);
    assert.deepStrictEqual(o.stars, progress);
    assert.strictEqual(o.last, last);
  });
});

test('a code is short enough to type on a phone', () => {
  assert.ok(S.progressCode({}, 'strength-test').length <= 24);
});

test('case, spaces and dashes do not matter', () => {
  const code = S.progressCode({ 'first-flow': 3, 'code-line': 2 }, 'code-line');
  const want = S.parseProgressCode(code);
  [code.toLowerCase(), code.replace(/-/g, ''), ' ' + code.replace(/-/g, ' ') + ' '].forEach((c) => {
    assert.deepStrictEqual(S.parseProgressCode(c), want, c);
  });
});

test('a mistyped or swapped character is refused', () => {
  const code = S.progressCode({ 'first-flow': 3, 'steady-feed': 1, 'topping-off': 2 }, 'pressurant');
  const chars = code.split('');
  let tried = 0;
  chars.forEach((c, i) => {
    if (c === '-') return;
    '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach((d) => {
      if (d === c) return;
      const bad = chars.slice(); bad[i] = d;
      assert.strictEqual(S.parseProgressCode(bad.join('')), null, bad.join(''));
      tried++;
    });
  });
  for (let i = 0; i + 1 < chars.length; i++) {
    if (chars[i] === chars[i + 1] || chars[i] === '-' || chars[i + 1] === '-') continue;
    const bad = chars.slice(); [bad[i], bad[i + 1]] = [bad[i + 1], bad[i]];
    assert.strictEqual(S.parseProgressCode(bad.join('')), null, bad.join(''));
  }
  assert.ok(tried > 100);
});

test('anything that is not a whole code is refused', () => {
  const good = S.progressCode({ 'first-flow': 1 }, 'first-flow');
  [undefined, null, '', '   ', 'hello', 'MF1', good.slice(0, -1), good + '0', good.replace('MF1', 'MF9'),
    'MF1-3333333333-1-00', 'MF1-44444444444-1-00', '#mission=first-flow', '{"first-flow":3}'].forEach((t) => {
    assert.strictEqual(S.parseProgressCode(t), null, String(t));
  });
});

test('stars from storage outside 0 to 3 are held to that range in a code', () => {
  const o = S.parseProgressCode(S.progressCode({ 'first-flow': 7, 'steady-feed': -2, 'topping-off': 'x', 'not-a-mission': 3 }, 'nowhere'));
  assert.strictEqual(o.stars['first-flow'], 3);
  assert.strictEqual(o.stars['steady-feed'], 0);
  assert.strictEqual(o.stars['topping-off'], 0);
  assert.strictEqual(o.last, null);
});

test('taking in a code keeps the better score on every mission and never takes a star away', () => {
  const mine = { 'first-flow': 3, 'steady-feed': 1, 'future-mission': 2 };
  const r = S.mergeProgress(mine, { 'first-flow': 1, 'steady-feed': 3, 'topping-off': 2, pressurant: 0 });
  assert.deepStrictEqual(r.progress, { 'first-flow': 3, 'steady-feed': 3, 'future-mission': 2, 'topping-off': 2 });
  assert.strictEqual(r.gained, 4);
  assert.deepStrictEqual(mine, { 'first-flow': 3, 'steady-feed': 1, 'future-mission': 2 }, 'the old record is not changed in place');
  assert.strictEqual(S.mergeProgress(r.progress, { 'first-flow': 0 }).gained, 0);
});

test('the File menu has both progress buttons, and the app wires them', () => {
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  ['progressCopyBtn', 'progressEnterBtn'].forEach((id) => {
    assert.ok(html.includes('id="' + id + '"'), id);
    assert.ok(app.includes("$('" + id + "')"), id);
  });
  // a bad code stops before anything is saved
  const enter = app.slice(app.indexOf("$('progressEnterBtn')"));
  assert.ok(enter.indexOf('if (!got)') < enter.indexOf('save(STORE'));
});
