/*
 * Off-the-shelf sizes. Missions offer only these, so a mission is solved with parts you could
 * order, never with a made-up bore. The free build offers the same lists plus "Custom".
 *
 * Each list is a selection of common catalog sizes, not a whole catalog. Where they come from
 * is in reference.js (SRC). Sizes are in inches, volumes in ft3, pressures in psi.
 */
(function (root) {
  'use strict';
  var isNode = typeof module !== 'undefined' && module.exports;

  var DRAWN = 0.00006, STEEL = 0.0018; // wall roughness: drawn tubing, new commercial steel pipe

  // A pipe's size fixes its bore D, wall t and roughness eps together: you buy one product.
  function pipe(group, label, OD, t, eps, nps) {
    var D = +(OD - 2 * t).toFixed(4);
    return { group: group, label: label + ' (' + String(+D.toFixed(3)) + ' in bore)', short: label, OD: OD, D: D, t: t, eps: eps, nps: nps };
  }
  var TUBE = 'Stainless tubing', COPPER = 'Copper tube, Type L', PIPE = 'Steel pipe';
  var PIPES = [
    // ASTM A269 tubing, OD x wall
    ['1/8', 0.125, 0.028], ['1/4', 0.25, 0.035], ['3/8', 0.375, 0.035], ['1/2', 0.5, 0.049], ['3/4', 0.75, 0.065], ['1', 1, 0.083]
  ].map(function (a) { return pipe(TUBE, a[0] + ' in × ' + a[2].toFixed(3) + ' tube', a[1], a[2], DRAWN); }).concat([
    // ASTM B88 Type L copper, by nominal size
    ['1/4', 0.375, 0.03], ['3/8', 0.5, 0.035], ['1/2', 0.625, 0.04], ['5/8', 0.75, 0.042], ['3/4', 0.875, 0.045], ['1', 1.125, 0.05], ['1-1/2', 1.625, 0.06], ['2', 2.125, 0.07]
  ].map(function (a) { return pipe(COPPER, a[0] + ' in copper', a[1], a[2], DRAWN); }), [
    // ASME B36.10M steel pipe: Schedule 40, plus the lighter and heavier NPS 4 and 6 line pipe walls
    ['1/2', 0.84, 0.109, 'Sch 40'], ['3/4', 1.05, 0.113, 'Sch 40'], ['1', 1.315, 0.133, 'Sch 40'], ['1-1/2', 1.9, 0.145, 'Sch 40'],
    ['2', 2.375, 0.154, 'Sch 40'], ['3', 3.5, 0.216, 'Sch 40'],
    ['4', 4.5, 0.12, '0.120 wall'], ['4', 4.5, 0.156, '0.156 wall'], ['4', 4.5, 0.188, '0.188 wall'], ['4', 4.5, 0.237, 'Sch 40'], ['4', 4.5, 0.337, 'Sch 80'],
    ['6', 6.625, 0.156, '0.156 wall'], ['6', 6.625, 0.188, '0.188 wall'], ['6', 6.625, 0.28, 'Sch 40'],
    ['8', 8.625, 0.322, 'Sch 40'], ['10', 10.75, 0.365, 'Sch 40']
  ].map(function (a) { return pipe(PIPE, 'NPS ' + a[0] + ' ' + a[3], a[1], a[2], STEEL, a[0]); }));

  // Bores drilled with stock drills: a few number drills below 1/16 in, then every 1/64 in to
  // 1/2 in, every 1/16 in to 1 in, and common large plate bores.
  function frac(n, d) {
    while (n % 2 === 0 && d > 1) { n /= 2; d /= 2; }
    var w = Math.floor(n / d), r = n % d;
    return (w ? w + (r ? '-' : '') : '') + (r ? r + '/' + d : '');
  }
  function dec(v) { return String(+v.toFixed(4)); }
  function one(v, label) { return { v: v, label: label }; }
  var BORES = [one(0.0135, '#80 drill (0.0135 in)'), one(0.02, '#76 drill (0.02 in)'), one(0.025, '#72 drill (0.025 in)'),
    one(0.03125, '1/32 in (0.0313 in)'), one(0.04, '#60 drill (0.04 in)'), one(0.046875, '3/64 in (0.0469 in)'), one(0.055, '#54 drill (0.055 in)')];
  var i;
  function inch(n, d) { BORES.push(one(n / d, frac(n, d) + ' in' + (n % d ? ' (' + dec(n / d) + ' in)' : ''))); }
  for (i = 4; i <= 32; i++) inch(i, 64);
  for (i = 9; i <= 16; i++) inch(i, 16);
  [[5, 4], [3, 2], [2, 1], [3, 1], [4, 1]].forEach(function (a) { inch(a[0], a[1]); });

  var VALVES = [[0.1, '1/16 in ball valve'], [0.2, '1/8 in ball valve'], [0.6, '1/4 in ball valve'], [1.4, '1/4 in ball valve, large bore'],
    [2.4, '1/4 in ball valve, full bore'], [6, '3/8 in ball valve'], [12, '1/2 in ball valve'], [38, '1 in ball valve'], [100, '1-1/2 in ball valve'], [130, '2 in ball valve']];
  var REGS = [[0.02, 'K series'], [0.06, 'K series'], [0.2, 'K series'], [0.5, 'K series'], [1, 'K series, high flow'],
    [1.66, 'Fisher 627, 1/4 in orifice'], [3.39, 'Fisher 627, 3/8 in orifice'], [5.01, 'Fisher 627, 1/2 in orifice'],
    [16.3, 'Fisher EZH, NPS 1'], [58.5, 'Fisher EZH, NPS 2']];
  function cv(a) { return one(a[0], 'Cv ' + a[0] + ' (' + a[1] + ')'); }

  // API 526 orifice letters and effective areas (in2).
  var RELIEF = { D: 0.110, E: 0.196, F: 0.307, G: 0.503, H: 0.785, J: 1.287, K: 1.838, L: 2.853, M: 3.60, N: 4.34, P: 6.38 };

  // Check valves are sold by Cv (Swagelok CH series). d is the port the game's C_d 0.8 model
  // needs for the same choked flow (checked against components.js cvEquivalent in the tests).
  var CHECKS = [one(0.181, '1/4 in (Cv 0.67)'), one(0.297, '1/2 in (Cv 1.8)'), one(0.479, '1 in (Cv 4.7)')];
  var CRACKS = [0.33, 1, 5, 10, 25].map(function (v) { return one(v, v === 0.33 ? '1/3 psi' : v + ' psi'); });

  var BURST_D = [0.5, 1, 1.5, 2, 3, 4].map(function (v) { return one(v, frac(v * 2, 2) + ' in'); });
  var BURST_P = [20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 175, 200, 250, 500, 700, 1000, 1500, 2000, 3000, 5000].map(function (v) { return one(v, v + ' psi'); });

  var COOLERS = PIPES.filter(function (p) { return p.group === TUBE; }).map(function (p) { return one(p.D, p.short + ' (' + dec(p.D) + ' in bore)'); });

  var GAL = 231 / 1728; // ft3 per US gallon
  var TANKS = [1, 2.5, 5, 10, 15, 20, 30, 60, 80, 120, 240, 400, 660, 1060].map(function (g) { return one(+(g * GAL).toPrecision(4), g + ' gal'); });
  TANKS.push(one(1.55, 'K bottle'));
  TANKS.sort(function (a, b) { return a.v - b.v; });
  TANKS.forEach(function (o) { o.label += ' (' + o.v + ' ft³)'; });

  // type -> parameter -> the sizes it comes in
  var LISTS = {
    orifice: { d: BORES }, valve: { Cv: VALVES.map(cv) }, regulator: { Cv: REGS.map(cv) },
    check: { d: CHECKS, crack: CRACKS }, burst: { d: BURST_D, dp: BURST_P }, cooler: { d: COOLERS }, tank: { V: TANKS }
  };
  function list(type, key) { return (LISTS[type] && LISTS[type][key]) || null; }
  function near(a, b) { return Math.abs(a - b) <= 1e-6 + 1e-6 * Math.abs(b); }
  function find(type, key, v) { return (list(type, key) || []).filter(function (o) { return near(o.v, v); })[0] || null; }
  function nearest(type, key, v) {
    var best = null, e = Infinity;
    (list(type, key) || []).forEach(function (o) { var x = Math.abs(Math.log(Math.max(v, 1e-6) / o.v)); if (x < e) { e = x; best = o; } });
    return best;
  }

  // Pipe sizes a mission offers for one of its own lines: 'copper', or one nominal pipe size ('nps4').
  function pipeSizes(only) {
    if (only === 'copper') return PIPES.filter(function (p) { return p.group === COPPER; });
    if (/^nps/.test(only || '')) return PIPES.filter(function (p) { return p.nps === only.slice(3); });
    return PIPES;
  }
  // The wall only matters on a rated pipe, but a stock size always sets it.
  function findPipe(P) {
    return PIPES.filter(function (o) { return near(o.D, P.D) && near(o.t, P.t) && near(o.eps, P.eps); })[0] || null;
  }
  // The stock size closest to a pipe in bore; a rated pipe (line pipe grade) only becomes steel pipe.
  function nearestPipe(P, only) {
    var rated = P.grade && P.grade !== 'none', best = null, e = Infinity;
    pipeSizes(only).forEach(function (o) {
      if (rated && o.group !== PIPE) return;
      var x = Math.abs(Math.log(P.D / o.D));
      if (rated) x += 0.2 * Math.abs(Math.log((P.t || o.t) / o.t));
      else if (o.group !== TUBE && P.D < 1) x += 0.05; // small hook-ups are tubing
      if (x < e) { e = x; best = o; }
    });
    return best;
  }
  // How a size reads in the inspector, the build list and the diagrams: the stock name when it is one.
  function label(type, key, v) { var o = find(type, key, v); return o ? o.label : null; }
  function pipeLabel(P, short) { var o = findPipe(P); return o ? (short ? o.short : o.label) : +(+P.D).toPrecision(4) + ' in bore'; }
  function setPipe(P, o) { P.D = o.D; P.t = o.t; P.eps = o.eps; return P; }

  var api = { label: label, pipeLabel: pipeLabel, PIPES: PIPES, RELIEF: RELIEF, LISTS: LISTS, list: list, find: find, nearest: nearest,
    pipeSizes: pipeSizes, findPipe: findPipe, nearestPipe: nearestPipe, setPipe: setPipe };
  if (isNode) module.exports = api;
  else root.GSStock = api;
})(this);
