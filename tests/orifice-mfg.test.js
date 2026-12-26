'use strict';
const test = require('node:test');
const assert = require('node:assert');
const C = require('../src/components.js');
const S = require('../src/share.js');

test('an orifice has a construction, not a typed Cd, and each construction has one constant Cd', () => {
  const keys = C.paramList('orifice').map((p) => p.key);
  assert.ok(keys.includes('mfg') && !keys.includes('Cd'), keys.join());
  assert.deepStrictEqual(Object.keys(C.ORIFICE_TYPES).map((k) => C.ORIFICE_TYPES[k].Cd), [0.62, 0.8, 0.9, 0.98]);
  assert.strictEqual(C.orificeCd({ mfg: 'nozzle' }), 0.98);
  assert.strictEqual(C.orificeCd({}), 0.62);
});

test('an older design with a typed Cd converts once to the nearest construction', () => {
  const d = { components: [
    { id: 'a', type: 'orifice', params: { d: 0.1, Cd: 0.62 } }, { id: 'b', type: 'orifice', params: { d: 0.1, Cd: 0.8 } },
    { id: 'c', type: 'orifice', params: { d: 0.1, Cd: 0.9 } }, { id: 'e', type: 'orifice', params: { d: 0.1, Cd: 0.99 } }], pipes: [] };
  assert.strictEqual(C.orificesToMfg(d), true);
  assert.deepStrictEqual(d.components.map((c) => c.params.mfg), ['sharp', 'drilled', 'rounded', 'nozzle']);
  assert.ok(d.components.every((c) => c.params.Cd === undefined) && d.orifices === 'mfg');
  assert.strictEqual(C.orificesToMfg(d), false);
});

test('a shared design cannot smuggle in a Cd', () => {
  const o = S.sanitize({ components: [{ id: 'a', type: 'orifice', params: { d: 0.1, Cd: 0.99 } }], pipes: [] });
  assert.strictEqual(o.components[0].params.Cd, undefined);
  assert.strictEqual(o.components[0].params.mfg, 'nozzle');
});
