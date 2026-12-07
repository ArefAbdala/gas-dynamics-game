// Pipe lengths are in feet. Designs saved while they were in metres convert once, on load.
// Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/components.js');
const M = require('../src/missions.js');

test('pipe and line lengths are entered in ft', () => {
  assert.equal(C.paramList('pipe').find(p => p.key === 'L').unit, 'ft');
  assert.equal(C.CATALOG.line.params.find(p => p.key === 'L').unit, 'ft');
});

test('a design saved with lengths in m converts to ft once', () => {
  const d = { components: [{ id: 'ln', type: 'line', params: { L: 10, D: 2 } }, { id: 't', type: 'tank', params: { V: 1 } }],
    pipes: [{ id: 'p', params: { L: 1, D: 0.3 }, orig: { L: 0.5, D: 0.3 } }] };
  assert.equal(C.lengthsToFeet(d), true);
  assert.equal(d.lengths, 'ft');
  assert.equal(d.pipes[0].params.L, 3.281);
  assert.equal(d.pipes[0].orig.L, 1.64);
  assert.equal(d.components[0].params.L, 32.81);
  assert.equal(d.components[1].params.V, 1, 'volumes are untouched');
  assert.equal(C.lengthsToFeet(d), false, 'never twice');
  assert.equal(d.pipes[0].params.L, 3.281);
});

test('every mission starts marked as feet, so it is never converted', () => {
  for (const m of M.MISSIONS) {
    const d = M.startingDesign(m);
    assert.equal(d.lengths, 'ft');
    assert.equal(C.lengthsToFeet(d), false, m.title);
  }
});

test('a saved mission design from before feet comes back in ft', () => {
  const m = M.MISSIONS.find(x => x.id === 'long-haul');
  const d = M.startingDesign(m);
  delete d.lengths;
  d.pipes.forEach(p => { p.params.L = +(p.params.L * 0.3048).toFixed(6); if (p.orig) p.orig.L = p.params.L; });
  const back = M.restoreDesign(m, { sig: M.signature(m), design: d });
  assert.equal(back.lengths, 'ft');
  const line = back.pipes.find(p => p.id === 'line');
  assert.ok(Math.abs(line.params.L - 260) < 0.05, String(line.params.L));
});
