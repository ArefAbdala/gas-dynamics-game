/*
 * ASME B31 code checks: the rules from the B31 study guide that a Manifold design can
 * break and the solver can evaluate. The network logs each violation the moment it
 * happens (an event with a `rule`); this module turns those events into warnings that
 * name the code and paragraph, say what was violated and by how much, and explain the
 * rule in plain words with the numbers put into its equation.
 *
 * Paragraph numbers are the ones the study guide gives. No Code text is reproduced.
 *
 *   b31.8-design    B31.8 para. 841.1.1      rated pipe above its design pressure in normal running
 *   b31.8-buildup   B31.8 para. 845.4.1      rated pipe above the allowed buildup after a regulator fails open
 *   b31.8-temp      B31.8 Table 841.1.8-1    gas from a source above 450 degF, beyond the table, fed into a rated pipe
 *                   (between 250 and 450 degF the pipe is derated by T instead, in the b31.8-design check)
 *   b31.3-test-max  B31.3 para. 345.5.4      pneumatic leak test above 1.33 x design pressure
 *   b31.3-test-min  B31.3 para. 345.5.4      pneumatic leak test below 1.1 x design pressure in the hold
 *   b31.3-relief-set B31.3 para. 345.5.2     relief device on a pneumatic test set above TP + lesser(50 psi, 10 % TP)
 *   b31.8-test-max  B31.8 Table 841.3.2-1    strength test with air above 1.25 x design pressure (75 % SMYS in Class 2,
 *                   the Table 841.3.3-1 air limit)
 *   b31.8-test-min  B31.8 Table 841.3.2-1    strength test below 1.25 x MOP during the 2 h hold (para. 841.3.2(d))
 */
(function (root) {
  'use strict';

  var isNode = typeof module !== 'undefined' && module.exports;
  var U = isNode ? require('./units.js') : root.GSUnits;
  var Comp = isNode ? require('./components.js') : root.GSComponents;
  var R = isNode ? require('./reference.js') : root.GSRef;
  var B31 = isNode ? require('./b31-data.js') : root.GSB31;
  var al = R.tex.al, n = R.tex.n, u = R.tex.u;

  var RULES = {
    'b31.8-design': { code: 'ASME B31.8', para: 'para. 841.1.1', title: 'Pipe above its design pressure' },
    'b31.8-buildup': { code: 'ASME B31.8', para: 'para. 845.4.1', title: 'Pipe above its allowed buildup after a regulator failure' },
    'b31.8-temp': { code: 'ASME B31.8', para: 'Table 841.1.8-1', title: 'Gas above 450 °F in a rated pipe' },
    'b31.3-test-max': { code: 'ASME B31.3', para: 'para. 345.5.4', title: 'Pneumatic test above 1.33 × design pressure' },
    'b31.3-test-min': { code: 'ASME B31.3', para: 'para. 345.5.4', title: 'Pneumatic test below 1.1 × design pressure' },
    'b31.3-relief-set': { code: 'ASME B31.3', para: 'para. 345.5.2', title: 'Pneumatic test relief device set too high' },
    'b31.8-test-max': { code: 'ASME B31.8', para: 'Table 841.3.2-1', title: 'Strength test above 1.25 × design pressure' },
    'b31.8-test-min': { code: 'ASME B31.8', para: 'Table 841.3.2-1', title: 'Strength test below 1.25 × MOP' }
  };

  function f(v, d) { return R.fmt(v, d || 4); }
  function psi(pa) { return pa / U.PSI; }
  function pct(over, limit) { return f(100 * over / limit, 3) + ' %'; }

  // The design part or pipe behind an event: its parameters and a name for it.
  function partOf(design, id) {
    var x = null;
    (design.components || []).concat(design.pipes || []).forEach(function (c) { if (c.id === id) x = c; });
    return x;
  }
  function nameOf(design, id) {
    var x = partOf(design, id);
    if (!x) return id;
    if (x.name) return x.name;
    if (x.a && x.b) {
      var a = partOf(design, x.a.c), b = partOf(design, x.b.c);
      return 'Pipe from ' + ((a && a.name) || x.a.c) + ' to ' + ((b && b.name) || x.b.c);
    }
    return (Comp.CATALOG[x.type] && Comp.CATALOG[x.type].label) || id;
  }
  function pipeParams(design, id) {
    var x = partOf(design, id);
    if (!x) return null;
    return Object.assign(Comp.defaults(x.a ? 'pipe' : x.type), x.params || {});
  }
  function classOf(F) {
    return { '0.8': 'Location Class 1 Division 1', '0.72': 'Location Class 1 Division 2', '0.6': 'Location Class 2',
      '0.5': 'Location Class 3', '0.4': 'Location Class 4' }[String(F)] || 'design factor ' + F;
  }

  // One warning per violation, in the order they happened.
  function violations(net) {
    var design = net.system || { components: [], pipes: [] };
    var out = [];
    (net.events || []).forEach(function (e) {
      if (!e.rule || !RULES[e.rule]) return;
      var rule = RULES[e.rule], w = { rule: e.rule, code: rule.code, para: rule.para, title: rule.title, t: e.t, comp: e.comp, name: nameOf(design, e.comp) };
      var li, L;
      if (e.rule === 'b31.8-design' || e.rule === 'b31.8-temp' || e.rule === 'b31.8-buildup') {
        li = net.pipeLink[e.comp] !== undefined ? net.pipeLink[e.comp] : net.compLink[e.comp];
        L = net.links[li];
      }
      if (e.rule === 'b31.8-design') {
        var P = pipeParams(design, e.comp), S = Comp.GRADES[P.grade].smys, tIn = P.t, OD = P.D + 2 * P.t; // inches
        var lim = psi(L.pDesign), peak = psi(L.pMaxN - net.pamb), over = peak - lim, Tf = L.Tfac || 1, derated = Tf < 1;
        var hotF = derated ? U.rToF(U.kToR(L.hot.T)) : null;
        w.limit = lim; w.peak = peak; w.over = over; w.unit = 'psig';
        w.what = w.name + ' reached ' + f(peak) + ' psig at its worst against a design pressure of ' + f(lim) + ' psig: ' +
          f(over, 3) + ' psi (' + pct(over, lim) + ') over. It first went over at ' + e.t.toFixed(1) + ' s.';
        w.explain = 'B31.8 rates steel gas pipe by its design pressure, $P=\\frac{2St}{D_o}\\,F\\,E\\,T$, where $S$ is the specified minimum yield strength, ' +
          '$t$ the wall thickness, $D_o$ the outside diameter, $F$ the design factor of the location class, $E$ the longitudinal joint factor and $T$ the temperature derating factor. ' +
          'This pipe is ' + Comp.GRADES[P.grade].label.replace(/ \(.*\)/, '') + ', ' + f(tIn, 3) + ' in. wall, ' + f(OD, 4) + ' in. outside diameter, in ' + classOf(P.F) +
          ' ($F=' + P.F + '$), with $E=1$ and ' + (derated ? '$T=' + f(Tf, 3) + '$, because gas from ' + nameOf(design, L.hot.id) + ' at ' + f(hotF, 4) +
          ' °F can reach it (Table 841.1.8-1 derates steel above 250 °F)' : '$T=1$') + '. The pressure inside it must never go above that rating. Hold the pressure feeding it at or below the rating ' +
          '(a regulator locks up at its set pressure; a fixed restriction lowers the pressure only while gas flows), or give the pipe a heavier wall or a stronger grade' +
          (derated ? ', or cool the gas to 250 °F or less before it reaches the pipe.' : '.');
        w.tex = al('P&=\\frac{2\\,S\\,t}{D_o}\\,F\\,E\\,T', '&=\\frac{2\\times' + n(S) + '\\times' + n(tIn, 4) + '}{' + n(OD, 4) + '}\\times' + P.F + (derated ? '\\times' + n(Tf, 3) : ''),
          '&=' + n(lim) + u('psig'), 'p_{\\max}&=' + n(peak) + u('psig'), '&=P+' + n(over, 3) + u('psi'));
      } else if (e.rule === 'b31.8-buildup') {
        var Pb = pipeParams(design, e.comp), Fb = parseFloat(Pb.F) * (L.Tfac || 1), Pdb = psi(L.pDesign), lb = psi(L.pBuildup), pkb = psi(L.pMaxU - net.pamb), ovb = pkb - lb;
        var hi = Fb > 0.72, p75 = Pdb * 0.75 / Fb, which = hi ? 'MAOP + 4 %' : (1.1 * Pdb <= p75 ? 'MAOP + 10 %' : 'the pressure for a hoop stress of 75 % SMYS');
        w.limit = lb; w.peak = pkb; w.over = ovb; w.unit = 'psig';
        w.what = w.name + ' reached ' + f(pkb) + ' psig after the regulator failed open at ' + net.failAt + ' s, against the ' + f(lb) + ' psig its relief or pressure-limiting ' +
          'devices must hold it to: ' + f(ovb, 3) + ' psi (' + pct(ovb, lb) + ') over. It first went over at ' + e.t.toFixed(1) + ' s.';
        w.explain = 'B31.8 requires every line fed from a source that could overpressure it, should pressure control fail, to have pressure-relieving or pressure-limiting devices ' +
          '(para. 845.1): a relief valve, or a second regulator in series that takes over if one stays wide open (para. 845.4.2). They must keep the pressure from passing ' +
          (hi ? 'the MAOP plus 4 %, because this pipe runs above 72 % of SMYS at its MAOP' : 'the lesser of the MAOP plus 10 % and the pressure that makes a hoop stress of 75 % of SMYS, because this pipe runs at or below 72 % of SMYS') +
          ' (para. 845.4.1). Its MAOP is its design pressure, ' + f(Pdb) + ' psig, in ' + classOf(Pb.F) + ', so the limit is ' + which + '. ' +
          'Add a relief valve that is fully open below that pressure and passes the whole failed-open flow, or a monitor regulator that holds the line below it.';
        w.tex = hi ? al('p_{allow}&=1.04\\,P', '&=1.04\\times' + n(Pdb) + '=' + n(lb) + u('psig'), 'p_{\\max}&=' + n(pkb) + u('psig'), '&=p_{allow}+' + n(ovb, 3) + u('psi'))
          : al('p_{allow}&=\\min\\!\\left(1.1\\,P,\\ \\tfrac{0.75}{F}\\,P\\right)', '&=\\min(' + n(1.1 * Pdb) + ',\\ ' + n(p75) + ')=' + n(lb) + u('psig'),
            'p_{\\max}&=' + n(pkb) + u('psig'), '&=p_{allow}+' + n(ovb, 3) + u('psi'));
      } else if (e.rule === 'b31.8-temp') {
        var TL = U.kToR(e.limit), Tp = U.kToR(e.value), dT = Tp - TL, src = nameOf(design, e.source);
        w.limit = TL; w.peak = Tp; w.over = dT; w.unit = '°R'; w.source = e.source;
        w.what = w.name + ' carries gas from ' + src + ' at ' + f(Tp) + ' °R (' + f(U.rToF(Tp), 4) + ' °F), ' + f(dT, 3) + ' °R above the 909.67 °R (450 °F) ' +
          'where Table 841.1.8-1 ends. The gas first flowed through it at ' + e.t.toFixed(1) + ' s.';
        w.explain = 'B31.8 lowers the design pressure of steel pipe above 250 °F with the temperature derating factor $T$: 1.000 at 250 °F and below, down to 0.867 at 450 °F, ' +
          'interpolated in between. Manifold derates a rated pipe by $T$ for the hottest gas that can reach it, but the table gives no factor above 450 °F (909.67 °R), ' +
          'so no hotter gas may be fed into a rated pipe. Bring the source down to 450 °F or less, or put a heat exchanger between it and the pipe.';
        w.tex = al('T&=0.867\\ \\text{at}\\ T_g=909.67\\,{}^{\\circ}\\mathrm{R}', 'T_g&=' + n(Tp) + '\\,{}^{\\circ}\\mathrm{R}', '&=909.67+' + n(dT, 3) + '\\,{}^{\\circ}\\mathrm{R}');
      } else if (e.rule === 'b31.3-relief-set') {
        var tpG = psi(e.tp), add = Math.min(B31.b31_3.relief_set.margin_psi, B31.b31_3.relief_set.margin_fraction_of_tp * tpG), limR = psi(e.limit), setG = psi(e.value), ovR = setG - limR, disc = e.device === 'burst';
        var tName = nameOf(design, net.codeTest.c), atmR = U.P_ATM_PSIA;
        w.limit = limR; w.peak = setG; w.over = ovR; w.unit = 'psig';
        w.what = w.name + (disc ? ' ruptures at ' + f(setG) + ' psid' : ' is set at ' + f(setG) + ' psig (' + f(setG + atmR) + ' psia)') + ', but ' + tName + ' was tested at ' +
          f(tpG) + ' psig, so its relief device may be set no higher than ' + f(limR) + ' psig: ' + f(ovR, 3) + ' psi (' + pct(ovR, limR) + ') too high. Checked when the hold ended at ' + e.t.toFixed(1) + ' s.';
        w.explain = 'A pneumatic test must have a pressure relief device, and B31.3 limits how high it may be set: no more than the test pressure plus the lesser of 50 psi and 10 % of the test pressure (para. 345.5.2). ' +
          'Here the test pressure is the highest pressure held, ' + f(tpG) + ' psig, so the margin is ' + f(add, 3) + ' psi. ' +
          (disc ? 'A burst disc ruptures on the pressure difference across it; it vents to atmosphere, so that difference is the gauge pressure in the part. ' : 'A relief valve is set in psia, so take 14.7 psi off its set pressure to compare. ') +
          'Lower the set pressure, keeping it above the pressure held so the device stays shut during the test.';
        w.tex = al('p_{rel}&\\le TP+\\min(50,\\ 0.1\\,TP)', '&=' + n(tpG) + '+' + n(add, 3) + '=' + n(limR) + u('psig'),
          'p_{set}&=' + n(setG) + u(disc ? 'psid' : 'psig'), '&=p_{rel}+' + n(ovR, 3) + u('psi'));
      } else if (e.rule === 'b31.8-test-max' || e.rule === 'b31.8-test-min') {
        var c8 = net.codeTest, DP8 = psi(c8.design), MOP8 = psi(c8.mop !== null ? c8.mop : c8.design), mx8 = psi(c8.max), mn8 = psi(c8.min), at8 = U.P_ATM_PSIA;
        var tp8 = design.components && partOf(design, c8.c), P8 = tp8 ? Object.assign(Comp.defaults(tp8.type), tp8.params || {}) : null;
        var hoop8 = P8 && Comp.isRated(P8) ? f(100 * mx8 * (P8.D + 2 * P8.t) / (2 * Comp.GRADES[P8.grade].smys * P8.t), 3) + ' % of SMYS' : 'its air-test hoop stress limit';
        var win8 = 'Before a new steel pipeline goes into service, B31.8 strength tests it for at least 2 hours, after temperatures settle (para. 841.3.2(d)). ' +
          'Table 841.3.2-1 sets the test by location class: here, with air, at least ' + c8.lo + ' × the maximum operating pressure and at most ' + c8.hi + ' × the design pressure, ' +
          'which is ' + hoop8 + ' (Table 841.3.3-1 caps an air test in Class 2 at 75 % of SMYS). ' + w.name + ' has a design pressure of ' + f(DP8) + ' psig and is to run at ' + f(MOP8) +
          ' psig, so the test window is ' + f(mn8) + ' to ' + f(mx8) + ' psig (' + f(mn8 + at8) + ' to ' + f(mx8 + at8) + ' psia). The MAOP it qualifies is the lesser of the test pressure ÷ ' + c8.lo + ' and the design pressure.';
        if (e.rule === 'b31.8-test-max') {
          var pk8 = psi(c8.pMax), ov8 = pk8 - mx8;
          w.limit = mx8; w.peak = pk8; w.over = ov8; w.unit = 'psig';
          w.what = w.name + ' reached ' + f(pk8) + ' psig (' + f(pk8 + at8) + ' psia) against the ' + f(mx8) + ' psig maximum for an air test: ' + f(ov8, 3) + ' psi (' + pct(ov8, mx8) +
            ') over. It first went over at ' + e.t.toFixed(1) + ' s.';
          w.explain = win8 + ' Feed the test through a regulator set inside the window: it locks up at its set pressure once the line is full.';
          w.tex = al('p_{\\max}&=' + c8.hi + '\\,P_d', '&=' + c8.hi + '\\times' + n(DP8) + '=' + n(mx8) + u('psig'), 'p_{\\text{peak}}&=' + n(pk8) + u('psig'), '&=p_{\\max}+' + n(ov8, 3) + u('psi'));
        } else {
          var lo8 = psi(c8.holdMin), sh8 = mn8 - lo8;
          w.limit = mn8; w.peak = lo8; w.over = sh8; w.unit = 'psig';
          w.what = w.name + ' fell to ' + f(lo8) + ' psig (' + f(lo8 + at8) + ' psia) during the hold, from ' + c8.from + ' s to ' + c8.to + ' s, against the ' + f(mn8) +
            ' psig minimum: ' + f(sh8, 3) + ' psi (' + pct(sh8, mn8) + ') short. It first fell below at ' + e.t.toFixed(1) + ' s.';
          w.explain = win8 + ' A test held lower qualifies a lower MAOP, ' + f(Math.max(lo8, 0) / c8.lo) + ' psig here, below the ' + f(MOP8) + ' psig the line must run at. ' +
            'Fill it to at least ' + f(mn8) + ' psig everywhere before the hold starts and keep it there.';
          w.tex = al('p_{\\min}&=' + c8.lo + '\\,\\mathrm{MOP}', '&=' + c8.lo + '\\times' + n(MOP8) + '=' + n(mn8) + u('psig'), 'p_{\\text{low}}&=' + n(lo8) + u('psig'), '&=p_{\\min}-' + n(sh8, 3) + u('psi'));
        }
      } else {
        var ct = net.codeTest, Pd = psi(ct.design), hiG = ct.hi * Pd, loG = ct.lo * Pd, atm = U.P_ATM_PSIA;
        var win = 'B31.3 lets a system be leak tested with gas instead of water at no less than ' + ct.lo + ' times its design pressure and no more than ' + ct.hi +
          ' times, with extra precautions, because a gas charge stores far more energy than water. ' + w.name + ' is designed for ' + f(Pd) + ' psig, so the test window is ' +
          f(loG) + ' to ' + f(hiG) + ' psig (' + f(loG + atm) + ' to ' + f(hiG + atm) + ' psia). Design and test pressures are gauge; the regulator is set in psia.';
        if (e.rule === 'b31.3-test-max') {
          var pk = psi(ct.pMax), ov = pk - hiG;
          w.limit = hiG; w.peak = pk; w.over = ov; w.unit = 'psig';
          w.what = w.name + ' reached ' + f(pk) + ' psig (' + f(pk + atm) + ' psia) against the ' + f(hiG) + ' psig upper limit: ' + f(ov, 3) + ' psi (' + pct(ov, hiG) +
            ') over. It first went over at ' + e.t.toFixed(1) + ' s.';
          w.explain = win + ' Set the regulator inside the window and protect the part against a failed-open regulator with a relief device that opens below the upper limit.';
          w.tex = al('p_{\\max}&=' + ct.hi + '\\,P_d', '&=' + ct.hi + '\\times' + n(Pd) + '=' + n(hiG) + u('psig'), 'p_{\\text{peak}}&=' + n(pk) + u('psig'), '&=p_{\\max}+' + n(ov, 3) + u('psi'));
        } else {
          var lo = psi(ct.holdMin), sh = loG - lo;
          w.limit = loG; w.peak = lo; w.over = sh; w.unit = 'psig';
          w.what = w.name + ' fell to ' + f(lo) + ' psig (' + f(lo + atm) + ' psia) during the hold, from ' + ct.from + ' s to ' + ct.to + ' s, against the ' + f(loG) +
            ' psig lower limit: ' + f(sh, 3) + ' psi (' + pct(sh, loG) + ') short. It first fell below at ' + e.t.toFixed(1) + ' s.';
          w.explain = win + ' A test below the window does not prove the part at the pressure the code asks for. Bring it up to at least ' + f(loG) + ' psig before the hold starts and keep it there.';
          w.tex = al('p_{\\min}&=' + ct.lo + '\\,P_d', '&=' + ct.lo + '\\times' + n(Pd) + '=' + n(loG) + u('psig'), 'p_{\\text{low}}&=' + n(lo) + u('psig'), '&=p_{\\min}-' + n(sh, 3) + u('psi'));
        }
      }
      w.label = w.code + ' ' + w.para + ': ' + w.title;
      out.push(w);
    });
    return out;
  }

  // Do the B31 checks apply to this design? They do whenever a pipe is rated or the
  // design is under a code pressure test.
  function applies(design) {
    if (design.test) return true;
    var rated = function (x) { return (x.a ? true : x.type === 'line') && Comp.isRated(Object.assign(Comp.defaults(x.a ? 'pipe' : 'line'), x.params || {})); };
    return (design.pipes || []).some(rated) || (design.components || []).some(function (c) { return c.type === 'line' && rated(c); });
  }

  var api = { RULES: RULES, violations: violations, applies: applies };
  if (isNode) module.exports = api;
  else root.GSCodes = api;
})(this);
