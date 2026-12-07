// The B31 numbers live in src/b31-data.js, a copy of the study guide's
// docs/data/b31-rules.json. These tests check the parts and the code missions use them,
// so a number changed there changes the game, and a mission can't drift from the Code.
// Run: npm test   (scripts/check-b31-guide.js compares the copy with the guide in CI)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const B31 = require('../src/b31-data.js');
const Comp = require('../src/components.js');
const M = require('../src/missions.js');

const mission = id => M.MISSIONS.find(m => m.id === id);

test('pipe grades carry the API 5L SMYS from the data', () => {
  const S = B31.line_pipe_smys_psi;
  assert.equal(Comp.GRADES.b.smys, S.B);
  for (const k of ['X42', 'X52', 'X60', 'X70']) assert.equal(Comp.GRADES[k.toLowerCase()].smys, S[k]);
});

test('location classes offer the Table 841.1.6-1 design factors', () => {
  const opts = Comp.paramList('pipe').find(p => p.key === 'F').options.map(o => parseFloat(o[0]));
  const F = B31.b31_8.design_factor_F.values; // integer-like keys sort first in JS, so list them in class order
  assert.deepEqual(opts, ['1-1', '1-2', '2', '3', '4'].map(k => F[k]));
});

test('temperature factor follows Table 841.1.8-1 at each tabulated temperature', () => {
  const T = B31.b31_8.temperature_factor_T;
  T.degF.forEach((d, i) => assert.ok(Math.abs(Comp.tempFactor(d) - T.T[i]) < 1e-12, d + ' degF'));
  assert.equal(Comp.tempFactor(T.degF[T.degF.length - 1] + 1), null);
});

test('Pneumatic Test uses the B31.3 para. 345.5.4 window and a 10 minute hold', () => {
  const t = mission('pneumatic-test').test, P = B31.b31_3;
  assert.equal(t.lo, P.pneumatic_test.min_x_design);
  assert.equal(t.hi, P.pneumatic_test.max_x_design);
  assert.ok(t.to - t.from >= P.hold.min_minutes * 60);
});

test('Strength Test uses the B31.8 Table 841.3.2-1 factors and a 2 hour hold', () => {
  const t = mission('strength-test').test, S = B31.b31_8.strength_test;
  assert.equal(t.lo, S.min_x_mop_class_1_2);
  assert.equal(t.hi, S.air_max_x_design_class_2);
  assert.ok(t.to - t.from >= S.hold_h * 3600);
});
