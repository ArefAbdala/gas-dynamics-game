#!/usr/bin/env node
/*
 * Builds src/missions-data.js from the mission files in missions/, one JSON file per mission.
 *
 *   node scripts/build-missions.js           write src/missions-data.js
 *   node scripts/build-missions.js --check   fail if src/missions-data.js is out of date (CI)
 *
 * The game loads the built file with a plain <script> tag, so it still opens from disk with
 * no server. Missions run in file name order: 01-first-flow.json, 02-steady-feed.json, ...
 * Each file's "id" must match its name after the number.
 *
 * Every name a mission uses must be a part of that mission (referenceErrors below): pipe ends
 * (part and port), what each instrument is attached to, each objective's probe, the pressure
 * test's part, and the suggested designs' pipes, instruments and edits. A broken name fails the
 * build with the file and the name, before the mission can go live.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const Comp = require('../src/components.js');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'missions');
const OUT = path.join(ROOT, 'src', 'missions-data.js');
const NAME = /^(\d{2,})-([a-z0-9]+(?:-[a-z0-9]+)*)\.json$/;
const REQUIRED = ['id', 'title', 'gas', 'duration', 'brief', 'parts', 'budget', 'par',
  'components', 'pipes', 'objectives', 'solution'];

// The mission files in play order, each checked: { file, text, data }. `dir` is for the tests.
function readMissions(dir = DIR) {
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort();
  const seen = new Set(), errors = [];
  const out = files.map(file => {
    const m = NAME.exec(file);
    if (!m) { errors.push(`${file}: name it NN-mission-id.json (two digits, then the id in lower case)`); return null; }
    const text = fs.readFileSync(path.join(dir, file), 'utf8').trim();
    let data;
    try { data = JSON.parse(text); } catch (e) { errors.push(`${file}: not valid JSON (${e.message})`); return null; }
    if (!data || typeof data !== 'object' || Array.isArray(data)) { errors.push(`${file}: must hold one mission object`); return null; }
    REQUIRED.forEach(k => { if (!(k in data)) errors.push(`${file}: missing "${k}"`); });
    if (data.id !== m[2]) errors.push(`${file}: "id" is "${data.id}", the file name says "${m[2]}"`);
    if (seen.has(data.id)) errors.push(`${file}: a second mission with id "${data.id}"`);
    seen.add(data.id);
    referenceErrors(file, data).forEach(e => errors.push(e));
    return { file, text, data };
  });
  if (errors.length) throw new Error('Mission files have problems:\n  ' + errors.join('\n  '));
  return out;
}

// Objectives that read a probe, and which kind of part each may name. 'choked' needs a device
// (orifice, valve, regulator ...); 'rated' needs a pipe or a Pipe part, the parts that carry a
// B31 rating; the rest read any part, pipe or instrument (Network.series).
const PROBE_KINDS = { band: 'any', reach: 'any', limit: 'any', final: 'any', choked: 'device', rated: 'pipe' };

const list = a => Array.isArray(a) ? a : [];
const q = s => JSON.stringify(s);

// Every name a mission file uses that does not lead to a part of that mission, as messages
// that start with the file name. Mission pipes, instruments and probes may name only the
// mission's own parts, since the player names the parts they add; the suggested designs may
// also name the parts they add themselves.
function referenceErrors(file, m) {
  const errors = [], err = s => errors.push(`${file}: ${s}`);
  const kind = c => Comp.CATALOG[c.type];

  // Adds a diagram's parts and pipes to `names` (parts: id -> part, pipes: ids). Parts and
  // pipes share one set of names, since a probe looks a name up among both.
  function addNames(names, cs, ps, where) {
    const taken = id => names.parts.has(id) || names.pipes.has(id);
    list(cs).forEach(c => {
      if (!c || typeof c.id !== 'string' || !c.id) { err(`${where}a part has no "id"`); return; }
      if (taken(c.id)) err(`${where}two parts or pipes are named ${q(c.id)}`);
      names.parts.set(c.id, c);
      if (!kind(c)) err(`${where}part ${q(c.id)} has type ${q(c.type)}, which is not a part in src/components.js`);
    });
    list(ps).forEach(p => {
      if (!p || typeof p.id !== 'string' || !p.id) { err(`${where}a pipe has no "id"`); return; }
      if (taken(p.id)) err(`${where}two parts or pipes are named ${q(p.id)}`);
      names.pipes.add(p.id);
    });
  }

  function checkPipes(names, ps, where) {
    list(ps).forEach(p => {
      if (!p || !p.id) return;
      ['a', 'b'].forEach(end => {
        const e = p[end], at = `${where}pipe ${q(p.id)} end ${end}`;
        if (!e || typeof e !== 'object') { err(`${at} is missing`); return; }
        const c = names.parts.get(e.c);
        if (!c) { err(`${at} names part ${q(e.c)}, which is not in this mission`); return; }
        const k = kind(c);
        if (!k) return; // unknown type: reported already
        if (Comp.isSensor(c.type)) { err(`${at} names ${q(e.c)}, an instrument, which has no ports`); return; }
        if (!k.ports[e.p]) err(`${at} names port ${q(e.p)} of ${q(e.c)} (${c.type}), which has ports ${Object.keys(k.ports).join(', ')}`);
      });
    });
  }

  function checkInstruments(names, cs, where) {
    const design = { components: [...names.parts.values()], pipes: [...names.pipes].map(id => ({ id })) };
    list(cs).forEach(c => {
      if (!c || !kind(c) || !Comp.isSensor(c.type) || !c.at) return;
      const at = c.at, tag = `${where}instrument ${q(c.id)}`;
      if (at.pipe !== undefined) {
        if (!names.pipes.has(at.pipe)) err(`${tag} is on pipe ${q(at.pipe)}, which is not in this mission`);
        return;
      }
      const t = names.parts.get(at.c), k = t && kind(t);
      if (!t) { err(`${tag} is on part ${q(at.c)}, which is not in this mission`); return; }
      if (!k) return;
      if (Comp.isSensor(t.type)) { err(`${tag} is on ${q(at.c)}, another instrument`); return; }
      if (at.p !== undefined && !(k.node === 'device' && k.ports[at.p])) {
        const why = k.node === 'device' ? `its ports are ${Object.keys(k.ports).join(', ')}` : `a ${t.type} has one pressure, so name no port`;
        err(`${tag} is on port ${q(at.p)} of ${q(at.c)} (${t.type}): ${why}`);
        return;
      }
      if (!Comp.canAttach(c.type, at, design)) err(`${tag} (${c.type}) cannot read ${q(at.c)} (${t.type})${at.p ? ' port ' + q(at.p) : ''}: a flow meter reads a whole part, never a port or a tee`);
    });
  }

  // The mission's own diagram.
  const names = { parts: new Map(), pipes: new Set() };
  addNames(names, m.components, m.pipes, '');
  checkPipes(names, m.pipes, '');
  checkInstruments(names, m.components, '');

  list(m.objectives).forEach((o, i) => {
    if (!o || !(o.type in PROBE_KINDS)) return; // the game adds 'ratings' and 'code' itself
    const tag = `objective ${i + 1} (${o.type}${o.label ? ', ' + q(o.label) : ''})`;
    const id = o.probe && o.probe.id;
    if (id === undefined) { err(`${tag} has no probe "id"`); return; }
    const c = names.parts.get(id), isPipe = names.pipes.has(id);
    if (!c && !isPipe) { err(`${tag} reads ${q(id)}, which is not a part, pipe or instrument in this mission`); return; }
    const need = PROBE_KINDS[o.type];
    if (need === 'device' && (isPipe || !kind(c) || kind(c).node !== 'device'))
      err(`${tag} reads ${q(id)}, which is ${isPipe ? 'a pipe' : 'a ' + c.type}: a choked objective needs a restriction such as an orifice, valve or regulator`);
    else if (need === 'pipe' && !isPipe && c.type !== 'line')
      err(`${tag} reads ${q(id)}, a ${c.type}: a rated objective needs a pipe or a Pipe part`);
    else if (c && kind(c) && Comp.isSensor(c.type) && !c.at)
      err(`${tag} reads instrument ${q(id)}, which is not attached to anything`);
  });

  if (m.test && typeof m.test === 'object' && !names.parts.has(m.test.c))
    err(`the pressure test names part ${q(m.test.c)}, which is not in this mission`);

  // The suggested designs add to the mission's diagram, so they may also name their own parts.
  ['solution', 'altSolution'].forEach(key => {
    const s = m[key];
    if (!s || typeof s !== 'object') return;
    const own = { parts: new Map(names.parts), pipes: new Set(names.pipes) }, where = `${key}: `;
    addNames(own, s.components, s.pipes, where);
    checkPipes(own, s.pipes, where);
    checkInstruments(own, s.components, where);
    Object.keys(s.edits || {}).forEach(id => {
      if (!own.parts.has(id) && !own.pipes.has(id)) err(`${where}"edits" changes ${q(id)}, which is not a part or pipe in this mission or this design`);
    });
  });
  return errors;
}

function bundle(missions) {
  return [
    '/*',
    ' * The missions, built from missions/*.json by scripts/build-missions.js. Do not edit this',
    ' * file: change the JSON files and run `node scripts/build-missions.js`. CI and npm test fail',
    ' * when this file and the JSON files differ. missions.js reads the list from here.',
    ' */',
    '(function (root) {',
    '  \'use strict\';',
    '  var DATA = [',
    missions.map(x => '/* ' + x.file + ' */\n' + x.text).join(',\n'),
    '  ];',
    '  if (typeof module !== \'undefined\' && module.exports) module.exports = DATA;',
    '  else root.GSMissionData = DATA;',
    '})(this);',
    ''
  ].join('\n');
}

function main() {
  const check = process.argv.includes('--check');
  let missions;
  try { missions = readMissions(); } catch (e) { console.error(e.message); process.exit(1); }
  const want = bundle(missions);
  const have = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (check) {
    if (have !== want) {
      console.error('src/missions-data.js is out of date with missions/. Run: node scripts/build-missions.js');
      process.exit(1);
    }
    console.log(`src/missions-data.js matches the ${missions.length} files in missions/`);
    return;
  }
  fs.writeFileSync(OUT, want);
  console.log(`Wrote src/missions-data.js: ${missions.length} missions (${missions.map(x => x.data.id).join(', ')})`);
}

if (require.main === module) main();
module.exports = { readMissions, referenceErrors, bundle, OUT };
