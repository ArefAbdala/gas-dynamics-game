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
    'first-flow': 'ade9080d882f5a47',
    'steady-feed': '7b32322b1b7f8659',
    'topping-off': '1de9a7549fbd697c',
    'pressurant': 'a45611508865d911',
    'fail-safe': '6f3a3e38f8eb3ec7',
    'long-haul': 'fa3798b46a51c507',
    'h2-fuel': '3dcc2caf45ebfa7e',
    'code-line': '855dd43056e03596',
    'pneumatic-test': '332a82832aa3271a',
    'purge-cart': '3847b5782de2d4e4',
    'strength-test': 'fd625948fcca2187'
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
