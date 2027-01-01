/*
 * Missions: loads them from src/missions-data.js (built from missions/*.json), and holds the
 * objective evaluator and scoring shared by the game and the tests. Each mission has a fixed
 * starting diagram, objectives, a budget, a par and teaching notes.
 *
 * Probe quantities: 'p' (psia), 'pin' / 'pout' (device inlet / outlet, psia),
 * 'T' (deg R), 'mdot' (scfm at 14.696 psia, 60 deg F). Objective types:
 *   band   value stays within [min, max] for from <= t <= to
 *   reach  value reaches min (or falls to max) no later than `by`
 *   limit  value never goes above max (or below min) during the whole test
 *   final  value at the end of the test is >= min (and/or <= max)
 *   choked a restriction (probe.id) stays choked for from <= t <= to
 *   rated  a B31-rated pipe stays within its design pressure, and within the B31.8
 *          para. 845.4.1 buildup once a regulator has failed open
 *   ratings every regulator and relief valve stays within its data-sheet rating
 *           (added to each mission that has, or offers, either part)
 *   code   no ASME B31 code violation (src/codes.js) during the test; added by
 *          objectivesFor() whenever the B31 checks apply to the design
 */
(function (root) {
  'use strict';

  var U = (typeof module !== 'undefined' && module.exports) ? require('./units.js') : root.GSUnits;
  var Comp = (typeof module !== 'undefined' && module.exports) ? require('./components.js') : root.GSComponents;
  var Flow = (typeof module !== 'undefined' && module.exports) ? require('./flow.js') : root.GSFlow;
  var Codes = (typeof module !== 'undefined' && module.exports) ? require('./codes.js') : root.GSCodes;

  // The missions themselves are data: one JSON file each in missions/, built into
  // src/missions-data.js by scripts/build-missions.js (README, "Adding a mission").
  var DATA = (typeof module !== 'undefined' && module.exports) ? require('./missions-data.js') : root.GSMissionData;
  var MISSIONS = clone(DATA);

  // A part run past its data-sheet rating fails the mission: a regulator passing more than its
  // rated flow, or a relief valve whose inlet climbs above 110 % of set because the flow is
  // more than its rated relieving capacity.
  var RATINGS = { type: 'ratings', label: 'Relief valves stay within their rated capacity', probe: {} };
  MISSIONS.forEach(function (m) {
    var has = function (t) { return (m.parts || []).indexOf(t) >= 0 || m.components.some(function (c) { return c.type === t; }); };
    if (has('relief')) m.objectives.push(RATINGS);
  });

  var SANDBOX = {
    id: 'sandbox', title: 'Sandbox', gas: 'n2', duration: 30, sandbox: true,
    brief: 'Build anything. Pick a working gas, place parts, connect ports with pipes and run a test.',
    parts: null, components: [], pipes: [], objectives: []
  };

  /* ---------- building a system from a mission (+ player additions) ---------- */

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function startingDesign(m) {
    // units: 'us' marks the parameters as psia / degR, sizes: 'in-ft3' marks diameters as inches and volumes as ft3
    // (valves and regulators by Cv) and lengths: 'ft' marks pipe lengths in feet, so a saved copy is never converted again
    var d = { gas: m.gas, duration: m.duration, units: 'us', sizes: 'in-ft3', lengths: 'ft', orifices: 'mfg', regulators: 'cv', stock: 1, components: clone(m.components), pipes: clone(m.pipes) };
    if (m.test) d.test = clone(m.test);
    // pipes already in the ground are paid for only if the player changes them
    d.pipes.forEach(function (x) { if (x.existing) x.orig = clone(x.params); });
    return d;
  }

  function solvedDesign(m, alt) {
    var d = startingDesign(m), s = (alt ? m.altSolution : m.solution) || { components: [], pipes: [] };
    d.components = d.components.concat(clone(s.components));
    d.pipes = d.pipes.concat(clone(s.pipes));
    var ed = s.edits || {};
    Object.keys(ed).forEach(function (id) {
      d.components.concat(d.pipes).forEach(function (x) { if (x.id === id) Object.assign(x.params, ed[id]); });
    });
    return d;
  }

  // "Delete all": every part and pipe the player can remove goes; the mission's fixed
  // parts and pipes stay. A suggested design on the diagram is cleared back to the
  // mission's own fixed parts and settings, so none of the suggestion is left behind.
  function clearedDesign(d, m) {
    var base = d.assisted && m && !m.sandbox ? startingDesign(m) : d;
    var out = {};
    Object.keys(base).forEach(function (k) { out[k] = base[k]; });
    delete out.assisted;
    var keep = {};
    out.components = base.components.filter(function (c) { return c.locked; });
    out.components.forEach(function (c) { keep[c.id] = 1; });
    out.pipes = base.pipes.filter(function (p) { return p.locked && keep[p.a.c] && keep[p.b.c]; });
    out.pipes.forEach(function (p) { keep[p.id] = 1; });
    out.components.forEach(function (c) { if (c.at && !(keep[c.at.c] || keep[c.at.pipe])) c.at = null; });
    return out;
  }

  // How many parts and pipes "Delete all" would remove.
  function removableCount(d) {
    return d.components.filter(function (c) { return !c.locked; }).length + d.pipes.filter(function (p) { return !p.locked; }).length;
  }

  /* ---------- objectives ---------- */

  var UNITS = U.LABEL;
  // SI value -> display units (psia, degR, scfm). Flow needs the gas for scfm.
  function toDisplay(qty, v, gasId) { return U.toDisplay(qty, v, gasId); }

  // Series of display values for a probe.
  function probeSeries(net, probe) {
    var raw = net.series(probe.id, probe.qty);
    if (!raw) return null;
    var gid = net.gas && net.gas.id;
    return raw.map(function (v) { return toDisplay(probe.qty, v, gid); });
  }

  // Extremes tracked every time step (not just at samples) for single-node probes.
  function probeExtremes(net, probe) {
    if (probe.qty !== 'p' && probe.qty !== 'T') return null;
    var k = null, cn = net.compNodes[probe.id];
    if (cn && cn.main !== undefined) k = cn.main;
    else if (net.sensorNode) k = net.sensorNode(probe.id);
    if (k === null || k === undefined) return null;
    var n = net.nodes[k];
    if (probe.qty === 'p') return { max: U.paToPsia(n.pMax), min: null };
    return { max: U.kToR(n.TMax), min: U.kToR(n.TMin) };
  }

  function fmt(v) { return Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2); }

  // Evaluate one objective. `final` = the test ran to its full duration.
  function evaluate(obj, net, final) {
    var r = { pass: false, status: 'pending', detail: '' };
    if (obj.type === 'rated') {
      // a rated pipe must stay at or below its B31 design pressure for the whole test
      var li = net.pipeLink[obj.probe.id] !== undefined ? net.pipeLink[obj.probe.id] : net.compLink[obj.probe.id];
      var L = li === undefined ? null : net.links[li];
      if (!L) { r.status = 'fail'; r.detail = 'Pipe not found'; return r; }
      if (L.pDesign === undefined) { r.status = 'fail'; r.detail = 'This pipe has no material, so it has no design pressure'; return r; }
      // normal running: the design pressure; after a pressure control failure: the B31.8
      // para. 845.4.1 buildup the relief or pressure-limiting devices must hold it to
      var peak = U.paToPsia(L.pMaxN - net.pamb), limit = U.paToPsia(L.pDesign);
      r.detail = 'Peak ' + fmt(peak) + ' psig, design pressure ' + fmt(limit) + ' psig (' + fmt(limit + U.P_ATM_PSIA) + ' psia)';
      var bad = peak > limit;
      if (L.pMaxU > -Infinity) {
        var pu = U.paToPsia(L.pMaxU - net.pamb), lu = U.paToPsia(L.pBuildup);
        r.detail += '; after the regulator failed, peak ' + fmt(pu) + ' psig, allowed ' + fmt(lu) + ' psig';
        if (pu > lu) bad = true;
      }
      if (bad) { r.status = 'fail'; return r; }
      if (final) { r.pass = true; r.status = 'pass'; }
      return r;
    }
    if (obj.type === 'choked') return evalChoked(obj, net, final, r);
    if (obj.type === 'ratings') return evalRatings(net, final, r);
    if (obj.type === 'code') {
      var vs = Codes.violations(net);
      if (vs.length) {
        r.status = 'fail';
        r.detail = vs.length + (vs.length === 1 ? ' violation: ' : ' violations, first: ') + vs[0].code + ' ' + vs[0].para + ', ' + vs[0].name + ' at ' + vs[0].t.toFixed(1) + ' s';
        return r;
      }
      r.detail = 'None so far';
      if (final) { r.pass = true; r.status = 'pass'; r.detail = 'None'; }
      // A finished B31.8 strength test sets the line's MAOP (Table 841.3.2-1).
      var ct = net.codeTest;
      if (final && ct && ct.maop !== undefined) r.detail += '. The test supports an MAOP of ' + Math.round(ct.maop / U.PSI) + ' psig';
      return r;
    }
    var t = net.history.t, v = probeSeries(net, obj.probe), u = UNITS[obj.probe.qty];
    if (!v) { r.status = 'fail'; r.detail = 'Probe not found'; return r; }
    var tNow = t[t.length - 1];
    if (obj.type === 'band') {
      var lo = Infinity, hi = -Infinity, bad = null;
      for (var i = 0; i < t.length; i++) {
        if (t[i] < obj.from - 1e-9 || t[i] > obj.to + 1e-9) continue;
        if (v[i] < lo) lo = v[i];
        if (v[i] > hi) hi = v[i];
        if (bad === null && ((obj.min !== undefined && v[i] < obj.min) || (obj.max !== undefined && v[i] > obj.max))) bad = t[i];
      }
      if (lo === Infinity) { r.detail = 'Window starts at ' + obj.from + ' s'; return r; }
      r.detail = 'Range in window: ' + fmt(lo) + ' to ' + fmt(hi) + ' ' + u;
      if (bad !== null) { r.status = 'fail'; r.detail += ' (left the band at ' + bad.toFixed(1) + ' s)'; return r; }
      if (tNow >= obj.to - 1e-9 || final) { r.pass = true; r.status = 'pass'; }
      return r;
    }
    if (obj.type === 'limit') {
      var mx = -Infinity, mn = Infinity;
      for (var j = 0; j < v.length; j++) { if (v[j] > mx) mx = v[j]; if (v[j] < mn) mn = v[j]; }
      var ex = probeExtremes(net, obj.probe);
      if (ex && ex.max !== null && ex.max > mx) mx = ex.max;
      if (ex && ex.min !== null && ex.min < mn) mn = ex.min;
      var broke = (obj.max !== undefined && mx > obj.max) || (obj.min !== undefined && mn < obj.min);
      r.detail = obj.max !== undefined ? 'Peak ' + fmt(mx) + ' ' + u : 'Lowest ' + fmt(mn) + ' ' + u;
      if (broke) { r.status = 'fail'; return r; }
      if (final) { r.pass = true; r.status = 'pass'; }
      return r;
    }
    if (obj.type === 'reach') {
      for (var k = 0; k < v.length; k++) {
        var ok = obj.min !== undefined ? v[k] >= obj.min : v[k] <= obj.max;
        if (ok) {
          r.detail = 'Reached at ' + t[k].toFixed(1) + ' s';
          if (t[k] <= obj.by + 1e-9) { r.pass = true; r.status = 'pass'; } else r.status = 'fail';
          return r;
        }
      }
      r.detail = 'Now ' + fmt(v[v.length - 1]) + ' ' + u;
      if (tNow > obj.by + 1e-9 || final) r.status = 'fail';
      return r;
    }
    if (obj.type === 'final') {
      var last = v[v.length - 1];
      r.detail = (final ? 'Final ' : 'Now ') + fmt(last) + ' ' + u;
      if (!final) return r;
      var okF = (obj.min === undefined || last >= obj.min) && (obj.max === undefined || last <= obj.max);
      r.pass = okF; r.status = okF ? 'pass' : 'fail';
      return r;
    }
    r.detail = 'Unknown objective';
    return r;
  }

  // A restriction stays choked: forward flow with p_out / p_in at or below the critical
  // ratio of the gas at its inlet, at every sample in the window.
  function evalChoked(obj, net, final, r) {
    var li = net.compLink[obj.probe.id], L = li === undefined ? null : net.links[li];
    if (!L) { r.status = 'fail'; r.detail = 'Part not found'; return r; }
    var H = net.history, t = H.t, worst = -Infinity, rcAt = null, bad = null;
    for (var i = 0; i < t.length; i++) {
      if (t[i] < obj.from - 1e-9 || t[i] > obj.to + 1e-9) continue;
      var pa = H.p[L.a][i], pb = H.p[L.b][i], F = H.F[li][i];
      var rc = Flow.criticalRatio(Flow.kappaEff(net.gas, pa, H.T[L.a][i])), ratio = F > 0 && pa > pb ? pb / pa : 1;
      if (ratio - rc > worst) { worst = ratio - rc; rcAt = { r: ratio, rc: rc }; }
      if (bad === null && ratio > rc) bad = t[i];
    }
    if (!rcAt) { r.detail = 'Window starts at ' + obj.from + ' s'; return r; }
    r.detail = 'Highest pressure ratio ' + rcAt.r.toFixed(3) + ' (critical ' + rcAt.rc.toFixed(3) + ')';
    if (bad !== null) { r.status = 'fail'; r.detail += ', unchoked at ' + bad.toFixed(1) + ' s'; return r; }
    if (t[t.length - 1] >= obj.to - 1e-9 || final) { r.pass = true; r.status = 'pass'; }
    return r;
  }

  // Every regulator and relief valve stays within its rating (see Network.trackRatings).
  function evalRatings(net, final, r) {
    var gid = net.gas && net.gas.id, over = net.events.filter(function (e) { return e.kind === 'overrated'; });
    var parts = net.links.filter(function (L) { return L.kind === 'device' && L.type === 'relief'; });
    if (!parts.length) { r.detail = 'No relief valve in the design'; if (final) { r.pass = true; r.status = 'pass'; } return r; }
    if (over.length) {
      var e = over[0], L = net.links[net.compLink[e.comp]];
      r.status = 'fail';
      r.detail = e.comp + ' inlet reached ' + fmt(U.paToPsia(e.val)) + ' psia at ' + e.t.toFixed(1) + ' s, above 110 % of its ' + fmt(U.paToPsia(L.setP)) + ' psia set: more than its ' + fmt(L.qr) + ' scfm capacity';
      return r;
    }
    r.detail = parts.map(function (L) {
      return L.id + ' inlet peak ' + fmt(U.paToPsia(L.held || 0)) + ' psia, limit ' + fmt(1.1 * U.paToPsia(L.setP)) + ' psia';
    }).join(', ');
    if (final) { r.pass = true; r.status = 'pass'; }
    return r;
  }

  // The objectives a run of `design` is scored on: the mission's own, plus "no B31 code
  // violations" whenever the B31 checks apply (a rated pipe, or a code pressure test).
  var CODE_OBJECTIVE = { type: 'code', label: 'No ASME B31 code violations (see Code check)', probe: {} };
  function objectivesFor(m, design) {
    var list = (m.objectives || []).slice();
    if (!m.sandbox && Codes.applies(design)) list.push(CODE_OBJECTIVE);
    return list;
  }

  function sameParams(a, b) {
    return Object.keys(a).concat(Object.keys(b)).every(function (k) { return a[k] === b[k]; });
  }

  // Build cost of a design: player-placed parts only (locked mission parts are free).
  function designCost(design, Comp) {
    var c = 0;
    design.components.forEach(function (x) { if (!x.locked || x.paid) c += Comp.cost(x.type, Object.assign(Comp.defaults(x.type), x.params)); });
    design.pipes.forEach(function (x) {
      if (x.existing && x.orig && sameParams(x.params, x.orig)) return;
      if (!x.locked || (x.editable && x.editable.length)) c += Comp.cost('pipe', Object.assign(Comp.defaults('pipe'), x.params));
    });
    return c;
  }

  // Stars: 1 = all objectives met, 2 = also within budget, 3 = also at or below par.
  function stars(m, results, cost) {
    if (!results.every(function (r) { return r.pass; })) return 0;
    if (cost > m.budget) return 1;
    return cost <= m.par ? 3 : 2;
  }

  // Rebuild a saved design on top of the mission's current fixed parts, keeping the
  // player's own parts and pipes (used when a mission's starting diagram changes).
  function mergeDesign(m, saved) {
    var d = startingDesign(m);
    var ids = {}; d.components.concat(d.pipes).forEach(function (x) { ids[x.id] = 1; });
    (saved.components || []).forEach(function (c) { if (!c.locked && !ids[c.id]) { d.components.push(c); ids[c.id] = 1; } });
    var used = {};
    d.pipes.forEach(function (p) { used[p.a.c + '.' + p.a.p] = used[p.b.c + '.' + p.b.p] = 1; });
    var has = function (id) { return d.components.some(function (c) { return c.id === id; }); };
    (saved.pipes || []).forEach(function (p) {
      if (p.locked || ids[p.id] || !has(p.a.c) || !has(p.b.c) || used[p.a.c + '.' + p.a.p] || used[p.b.c + '.' + p.b.p]) return;
      d.pipes.push(p); ids[p.id] = 1; used[p.a.c + '.' + p.a.p] = used[p.b.c + '.' + p.b.p] = 1;
    });
    if (saved.gas && m.sandbox) d.gas = saved.gas;
    if (saved.duration && m.sandbox) d.duration = saved.duration;
    return d;
  }

  // Give a rebuilt design (mergeDesign) the player's own settings on the mission's fixed parts: an
  // orifice size, a regulator set point. In a mission every size then goes to a stock one.
  function keepSettings(m, d, saved) {
    var byId = {};
    (saved.components || []).concat(saved.pipes || []).forEach(function (x) { byId[x.id] = x; });
    d.components.concat(d.pipes).forEach(function (x) {
      var s = byId[x.id];
      if (!x.locked || !s || !Array.isArray(x.editable)) return;
      x.params = Object.assign({}, x.params);
      x.editable.forEach(function (k) { if (s.params && s.params[k] !== undefined) x.params[k] = s.params[k]; });
    });
    if (m.sandbox) return d;
    Comp.snapDesign(d);
    d.components.forEach(function (x) { if (x.locked && x.editable) Comp.snapParams(x.type, x.params); });
    d.pipes.forEach(function (x) { if (x.locked && x.editable) Comp.snapParams('pipe', x.params, x.sizes); });
    return d;
  }

  // Fingerprint of a mission's fixed layout: a saved design is reused as is only while it matches.
  function signature(m) { return JSON.stringify([m.gas, m.components, m.pipes]); }

  // The design to open for mission m, from the saved copy in the current store ({sig, design},
  // always psia / degR) or, failing that, one from the old store (bar / degC, converted once).
  function restoreDesign(m, saved, old) {
    if (saved && saved.design && saved.design.components) {
      var d = saved.design;
      if (!d.units) d.units = 'us';          // saved before designs were marked: already in psia / degR
      var fixed = U.repairDesign(d);         // converted a second time by mistake: undo it
      if (Comp.toInches(d)) fixed = true;    // saved with sizes in mm: to inches and Cv, once
      if (Comp.lengthsToFeet(d)) fixed = true; // saved with pipe lengths in m: to ft, once
      if (Comp.orificesToMfg(d)) fixed = true; // saved with a typed orifice C_d: to a construction, once
      if (Comp.regulatorsToCv(d)) fixed = true; // saved with regulator x_T, droop and rated flow: dropped, once
      var moved = Comp.toStock(d, !m.sandbox); // saved with typed bores and Cv: to stock sizes in a mission, once
      if (moved) fixed = true;
      // a repaired design or a changed mission takes the mission's own fixed parts and keeps the player's
      d = saved.sig === signature(m) && !fixed ? d : keepSettings(m, mergeDesign(m, d), d);
      if (m.test) d.test = clone(m.test); else delete d.test; // the test spec is the mission's, never a saved copy
      if (moved && !m.sandbox) d.moved = 1;  // its sizes changed: the page checks it still passes (retune.js)
      return d;
    }
    if (old && old.design && old.design.components) {
      var od = U.migrateDesign(old.design);
      Comp.toInches(od);
      Comp.lengthsToFeet(od);
      Comp.orificesToMfg(od);
      Comp.regulatorsToCv(od);
      Comp.toStock(od, !m.sandbox);
      od = keepSettings(m, mergeDesign(m, od), od);
      if (!m.sandbox) od.moved = 1;
      return od;
    }
    var s = startingDesign(m);
    if (m.sandbox) s.gas = 'n2';
    return s;
  }

  var api = { mergeDesign: mergeDesign, keepSettings: keepSettings, signature: signature, restoreDesign: restoreDesign, MISSIONS: MISSIONS, SANDBOX: SANDBOX, startingDesign: startingDesign, solvedDesign: solvedDesign,
    clearedDesign: clearedDesign, removableCount: removableCount,
    evaluate: evaluate, objectivesFor: objectivesFor, probeSeries: probeSeries, probeExtremes: probeExtremes, toDisplay: toDisplay, UNITS: UNITS, designCost: designCost, stars: stars };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GSMissions = api;
})(this);
