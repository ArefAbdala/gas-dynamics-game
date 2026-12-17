// Every name a mission file uses must be a part of that mission: pipe ends, instrument
// attachments, objective probes, the pressure test's part and the suggested designs.
// scripts/build-missions.js (referenceErrors) checks them, so a broken mission fails the
// build and CI before it goes live.  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const B = require('../scripts/build-missions.js');

const DIR = path.join(__dirname, '..', 'missions');
const load = f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
const CODE_LINE = '08-code-line.json', PURGE = '10-purge-cart.json', STRENGTH = '11-strength-test.json';

// The errors for a copy of mission `f` after `edit` changes it; asserts there is exactly one
// and that it names the file and every string in `want`.
function oneError(f, edit, ...want) {
  const m = load(f);
  edit(m);
  const errs = B.referenceErrors(f, m);
  assert.equal(errs.length, 1, errs.join('\n'));
  assert.ok(errs[0].startsWith(f + ': '), errs[0]);
  want.forEach(w => assert.ok(errs[0].includes(w), `"${errs[0]}" should mention ${w}`));
  return errs[0];
}
const part = (m, id) => m.components.find(c => c.id === id);
const pipe = (m, id) => m.pipes.find(p => p.id === id);

test('all 11 mission files name only parts that exist in them', () => {
  const files = fs.readdirSync(DIR).filter(f => f.endsWith('.json')).sort();
  assert.equal(files.length, 11);
  files.forEach(f => assert.deepEqual(B.referenceErrors(f, load(f)), [], f));
});

test('a pipe end naming a part the mission does not have fails', () => {
  oneError(CODE_LINE, m => { pipe(m, 'seg1').b.c = 'mpx'; }, 'pipe "seg1" end b', '"mpx"', 'not in this mission');
});

test('a pipe end naming a port the part does not have fails, and lists the ports it has', () => {
  oneError(CODE_LINE, m => { pipe(m, 'seg1').a.p = 'out'; }, 'pipe "seg1" end a', 'port "out"', '"hdr" (junction)', 'w, e, n, s');
});

test('a pipe end on an instrument fails', () => {
  oneError(CODE_LINE, m => { pipe(m, 'tail').b = { c: 'FM-1', p: 'in' }; }, '"FM-1", an instrument');
});

test('an instrument on a part or pipe the mission does not have fails', () => {
  oneError(PURGE, m => { part(m, 'PT-1').at = { c: 'nozzle', p: 'in' }; }, 'instrument "PT-1"', 'part "nozzle"');
  oneError(PURGE, m => { part(m, 'FM-1').at = { pipe: 'purge-line' }; }, 'instrument "FM-1"', 'pipe "purge-line"');
});

test('an instrument on a port the part does not have fails', () => {
  oneError(PURGE, m => { part(m, 'PT-1').at = { c: 'noz', p: 'inlet' }; }, 'port "inlet"', '"noz" (orifice)', 'in, out');
  oneError(PURGE, m => { part(m, 'PT-1').at = { c: 'enc', p: 'in' }; }, 'port "in"', '"enc" (vent)', 'name no port');
});

test('a flow meter on a device port or a tee fails, as the game will not attach it', () => {
  oneError(PURGE, m => { part(m, 'FM-1').at = { c: 'noz', p: 'in' }; }, 'instrument "FM-1" (fm)', 'never a port or a tee');
  oneError(CODE_LINE, m => { part(m, 'FM-1').at = { c: 'hdr' }; }, '"hdr" (junction)');
});

test('an instrument on a pipe of the mission is fine', () => {
  const m = load(PURGE);
  part(m, 'FM-1').at = { pipe: 'purge' };
  assert.deepEqual(B.referenceErrors(PURGE, m), []);
});

test('an objective probe naming no part, pipe or instrument of the mission fails', () => {
  oneError(PURGE, m => { m.objectives[0].probe.id = 'FM-2'; }, 'objective 1 (band', '"FM-2"', 'not a part, pipe or instrument');
  oneError(PURGE, m => { delete m.objectives[1].probe.id; }, 'objective 2 (choked', 'no probe "id"');
});

test('an objective probe on an instrument that is attached to nothing fails', () => {
  oneError(PURGE, m => { delete part(m, 'FM-1').at; }, 'objective 1', 'instrument "FM-1"', 'not attached');
});

test('a choked objective needs a restriction, and a rated one a pipe or a Pipe part', () => {
  oneError(PURGE, m => { m.objectives[1].probe.id = 'enc'; }, 'objective 2 (choked', '"enc"', 'a vent');
  oneError(PURGE, m => { m.objectives[1].probe.id = 'purge'; }, 'objective 2 (choked', 'a pipe');
  oneError(CODE_LINE, m => { m.objectives[1].probe.id = 'hdr'; }, 'objective 2 (rated', 'a junction');
});

test('an objective probe may name a part or a pipe as well as an instrument', () => {
  const m = load(PURGE);
  m.objectives[0].probe = { id: 'purge', qty: 'mdot' };
  m.objectives.push({ type: 'limit', label: 'Nozzle inlet', probe: { id: 'noz', qty: 'pin' }, max: 200 });
  assert.deepEqual(B.referenceErrors(PURGE, m), []);
});

test('two parts or pipes with one name fail, since a probe could mean either', () => {
  oneError(PURGE, m => { pipe(m, 'purge').id = 'enc'; }, 'two parts or pipes are named "enc"');
});

test('a part type that is not in the catalog fails', () => {
  oneError(PURGE, m => { part(m, 'enc').type = 'enclosure'; }, 'part "enc"', 'type "enclosure"');
});

test('a pressure test on a part the mission does not have fails', () => {
  oneError(STRENGTH, m => { m.test.c = 'section'; }, 'pressure test', '"section"');
});

test('a suggested design may connect its own parts, but not parts nobody has', () => {
  // Purge Cart's solution pipes reach r1, the regulator the solution itself adds
  oneError(PURGE, m => { m.solution.pipes[1].b.c = 'nozzle'; }, 'solution: pipe "p2" end b', '"nozzle"');
  oneError(PURGE, m => { m.solution.pipes[0].a.p = 'in'; }, 'solution: pipe "p1" end a', 'port "in"', '"rack" (rack)');
});

test('a suggested design that edits, or reuses the name of, a part that is not there fails', () => {
  oneError(PURGE, m => { m.solution.edits.nozzle = { d: 0.2 }; }, 'solution: "edits" changes "nozzle"');
  oneError(PURGE, m => { m.solution.components.push({ id: 'noz', type: 'check', x: 0, y: 0, params: {} }); }, 'solution: two parts or pipes are named "noz"');
  oneError(CODE_LINE, m => { m.altSolution.edits.seg3 = {}; }, 'altSolution: "edits" changes "seg3"');
});

test('the build stops on a broken mission and names the file and the name', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'missions-'));
  try {
    const m = load(PURGE);
    m.objectives[0].probe.id = 'FM-9';
    fs.writeFileSync(path.join(dir, PURGE), JSON.stringify(m, null, 2));
    fs.copyFileSync(path.join(DIR, STRENGTH), path.join(dir, STRENGTH));
    assert.throws(() => B.readMissions(dir), e => /10-purge-cart\.json: objective 1 \(band[^\n]*"FM-9"/.test(e.message));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
