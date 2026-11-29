// "Delete all" removes every part and pipe the player can remove and keeps each
// mission's fixed parts.  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../src/missions.js');

const ids = list => list.map(x => x.id).sort();

for (const m of M.MISSIONS) {
  test(`mission "${m.title}": delete all leaves only the fixed parts`, () => {
    const start = M.startingDesign(m);
    const d = M.solvedDesign(m);           // the suggested design, but played as the player's own
    const out = M.clearedDesign(d, m);
    assert.deepEqual(ids(out.components), ids(start.components.filter(c => c.locked)));
    assert.deepEqual(ids(out.pipes), ids(start.pipes.filter(p => p.locked)));
    assert.equal(M.removableCount(out), 0);
    assert.equal(out.gas, d.gas);
    assert.equal(out.duration, d.duration);
  });

  test(`mission "${m.title}": delete all on the suggested design returns to the starting settings`, () => {
    const d = M.solvedDesign(m); d.assisted = true;
    const out = M.clearedDesign(d, m);
    assert.ok(!out.assisted, 'stars count again');
    const start = M.startingDesign(m);
    assert.deepEqual(out.components, start.components.filter(c => c.locked));
    assert.deepEqual(out.pipes, start.pipes.filter(p => p.locked));
  });
}

test('sandbox: delete all empties the diagram and keeps gas and duration', () => {
  const d = { gas: 'he', duration: 42, units: 'us',
    components: [
      { id: 'a', type: 'supply', x: 0, y: 0, params: {} },
      { id: 'b', type: 'vent', x: 100, y: 0, params: {} },
      { id: 'PT-1', type: 'pt', x: 50, y: 50, at: { c: 'a' }, params: {} }],
    pipes: [{ id: 'p1', a: { c: 'a', p: 'out' }, b: { c: 'b', p: 'in' }, params: {} }] };
  assert.equal(M.removableCount(d), 4);
  const out = M.clearedDesign(d, M.SANDBOX);
  assert.deepEqual(out.components, []);
  assert.deepEqual(out.pipes, []);
  assert.equal(out.gas, 'he');
  assert.equal(out.duration, 42);
});

test('a player edit to a fixed part survives delete all', () => {
  const m = M.MISSIONS.find(x => x.components.some(c => c.locked && c.editable && c.editable.length));
  assert.ok(m, 'some mission has an editable fixed part');
  const d = M.startingDesign(m);
  const c = d.components.find(x => x.locked && x.editable && x.editable.length);
  const key = c.editable[0];
  c.params[key] = 12345;
  d.components.push({ id: 'extra', type: 'orifice', x: 0, y: 0, params: { d: 0.04 } });
  const out = M.clearedDesign(d, m);
  assert.equal(out.components.find(x => x.id === c.id).params[key], 12345);
  assert.ok(!out.components.some(x => x.id === 'extra'));
});
