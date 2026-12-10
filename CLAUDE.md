# Working on Manifold

Rules for anyone (person or agent) changing this repo.

## Units and numbers

- Everything the player sees and types is in US gas units: psia (psi for a difference, psig for
  gauge), °R, scfm at 14.696 psia and 519.67 °R, inches, ft³ and ft. The solver works in SI;
  `src/units.js` converts at the edges.
- Equations in the game's text and the README use those units.
- Every value the game fills in (a default, a mission setting, a code factor) says where it
  comes from: a Code paragraph or table, a datasheet, or a stated assumption.
- The ASME B31 numbers live in the study guide repo, `ArefAbdala/ASME-B31`,
  `docs/data/b31-rules.json`. Change them there first, then copy the file into
  `src/b31-data.js` unchanged. `scripts/check-b31-guide.js` fails CI when the two differ.

## Missions

- Each mission is a JSON file in `missions/` (`NN-id.json`). Edit those, never
  `src/missions-data.js`: run `node scripts/build-missions.js` to rebuild it. CI fails when the two differ.
- Mission numbers are in the game's units (psia, °R, scfm, in., ft, ft³, Cv). JSON has no comments:
  put a note for readers in the mission's `notes` field, which the game ignores.

## Text

- Equations are TeX, typeset by KaTeX. Keep them short enough to read on a phone: break long
  ones over lines and avoid wide tables of symbols.
- Keep the README in step with every change, including the pull request table and the project
  history chart.

## Before a change is done

- `npm test` passes (Node ≥ 18), and `node scripts/check-b31-guide.js` and
  `node scripts/build-missions.js --check` pass.
- A saved design from an older version still opens: add a one-time conversion with a marker
  on the design (like `sizes: 'in-ft3'` or `lengths: 'ft'`) rather than changing what old
  saves mean.
- Pull requests are merged only after the owner says so.
- Leave no branches or unfinished work behind: delete a branch once its pull request merges.
