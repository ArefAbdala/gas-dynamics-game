#!/usr/bin/env node
// Checks that src/b31-data.js holds exactly the numbers in the ASME B31 Study Guide's
// docs/data/b31-rules.json on its main branch. CI runs it on every pull request.
// Until the guide publishes that file (a 404), it says so and passes.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');

const URL = 'https://raw.githubusercontent.com/ArefAbdala/ASME-B31/main/docs/data/b31-rules.json';
const local = require(path.join(__dirname, '..', 'src', 'b31-data.js'));

(async () => {
  const res = await fetch(URL);
  if (res.status === 404) {
    console.log('The study guide has no docs/data/b31-rules.json on main yet; nothing to compare.');
    return;
  }
  if (!res.ok) throw new Error('Could not read the study guide data: HTTP ' + res.status);
  const guide = await res.json();
  try {
    assert.deepStrictEqual(local, guide);
  } catch (e) {
    console.error('src/b31-data.js differs from the study guide\'s docs/data/b31-rules.json.');
    console.error('Change the number in the guide first, then copy it here.\n');
    console.error(e.message);
    process.exit(1);
  }
  console.log('src/b31-data.js matches the study guide.');
})().catch(e => { console.error(e.message); process.exit(1); });
