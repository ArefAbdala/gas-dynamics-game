// Every mission must be solvable (reference design earns 3 stars) and must not be
// solved by its starting diagram.  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Network } = require('../src/network.js');
const M = require('../src/missions.js');
const C = require('../src/components.js');

function run(m, design) {
  const net = new Network(design);
  net.advance(m.duration, m.duration / 300);
  // the mission's objectives plus "no B31 code violations" wherever the B31 checks apply
  return M.objectivesFor(m, design).map(o => M.evaluate(o, net, true));
}

for (const m of M.MISSIONS) {
  test(`mission "${m.title}": reference design earns 3 stars`, () => {
    const d = M.solvedDesign(m);
    const res = run(m, d);
    res.forEach((r, i) => assert.ok(r.pass, `${M.objectivesFor(m, d)[i].label}: ${r.detail}`));
    assert.equal(M.stars(m, res, M.designCost(d, C)), 3);
  });
  test(`mission "${m.title}": starting diagram does not pass`, () => {
    const res = run(m, M.startingDesign(m));
    assert.ok(!res.every(r => r.pass), 'start already passes');
  });
}

test('every mission part and parameter exists in the catalog', () => {
  for (const m of M.MISSIONS) {
    for (const c of m.components.concat(m.solution.components)) assert.ok(C.CATALOG[c.type], `${m.id}: ${c.type}`);
    for (const p of m.parts) assert.ok(C.CATALOG[p], `${m.id}: palette ${p}`);
  }
});
