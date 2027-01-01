/*
 * Retunes a saved mission design after its typed sizes were moved to stock ones (components.js
 * toStock). The nearest stock size can carry a design that passed just outside a target, so this
 * looks for stock sizes and set pressures close by that pass again.
 *
 * A trial is one run of the whole test, so the work comes in slices and the page stays responsive:
 *   var job = Retune.start(mission, design, stars);
 *   while (!job.step(14)) {}      // each step works for about 14 ms
 *   job.design                    // a passing design, or null when none was found
 */
(function (root) {
  'use strict';
  var isNode = typeof module !== 'undefined' && module.exports;
  var Net = isNode ? require('./network.js').Network : root.GSNetwork.Network;
  var Mi = isNode ? require('./missions.js') : root.GSMissions;
  var Comp = isNode ? require('./components.js') : root.GSComponents;
  var Stock = Comp.Stock;

  var SAMPLES = 400;   // history samples per trial run, as many as a run in the game (app.js startRun)
  var MAX_RUNS = 80;   // trial runs before giving up
  var SET_STEP = 0.02; // one step of a set pressure (a setting, not a size)

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // How far a run is from passing one objective: 0 = passes, otherwise the relative miss.
  function miss(o, net) {
    var r = Mi.evaluate(o, net, true);
    if (r.pass) return 0;
    var out = function (v) {
      return Math.max(o.min !== undefined ? (o.min - v) / Math.abs(o.min) : 0, o.max !== undefined ? (v - o.max) / Math.abs(o.max) : 0, 0);
    };
    var worst = 0;
    if (o.type === 'code') worst = 0.1 * (parseInt(r.detail, 10) || 1);
    else if (o.type === 'band' || o.type === 'limit' || o.type === 'reach' || o.type === 'final') {
      var t = net.history.t, v = Mi.probeSeries(net, o.probe);
      if (!v) return 10;
      if (o.type === 'final') worst = out(v[v.length - 1]);
      else if (o.type === 'reach') {
        worst = Infinity;
        v.forEach(function (x, i) { if (t[i] <= o.by) worst = Math.min(worst, out(x)); });
      } else v.forEach(function (x, i) {
        if (o.type === 'limit' || (t[i] >= o.from && t[i] <= o.to)) worst = Math.max(worst, out(x));
      });
    } else if (o.type === 'rated') {
      var i = net.pipeLink[o.probe.id] !== undefined ? net.pipeLink[o.probe.id] : net.compLink[o.probe.id], L = net.links[i];
      if (L && L.pDesign) worst = Math.max((L.pMaxN - net.pamb) / L.pDesign - 1, L.pBuildup ? (L.pMaxU - net.pamb) / L.pBuildup - 1 : 0, 0);
    }
    return 0.02 + Math.min(worst, 3); // a failed objective always counts, however close it came
  }

  // Everything the player can change, each as move(design, direction) -> false when there is no such step.
  function knobs(m, d) {
    var sets = [], sizes = [], pipes = [];
    function next(list, i, dir) { return i >= 0 && list[i + dir] ? list[i + dir] : null; }
    d.components.forEach(function (c, n) {
      var may = function (k) { return !c.locked || (c.editable || []).indexOf(k) >= 0; };
      if (typeof c.params.set === 'number' && may('set')) sets.push(function (q, dir) {
        var P = q.components[n].params, v = Math.round(P.set * (1 + SET_STEP * dir));
        var def = Comp.paramList(c.type).filter(function (x) { return x.key === 'set'; })[0];
        if (v < def.min || v > def.max) return false;
        P.set = v;
        return true;
      });
      if (c.type === 'relief' && may('orf')) sizes.push(function (q, dir) {
        var P = q.components[n].params, ls = Object.keys(Stock.RELIEF), o = next(ls, ls.indexOf(P.orf), dir);
        if (o) P.orf = o;
        return !!o;
      });
      Object.keys(Stock.LISTS[c.type] || {}).forEach(function (k) {
        if (!may(k)) return;
        sizes.push(function (q, dir) {
          var P = q.components[n].params, ls = Stock.list(c.type, k), v = P[k] === undefined ? Comp.defaults(c.type)[k] : P[k];
          var o = next(ls, ls.indexOf(Stock.find(c.type, k, v)), dir);
          if (o) P[k] = o.v;
          return !!o;
        });
      });
    });
    d.pipes.forEach(function (p, n) {
      if (p.locked && (p.editable || []).indexOf('D') < 0) return;
      pipes.push(function (q, dir) {
        var P = q.pipes[n].params, now = Stock.findPipe(Object.assign(Comp.defaults('pipe'), P));
        if (!now) return false;
        var ls = Stock.pipeSizes(p.sizes).filter(function (o) { return o.group === now.group; })
          .sort(function (a, b) { return a.D - b.D; });
        var o = next(ls, ls.indexOf(now), dir);
        if (o) Stock.setPipe(P, o);
        return !!o;
      });
    });
    return sets.concat(sizes, pipes); // a setting is the smallest change, so it goes first
  }

  // stars: what the player had earned on this mission; a design that passes with fewer is kept only
  // when no closer match turns up.
  function start(m, design, stars) {
    var ks = knobs(m, design), moves = [], pairs = [], seen = {};
    ks.forEach(function (k) { [-1, 1].forEach(function (dir) { moves.push([[k, dir]]); }); });
    moves.forEach(function (a, i) { moves.forEach(function (b, j) { if (j > i && a[0][0] !== b[0][0]) pairs.push(a.concat(b)); }); });
    var best = null, bestMiss = Infinity, fallback = null, fallbackStars = 0, queue = [[]], runs = 0, now = null;
    var job = { design: null, changed: false, runs: 0, step: step };

    // 0 = the design passes with the stars asked for; otherwise how far off it is
    function score(d, net) {
      var sum = 0;
      Mi.objectivesFor(m, d).forEach(function (o) { sum += miss(o, net); });
      if (sum > 0) return 1 + sum;
      var cost = Mi.designCost(d, Comp), st = cost > m.budget ? 1 : cost > m.par ? 2 : 3;
      if (st > fallbackStars) { fallback = d; fallbackStars = st; }
      return st >= stars ? 0 : cost / (stars === 3 ? m.par : m.budget) - 1; // passes, but costs too much
    }
    function finish() {
      job.design = fallback;
      job.changed = !!fallback && JSON.stringify(fallback) !== JSON.stringify(design);
      return true;
    }
    // The next design to try, or null when there is nothing left to try.
    function next() {
      while (queue.length && runs < MAX_RUNS) {
        var mv = queue.shift(), d = clone(best || design);
        if (!mv.every(function (a) { return a[0](d, a[1]); })) continue;
        var key = JSON.stringify(d);
        if (seen[key]) continue;
        seen[key] = 1;
        job.runs = ++runs;
        return { mv: mv, d: d, net: null };
      }
      return null;
    }
    // Work for up to `ms` milliseconds (all of one trial when left out); true when the job is over.
    function step(ms) {
      if (!now && !(now = next())) return finish();
      var x;
      try {
        if (!now.net) now.net = new Net(clone(now.d));
        if (!now.net.advance(m.duration, m.duration / SAMPLES, ms)) return false;
        x = score(now.d, now.net);
      } catch (e) { x = Infinity; } // a size the solver cannot run is just not a candidate
      if (x < bestMiss - 1e-9) {
        bestMiss = x; best = now.d;
        // the same way again first, then every single step, then two at once
        queue = (now.mv.length ? [now.mv] : []).concat(moves, pairs);
      }
      now = null;
      return x <= 0 ? finish() : false;
    }
    return job;
  }

  var api = { start: start };
  if (isNode) module.exports = api;
  else root.GSRetune = api;
})(this);
