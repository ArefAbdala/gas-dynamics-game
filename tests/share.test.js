// Share links, design files and results CSV (src/share.js).  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/share.js');
const M = require('../src/missions.js');
const { Network } = require('../src/network.js');
const C = require('../src/components.js');

const first = M.MISSIONS[0];

test('a design survives a file round trip', () => {
  const d = M.solvedDesign(first);
  const o = S.importJson(S.exportJson(first.id, d));
  assert.strictEqual(o.mission, first.id);
  assert.strictEqual(o.design.components.length, d.components.length);
  assert.strictEqual(o.design.pipes.length, d.pipes.length);
  assert.strictEqual(o.design.lengths, 'ft');
});

test('a design survives a link round trip, and a bare mission link has no design', () => {
  M.MISSIONS.forEach((m) => {
    const d = M.solvedDesign(m);
    const o = S.parseHash(S.hashFor(m.id, d));
    assert.strictEqual(o.mission, m.id);
    assert.ok(o.design, m.id);
    assert.strictEqual(o.design.pipes.length, d.pipes.length, m.id);
  });
  assert.deepStrictEqual(S.parseHash('#mission=first-flow'), { mission: 'first-flow', design: null });
  assert.deepStrictEqual(S.parseHash('#design=not-base64!!'), { mission: null, design: null });
});

test('an opened shared design scores the same as the suggested one and is not counted', () => {
  M.MISSIONS.forEach((m) => {
    const solved = M.solvedDesign(m);
    const d = S.adopt(m, S.parseHash(S.hashFor(m.id, solved)).design);
    assert.strictEqual(d.assisted, 'shared');
    const run = (dsn) => {
      const net = new Network(dsn); net.advance(m.duration, m.duration / 300);
      return M.stars(m, M.objectivesFor(m, dsn).map((o) => M.evaluate(o, net, true)), M.designCost(dsn, C));
    };
    assert.strictEqual(run(d), run(solved), m.id);
  });
});

test('the mission keeps its own fixed parts; only their editable settings come from the share', () => {
  const d = JSON.parse(JSON.stringify(M.solvedDesign(first)));
  const o1 = d.components.find((c) => c.id === 'o1');
  o1.params.d = 0.1875; o1.params.mfg = 'nozzle'; o1.x = 9999; // construction is not editable on this mission
  const got = S.adopt(first, S.sanitize(d)).components.find((c) => c.id === 'o1');
  assert.strictEqual(got.params.d, 0.1875);
  assert.strictEqual(got.params.mfg, 'sharp');
  assert.notStrictEqual(got.x, 9999);
});

test('a design from outside is checked before it is used', () => {
  assert.strictEqual(S.importJson('not json'), null);
  assert.strictEqual(S.importJson(JSON.stringify({ format: 'other', design: {} })), null);
  const bad = {
    gas: 'xenon', units: 'us', sizes: 'in-ft3', lengths: 'ft', stock: 1,
    components: [
      { id: 'a', type: 'tank', x: 0, y: 0, params: { p0: 1e9, T0: 'hot', evil: 1 } },
      { id: 'b', type: 'not-a-part', x: 0, y: 0, params: {} },
      { id: 'g', type: 'pt', x: 0, y: 0, at: { pipe: 'p1' }, params: {} }
    ],
    pipes: [
      { id: 'p1', a: { c: 'a', p: 'e' }, b: { c: 'a', p: 'w' }, params: { L: 10, grade: 'unobtainium', F: '0.72' } },
      { id: 'p2', a: { c: 'a', p: 'e' }, b: { c: 'b', p: 'w' }, params: {} }
    ]
  };
  const d = S.sanitize(bad);
  assert.strictEqual(d.gas, undefined);
  assert.deepStrictEqual(d.components.map((c) => c.id), ['a', 'g']);
  assert.deepStrictEqual(d.components[0].params, { p0: 13000 });
  assert.deepStrictEqual(d.components[1].at, { pipe: 'p1' });
  assert.deepStrictEqual(d.pipes.map((p) => p.id), ['p1']);
  assert.deepStrictEqual(d.pipes[0].params, { L: 10, F: '0.72' });
  assert.strictEqual(S.sanitize(Object.assign({}, bad, { lengths: 'm' })), null);
});

test('results come out as CSV with units in the header', () => {
  const csv = S.resultsCsv([0, 0.5], [{ label: 'PT-1 at "tank", east', unit: 'psia', values: [100.123456, NaN] }]);
  assert.strictEqual(csv, 't (s),"PT-1 at ""tank"", east (psia)"\n0,100.123\n0.5,\n');
});

test('base64 in links carries any characters', () => {
  const s = 'N₂ rack · 2279.7 psia & °R';
  assert.strictEqual(S.fromB64(S.toB64(s)), s);
  assert.ok(!/[+/=]/.test(S.toB64(s + '??>>')));
});
