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
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'missions');
const OUT = path.join(ROOT, 'src', 'missions-data.js');
const NAME = /^(\d{2,})-([a-z0-9]+(?:-[a-z0-9]+)*)\.json$/;
const REQUIRED = ['id', 'title', 'gas', 'duration', 'brief', 'parts', 'budget', 'par',
  'components', 'pipes', 'objectives', 'solution'];

// The mission files in play order, each checked: { file, text, data }.
function readMissions() {
  const files = fs.readdirSync(DIR).filter(f => f.endsWith('.json')).sort();
  const seen = new Set(), errors = [];
  const out = files.map(file => {
    const m = NAME.exec(file);
    if (!m) { errors.push(`${file}: name it NN-mission-id.json (two digits, then the id in lower case)`); return null; }
    const text = fs.readFileSync(path.join(DIR, file), 'utf8').trim();
    let data;
    try { data = JSON.parse(text); } catch (e) { errors.push(`${file}: not valid JSON (${e.message})`); return null; }
    if (!data || typeof data !== 'object' || Array.isArray(data)) { errors.push(`${file}: must hold one mission object`); return null; }
    REQUIRED.forEach(k => { if (!(k in data)) errors.push(`${file}: missing "${k}"`); });
    if (data.id !== m[2]) errors.push(`${file}: "id" is "${data.id}", the file name says "${m[2]}"`);
    if (seen.has(data.id)) errors.push(`${file}: a second mission with id "${data.id}"`);
    seen.add(data.id);
    return { file, text, data };
  });
  if (errors.length) throw new Error('Mission files have problems:\n  ' + errors.join('\n  '));
  return out;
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
module.exports = { readMissions, bundle, OUT };
