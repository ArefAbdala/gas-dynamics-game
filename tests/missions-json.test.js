// Missions are data: one JSON file each in missions/, built into src/missions-data.js by
// scripts/build-missions.js. These tests keep the built file in step with the JSON files and
// check the move to JSON changed none of the original missions.  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const B = require('../scripts/build-missions.js');
const M = require('../src/missions.js');

const ROOT = path.join(__dirname, '..');

test('src/missions-data.js is built from the current missions/*.json (run node scripts/build-missions.js)', () => {
  assert.equal(fs.readFileSync(B.OUT, 'utf8'), B.bundle(B.readMissions()));
});

test('the game plays the missions in file name order, one per file', () => {
  const files = B.readMissions(); // also checks each file: valid JSON, required fields, id = file name
  assert.deepEqual(M.MISSIONS.map(m => m.id), files.map(f => f.data.id));
});

test('the page loads the built missions before missions.js', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const data = html.indexOf('src="src/missions-data.js"'), code = html.indexOf('src="src/missions.js"');
  assert.ok(data > 0 && data < code, 'missions-data.js comes first');
});

test('the JSON missions load to the same missions src/missions.js defined in code', () => {
  // Fingerprints of the 11 missions as the code defined them before the move to JSON (main at
  // 9ff9bf5), after loading (with the ratings objective added), "notes" left out. A mission
  // changed on purpose gets its new fingerprint here; the message shows it.
  const BEFORE = {
    'first-flow': '705b579b50f6e237',
    'steady-feed': '07ef27c6dbf7ae3f',
    'topping-off': 'c096945ba129d4fd',
    'pressurant': '3e19b8bb2a5aa7d9',
    'fail-safe': 'ac963c47e39e7fe6',
    'long-haul': 'f2bd6c7a738bb4d5',
    'h2-fuel': '114edb0ca3dd20b4',
    'code-line': 'fc9189d7d402410e',
    'pneumatic-test': '0783ad247c44be51',
    'purge-cart': 'c8197df4012c7e1b',
    'strength-test': 'da26e904989f6ebd'
  };
  for (const [id, want] of Object.entries(BEFORE)) {
    const m = M.MISSIONS.find(x => x.id === id);
    assert.ok(m, `${id} is still a mission`);
    const plain = Object.assign({}, m);
    delete plain.notes;
    const got = crypto.createHash('sha256').update(JSON.stringify(plain)).digest('hex').slice(0, 16);
    assert.equal(got, want, `${id} differs from its definition before the move to JSON`);
  }
});

test('notes in a mission file are for people only: the game reads none of them', () => {
  const src = fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.js') && f !== 'missions-data.js')
    .map(f => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')).join('\n');
  assert.ok(!/\.notes\b/.test(src), 'no source file reads m.notes');
});
