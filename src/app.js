/* Manifold: UI wiring, test runner, chart and panels. */
(function () {
  'use strict';

  var G = window.GSGas, F = window.GSFlow, C = window.GSComponents, N = window.GSNetwork, M = window.GSMissions, E = window.GSEditor;
  var U = window.GSUnits, R = window.GSRef, SOL = window.GSSolutions, CODES = window.GSCodes, SH = window.GSShare, RT = window.GSRetune;
  var STORE = 'manifold.progress.v1', DESIGN_STORE = 'manifold.design.v2.', OLD_DESIGN_STORE = 'manifold.design.v1.';
  var K0 = 273.15;
  // Display conversions: the solver works in SI, the player sees psia, degR and scfm.
  function psia(pa) { return pa / U.PSI; }
  function degR(K) { return K * 1.8; }
  function scfm(kgs) { return U.kgsToScfm(kgs, S.net ? S.net.gas.id : S.design.gas); }
  function pTxt(pa, d) { return fmt(psia(pa), d) + ' psia'; }
  function tTxt(K, d) { return fmt(degR(K), d === undefined ? 1 : d) + ' °R'; }
  function qTxt(kgs, d) { return fmt(scfm(kgs), d) + ' scfm'; }

  function $(id) { return document.getElementById(id); }
  function h(tag, attrs, html) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); }
    if (html !== undefined) {
      e.innerHTML = html;
      if (html.indexOf('data-inline') >= 0) e.querySelectorAll('[data-inline]').forEach(typeset);
    }
    return e;
  }
  // Escaped HTML for prose that may carry inline math between $...$: each piece of math
  // is typeset by KaTeX in place, and reads as plain text until KaTeX has loaded.
  function rich(s) {
    return R.tex.parts(s).map(function (x) {
      return x.text !== undefined ? esc(x.text) : '<span class="tex-i" data-inline="1" data-tex="' + esc(x.tex) + '">' + esc(R.tex.toText(x.tex)) + '</span>';
    }).join('');
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(v, d) {
    if (!isFinite(v)) return '–';
    if (d !== undefined) return v.toFixed(d);
    var a = Math.abs(v);
    return a >= 1000 ? v.toFixed(0) : a >= 100 ? v.toFixed(1) : a >= 10 ? v.toFixed(2) : v.toFixed(3);
  }
  function load(key, def) { try { var v = JSON.parse(localStorage.getItem(key)); return v === null ? def : v; } catch (e) { return def; } }
  function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }

  var ALL = M.MISSIONS.concat([M.SANDBOX]);
  var progress = load(STORE, {});

  var S = {
    mission: null, design: null, net: null, running: false, finished: false, idx: -1,
    tab: 'p', results: null, hints: 0, lastFrame: 0, sideTab: 'mission'
  };

  /* ---------------- editor ---------------- */
  var editor = new E.Editor($('diagram'), {
    onSelect: function () { showSide('inspect'); renderInspector(); renderSelBar(); },
    onChange: function () { designChanged(); },
    onPlace: function (type, at) { stopPlacing(); placeSensor(type, at); },
    onToast: toast
  });

  var toastTimer = null;
  function toast(msg, ms) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, ms || 2600);
  }

  /* ---------------- missions nav ---------------- */
  function starsStr(n) { return '★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n); }
  function renderNav() {
    var nav = $('missions'); nav.innerHTML = '';
    var total = 0;
    ALL.forEach(function (m, i) {
      var st = progress[m.id] || 0; if (!m.sandbox) total += st;
      var b = h('button', { 'aria-current': S.mission === m ? 'true' : 'false' });
      b.innerHTML = '<span class="m-num">' + (m.sandbox ? 'Free build' : 'Mission ' + (i + 1)) + (m.codeTag ? ' · ' + esc(m.codeTag.code.replace('ASME ', '')) : '') + '</span><span class="m-title"></span>' +
        (m.sandbox ? '<span class="m-num">any gas, any parts</span>' : '<span class="m-stars">' + starsStr(st) + '</span>');
      b.querySelector('.m-title').textContent = m.title;
      b.addEventListener('click', function () { loadMission(m); });
      nav.appendChild(b);
    });
    $('total').textContent = '★ ' + total + ' / ' + M.MISSIONS.length * 3;
  }

  /* ---------------- design persistence ---------------- */
  function saveDesign() {
    if (!S.mission || !S.design) return;
    save(DESIGN_STORE + S.mission.id, { sig: M.signature(S.mission), design: S.design });
  }
  function restoreDesign(m) {
    return M.restoreDesign(m, load(DESIGN_STORE + m.id, null), load(OLD_DESIGN_STORE + m.id, null));
  }

  // design: a shared design already made ready for m (GSShare.adopt), else the saved one
  function loadMission(m, design) {
    stopRun(); stopPlacing();
    retuning = null;
    S.mission = m;
    S.design = design || restoreDesign(m);
    if (design) saveDesign();
    disarmClearAll();
    S.net = null; S.results = null; S.finished = false; S.idx = -1; S.hints = 0;
    S.solShown = false; S.solOpen = false; S.solConfirm = false; S.solZoom = false;
    document.body.classList.toggle('sandbox', !!m.sandbox);
    $('gasSel').value = S.design.gas;
    $('duration').value = S.design.duration || m.duration;
    var gm = G.gas(m.gas);
    $('gasChip').textContent = gm.formula === gm.name ? gm.name : gm.name + ' (' + gm.formula + ')';
    // a long test (Strength Test runs 2 h 35 min) would take minutes at 20x: start it at Max
    $('speed').value = m.duration / 20 > 60 ? '0' : '20';
    hideResult();
    editor.readOnly = false;
    editor.setDesign(S.design, m);
    renderSelBar();
    defaultTab();
    renderNav(); renderPalette(); renderMissionPanel(); renderInspector(); updateCost();
    $('scrubBar').hidden = true;
    $('clock').textContent = 't = 0.0 s';
    editor.setLive(null);
    drawChart();
    showSide('mission');
    try { localStorage.setItem('manifold.last', m.id); } catch (e) { /* ignore */ }
    // the address names the open mission, so a bookmark or the study guide's link opens it again
    try { history.replaceState(null, '', '#mission=' + encodeURIComponent(m.id)); } catch (e) { /* file:// or sandboxed */ }
    retune();
  }

  // A saved design whose typed sizes just moved to stock ones may now miss a target. Check it, and
  // if it fails move it to stock sizes close by that pass (retune.js). Only for a mission the player
  // has already passed (or a suggested or shared design), so it never solves one for them. An edit
  // or another mission ends the search; a run puts it off until that run has failed (finishRun).
  var retuning = null;
  function retune() {
    var d = S.design, m = S.mission;
    if (!d.moved) return;
    if (!progress[m.id] && !d.assisted) { delete d.moved; return; }
    var job = retuning = RT.start(m, d, progress[m.id] || 1), told = false, t0 = Date.now();
    (function work() {
      if (retuning !== job) return;
      if (!job.step(14)) {
        if (!told && (job.runs > 1 || Date.now() - t0 > 800)) { told = true; toast('Checking your saved design with stock sizes…', 60000); }
        setTimeout(work, 0);
        return;
      }
      retuning = null;
      $('toast').classList.remove('show');
      if (job.changed) {
        S.design = job.design;
        editor.setDesign(S.design, m); renderSelBar();
      }
      designChanged();
      if (job.changed) toast('Your saved design now uses stock sizes, retuned so it still passes.', 6000);
      else if (!job.design) toast('Your saved design now uses the nearest stock sizes. It needs a retune to pass.', 6000);
    })();
  }

  function designChanged() {
    if (retuning) { retuning = null; $('toast').classList.remove('show'); }
    delete S.design.moved;
    hideResult();
    if (S.running) stopRun();
    S.net = null; S.results = null; S.finished = false; S.idx = -1;
    $('scrubBar').hidden = true;
    editor.setLive(null);
    saveDesign(); updateCost(); renderMissionPanel(); renderInspector(); drawChart();
  }

  /* ---------------- palette ---------------- */
  function renderPalette() {
    var pal = $('palette'); pal.innerHTML = '';
    var list = S.mission.parts || C.PALETTE;
    if (!list.length) pal.appendChild(h('span', { class: 'muted small' }, 'No new parts here: tune the system.'));
    list.forEach(function (type) {
      var def = C.CATALOG[type];
      var b = h('button', { class: 'part', title: def.desc, 'data-type': type });
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      var s = Math.min(46 / (def.w + 14), 34 / (def.h + 14));
      svg.setAttribute('viewBox', '-23 -17 46 34');
      var g = E.el('g', { transform: 'scale(' + s.toFixed(3) + ')' }, svg);
      E.symbolInto(g, type);
      b.appendChild(svg);
      b.appendChild(h('span', null, esc(def.label)));
      bindPaletteDrag(b, type);
      pal.appendChild(b);
    });
  }

  function bindPaletteDrag(btn, type) {
    var start = null, ghost = null;
    btn.addEventListener('pointerdown', function (ev) {
      start = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
      btn.setPointerCapture(ev.pointerId);
    });
    btn.addEventListener('pointermove', function (ev) {
      if (!start) return;
      if (!ghost && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 8) {
        ghost = btn.cloneNode(true);
        ghost.style.cssText = 'position:fixed;pointer-events:none;opacity:.85;z-index:50;';
        document.body.appendChild(ghost);
      }
      if (ghost) { ghost.style.left = (ev.clientX - 37) + 'px'; ghost.style.top = (ev.clientY - 30) + 'px'; }
    });
    function end(ev) {
      if (!start) return;
      var wasDrag = !!ghost;
      if (ghost) { ghost.remove(); ghost = null; }
      start = null;
      if (ev.type === 'pointercancel') return;
      if (S.running) { toast('Stop the test before editing.'); return; }
      var r = $('diagram').getBoundingClientRect();
      var inside = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
      if (C.isSensor(type)) {
        var wp = wasDrag ? editor.toWorld(ev.clientX, ev.clientY) : editor.toWorld(r.left + r.width / 2, r.top + r.height / 2);
        if (wasDrag && !inside) return;
        placeSensor(type, wasDrag ? editor.targetAt(type, wp.x, wp.y, editor.view.k) : attachFromSelection(type), wp.x, wp.y);
        return;
      }
      if (wasDrag) {
        if (inside) {
          var w = editor.toWorld(ev.clientX, ev.clientY);
          editor.addComponent(type, w.x, w.y);
        }
      } else {
        var c = editor.toWorld(r.left + r.width / 2, r.top + r.height / 2);
        editor.addComponent(type, c.x, c.y);
        toast(C.CATALOG[type].label + ' added. Drag it into place, then drag from a port to connect it.');
      }
    }
    btn.addEventListener('pointerup', end);
    btn.addEventListener('pointercancel', end);
  }

  /* ---------------- cost ---------------- */
  function updateCost() {
    var c = M.designCost(S.design, C), m = S.mission;
    if (m.sandbox) { $('cost').innerHTML = 'Parts cost <b>' + c + '</b>'; return; }
    $('cost').innerHTML = 'Cost <b>' + c + '</b>';
  }

  /* ---------------- instruments ---------------- */
  var COLORS = ['#4cc9f0', '#f2793a', '#80ed99', '#c792ea', '#ffd166', '#ff6b9a', '#9fb7ff', '#b5e48c'];
  var QLABEL = { p: 'Pressure', T: 'Temperature', mdot: 'Flow' };
  function tabOf(qty) { return qty === 'T' ? 'T' : qty === 'mdot' ? 'mdot' : 'p'; }
  function sensors() { return S.design.components.filter(function (c) { return C.isSensor(c.type); }); }
  function qtyOf(c) { return C.CATALOG[c.type].qty; }
  function sensorColor(c) {
    var same = sensors().filter(function (x) { return qtyOf(x) === qtyOf(c); });
    return COLORS[same.indexOf(c) % COLORS.length];
  }
  function sensorWhere(c) { return C.canAttach(c.type, c.at, S.design) ? editor.describeAt(c.at) : 'not attached'; }
  function tagOf(id) { var c = editor.comp(id); return c ? editor.displayName(c) : id; }
  function defaultTab() {
    var o = (S.mission.objectives || [])[0], ss = sensors();
    setChartTab(o ? tabOf(o.probe.qty) : ss.length ? tabOf(qtyOf(ss[0])) : 'p');
  }
  function sensorText(c, v) {
    if (!isFinite(v)) return '–';
    var q = qtyOf(c);
    return q === 'p' ? fmt(v, v >= 100 ? 0 : 1) + ' psia' : q === 'T' ? fmt(v, 1) + ' °R' : fmt(v, Math.abs(v) >= 100 ? 0 : 1) + ' scfm';
  }
  // Pick an attachment for a new instrument from the current selection.
  function attachFromSelection(type) {
    var sel = editor.selected; if (!sel) return null;
    var at = sel.kind === 'pipe' ? { pipe: sel.id } : { c: sel.id };
    var c = sel.kind === 'comp' && editor.comp(sel.id);
    if (c && C.CATALOG[c.type].node === 'device' && type !== 'fm') at.p = 'in';
    return C.canAttach(type, at, S.design) ? at : null;
  }
  var KIND = { pt: 'pressure transducer', tc: 'thermocouple', fm: 'flow meter' };
  function startPlacing(type) {
    if (S.running) { toast('Stop the test before editing.'); return; }
    if (editor.placing === type) { stopPlacing(); return; }
    var at = attachFromSelection(type);
    if (at) { stopPlacing(); placeSensor(type, at); return; }
    editor.setPlacing(type);
    $('placeMsg').textContent = 'Tap a highlighted part or pipe for the ' + KIND[type] + '.';
    $('placeBar').hidden = false;
    document.querySelectorAll('#instTools button').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-type') === type ? 'true' : 'false'); });
  }
  function stopPlacing() {
    if (editor.placing) editor.setPlacing(null);
    $('placeBar').hidden = true;
    document.querySelectorAll('#instTools button').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
  }
  document.querySelectorAll('#instTools button').forEach(function (b) {
    b.addEventListener('click', function () { startPlacing(b.getAttribute('data-type')); });
  });
  $('placeCancel').addEventListener('click', stopPlacing);

  function placeSensor(type, at, x, y) {
    var c = editor.addSensor(type, at, x, y);
    if (!c) return;
    toast(c.name + ' reads ' + editor.describeAt(at) + '.');
    setChartTab(tabOf(qtyOf(c))); drawChart();
  }

  /* ---------------- running a test ---------------- */
  function duration() { return S.mission.sandbox ? Math.max(1, +$('duration').value || 30) : S.mission.duration; }

  function startRun() {
    stopRun(); stopPlacing();
    if (retuning) { retuning = null; $('toast').classList.remove('show'); }
    var dsn = S.design;
    if (!dsn.components.length) { toast('Add some parts first.'); return; }
    try {
      dsn.duration = duration();
      S.net = new N.Network(dsn);
    } catch (e) { toast('Cannot build the system: ' + e.message); S.net = null; return; }
    S.dur = duration();
    S.dtOut = S.dur / 400;
    S.running = true; S.finished = false; S.results = null; S.idx = -1; S.codeSeen = 0;
    editor.readOnly = true;
    runButtons(true);
    $('scrubBar').hidden = true;
    S.lastFrame = performance.now();
    hideResult();
    requestAnimationFrame(tick);
    renderInspector(); renderSelBar();
  }

  function runButtons(running) {
    $('runBtn').disabled = running; $('stopBtn').disabled = !running; $('clearAllBtn').disabled = running;
    if (running) disarmClearAll();
  }

  // "Delete all" takes two taps: the first arms it for a few seconds, the second clears.
  var clearArmed = null;
  // a design the player did not build: the suggested solution, or one opened from a link or file
  function assistedName() { return S.design.assisted === 'shared' ? 'shared design' : 'suggested design'; }
  function disarmClearAll() {
    clearTimeout(clearArmed); clearArmed = null;
    var b = $('clearAllBtn'); b.textContent = '🗑 Delete all'; b.classList.remove('armed');
  }
  function clearAll() {
    if (S.running) return;
    var n = M.removableCount(S.design);
    if (!n && !S.design.assisted) { disarmClearAll(); toast(S.mission.sandbox ? 'The diagram is already empty.' : 'Nothing to delete: only the mission\'s fixed parts are on the diagram.'); return; }
    if (!clearArmed) {
      var b = $('clearAllBtn'); b.classList.add('armed');
      b.textContent = S.design.assisted ? 'Tap again to clear the ' + assistedName() : 'Tap again to delete ' + n + (n === 1 ? ' item' : ' items');
      clearArmed = setTimeout(disarmClearAll, 4000);
      return;
    }
    disarmClearAll();
    var wasAssisted = !!S.design.assisted;
    S.design = M.clearedDesign(S.design, S.mission);
    editor.setDesign(S.design, S.mission); renderSelBar(); designChanged();
    var was = assistedName();
    toast(S.mission.sandbox ? 'Diagram cleared.' : wasAssisted ? was.charAt(0).toUpperCase() + was.slice(1) + ' cleared. Your runs count toward your stars again.' :
      'Deleted ' + n + (n === 1 ? ' item' : ' items') + '. The mission\'s fixed parts stay.');
  }

  function stopRun() {
    if (!S.running) return;
    S.running = false;
    setTimeout(renderSelBar, 0);
    editor.readOnly = false;
    runButtons(false);
    if (S.net && !S.finished) {
      S.idx = S.net.history.t.length - 1;
      evaluateObjectives(false);
      showScrub();
      renderMissionPanel(); renderInspector();
    }
  }

  function tick(now) {
    if (!S.running) return;
    var dtw = Math.min(0.1, (now - S.lastFrame) / 1000);
    S.lastFrame = now;
    var speed = +$('speed').value, net = S.net;
    var target = speed > 0 ? Math.min(S.dur, net.t + dtw * speed) : S.dur;
    try {
      net.advance(target, S.dtOut, 14);
    } catch (e) {
      toast(e.message);
      S.running = false; editor.readOnly = false;
      runButtons(false);
      return;
    }
    S.idx = net.history.t.length - 1;
    announceViolations();
    $('clock').textContent = 't = ' + net.t.toFixed(1) + ' s';
    paintDiagram();
    editor.animate(dtw);
    drawChart();
    if (net.t >= S.dur - 1e-9) { finishRun(); return; }
    evaluateObjectives(false); renderObjectivesOnly();
    if (S.sideTab === 'inspect') { renderReadouts(); refreshEquations(); }
    requestAnimationFrame(tick);
  }

  function finishRun() {
    S.running = false; S.finished = true;
    renderSelBar();
    editor.readOnly = false;
    runButtons(false);
    evaluateObjectives(true);
    var m = S.mission;
    if (!m.sandbox) {
      var cost = M.designCost(S.design, C), st = M.stars(m, S.results, cost);
      S.lastStars = st;
      // a loaded suggested design shows its score but does not add to the player's record
      if (!S.design.assisted && st > (progress[m.id] || 0)) { progress[m.id] = st; save(STORE, progress); }
      renderNav();
    }
    showScrub();
    renderMissionPanel(); renderInspector(); drawChart();
    if (!m.sandbox || codeViolations().length) showSide('mission');
    showResult();
    if (S.design.moved && !S.lastStars) retune();
    // keep animating the final state
    requestAnimationFrame(idleAnim);
  }

  var lastIdle = 0;
  function idleAnim(now) {
    if (S.running || !S.net) return;
    var dt = lastIdle ? Math.min(0.1, (now - lastIdle) / 1000) : 0;
    lastIdle = now;
    editor.animate(dt);
    requestAnimationFrame(idleAnim);
  }

  // The mission's objectives for the design on the diagram (with "no B31 code violations"
  // when the B31 checks apply to it).
  function objectives() { return M.objectivesFor(S.mission, S.design); }

  // B31 code violations so far, each logged by the solver the moment it happened. A new
  // one during a run pops up at once; all of them are listed under Code check.
  function codeViolations() { return S.net ? CODES.violations(S.net) : []; }
  function announceViolations() {
    var vs = codeViolations();
    if (vs.length > (S.codeSeen || 0)) {
      var v = vs[vs.length - 1];
      toast('⚠ ' + v.code + ' ' + v.para + ' at ' + v.t.toFixed(1) + ' s: ' + v.title.toLowerCase() + ' (' + v.name + ')');
      S.codeSeen = vs.length;
    }
  }
  function renderCodeCheck(p) {
    if (!S.net) return;
    var vs = codeViolations(), applies = CODES.applies(S.design);
    if (!vs.length && !(applies && S.finished)) return;
    var box = h('div', { class: 'codecheck' + (vs.length ? ' bad' : ' ok') });
    box.appendChild(h('h3', null, 'Code check'));
    if (!vs.length) {
      box.appendChild(h('p', { class: 'small' }, '✓ No ASME B31 code violations in this test.'));
      p.appendChild(box);
      return;
    }
    box.appendChild(h('p', { class: 'small' }, vs.length + (vs.length === 1 ? ' violation' : ' violations') + ' of the ASME B31 Code, in the order they happened.' +
      (S.mission.sandbox ? ' The free build has no objectives to fail, so these are warnings only.' : ' Any violation fails the mission.')));
    vs.forEach(function (v) {
      var it = h('div', { class: 'violation' });
      it.appendChild(h('div', { class: 'v-head' }, '⚠ <b>' + esc(v.code + ' ' + v.para) + '</b> · ' + esc(v.title)));
      it.appendChild(h('div', { class: 'v-when small muted' }, esc(v.name) + ' · at ' + v.t.toFixed(1) + ' s'));
      it.appendChild(h('p', { class: 'small' }, rich(v.what)));
      it.appendChild(texEl(v.tex));
      it.appendChild(h('p', { class: 'small muted' }, rich(v.explain)));
      box.appendChild(it);
    });
    p.appendChild(box);
  }

  function evaluateObjectives(final) {
    if (!S.net) { S.results = null; return; }
    S.results = objectives().map(function (o) { return M.evaluate(o, S.net, final); });
  }

  function showScrub() {
    var n = S.net.history.t.length;
    var sc = $('scrub'); sc.max = n - 1; sc.value = S.idx;
    $('scrubBar').hidden = false;
    $('scrubT').textContent = 't = ' + S.net.history.t[S.idx].toFixed(1) + ' s';
    paintDiagram();
  }

  $('scrub').addEventListener('input', function () {
    if (!S.net) return;
    S.idx = +this.value;
    $('scrubT').textContent = 't = ' + S.net.history.t[S.idx].toFixed(1) + ' s';
    $('clock').textContent = 't = ' + S.net.history.t[S.idx].toFixed(1) + ' s';
    paintDiagram(); drawChart(); renderReadouts(); refreshEquations();
  });

  /* ---------------- painting live values on the diagram ---------------- */
  var PCOL = ['#28406e', '#2f6fd0', '#21a3a3', '#5ec962', '#e6c229', '#f2793a', '#d6304a'];
  function lerpCol(stops, t) {
    t = Math.max(0, Math.min(1, t)) * (stops.length - 1);
    var i = Math.min(stops.length - 2, Math.floor(t)), f = t - i;
    var a = stops[i], b = stops[i + 1];
    var c = [1, 3, 5].map(function (k) { var x = parseInt(a.substr(k, 2), 16), y = parseInt(b.substr(k, 2), 16); return Math.round(x + (y - x) * f); });
    return 'rgb(' + c.join(',') + ')';
  }
  function pColor(p, pmax) { return lerpCol(PCOL, Math.log(Math.max(p, 1e4) / 1e5) / Math.log(Math.max(pmax, 2e5) / 1e5)); }
  function tColor(T) { return lerpCol(['#3a86ff', '#2a6f97', '#7a6f4f', '#f2793a', '#d6304a'], (T - (K0 - 40)) / 160); } // T in K

  function pColorDeferred(p) { return { deferred: true, p: p }; }
  function at(arr, i) { return arr[Math.max(0, Math.min(arr.length - 1, i))]; }

  function paintDiagram() {
    var net = S.net;
    if (!net || S.idx < 0) { editor.setLive(null); return; }
    var i = S.idx, H = net.history, g = net.gas, live = { comps: {}, pipes: {} };
    var pmax = 2e5;
    net.nodes.forEach(function (n, k) { var v = at(H.p[k], i); if (v > pmax) pmax = v; });
    var t = H.t[i];
    S.design.components.forEach(function (c) {
      if (C.isSensor(c.type)) {
        var sv = M.probeSeries(net, { id: c.id, qty: qtyOf(c) });
        live.comps[c.id] = { text: sv ? sensorText(c, at(sv, i)) : 'not attached' };
        return;
      }
      var cn = net.compNodes[c.id]; if (!cn) return;
      var o = {};
      if (cn.main !== undefined) {
        var p = at(H.p[cn.main], i), T = at(H.T[cn.main], i);
        if (c.type === 'tank') {
          var mawp = net.nodes[cn.main].mawp;
          o.text = fmt(psia(p), 0) + ' psia · ' + fmt(degR(T), 0) + ' °R';
          o.fillFrac = p / mawp; o.fillColor = tColor(T);
          o.alarm = p > mawp;
        } else if (c.type === 'rack') {
          var nk = net.nodes[cn.main], m0 = g.density(H.p[cn.main][0], H.T[cn.main][0]) * nk.V;
          o.text = fmt(g.density(p, T) * nk.V / U.rhoStd(g.id) / U.FT3, 0) + ' scf · ' + fmt(psia(p), 0) + ' psia';
          o.fillFrac = g.density(p, T) * nk.V / m0; o.fillColor = tColor(T);
        } else if (c.type === 'vent') {
          o.text = qTxt(seriesAt(c.id, 'mdot', i), 1);
        } else if (c.type === 'supply') {
          o.text = qTxt(seriesAt(c.id, 'mdot', i), 1) + ' out';
        } else {
          o.text = pTxt(p, 1);
        }
      } else {
        var li = net.compLink[c.id], L = net.links[li], F = at(H.F[li], i);
        var pa = at(H.p[L.a], i), pb = at(H.p[L.b], i);
        o.text = qTxt(F, 1);
        if (L.type === 'valve') o.lift = L.liftAt(t);
        if (L.type === 'burst') o.burst = !!L.burst && (net.events.filter(function (e) { return e.comp === c.id; })[0] || { t: 1e9 }).t <= t;
        if (L.type === 'regulator' || L.type === 'relief') o.text += ' · ' + Math.round(100 * L.liftOf(pa, pb, t)) + '% open';
        if (L.type === 'line') o.color = pColorDeferred(0.5 * (pa + pb));
      }
      live.comps[c.id] = o;
    });
    Object.keys(live.comps).forEach(function (id) {
      var o = live.comps[id]; if (o.color && o.color.deferred) o.color = pColor(o.color.p, pmax);
    });
    S.design.pipes.forEach(function (p) {
      var li = net.pipeLink[p.id]; if (li === undefined) return;
      var L = net.links[li], F = at(H.F[li], i);
      var up = F >= 0 ? L.a : L.b, pu = at(H.p[up], i), Tu = at(H.T[up], i);
      var rho = g.density(pu, Tu), V = F / (rho * L.area);
      var pm = 0.5 * (at(H.p[L.a], i) + at(H.p[L.b], i));
      live.pipes[p.id] = { color: pColor(pm, pmax), speed: Math.sign(V) * Math.min(120, 8 * Math.sqrt(Math.abs(V))) };
    });
    editor.setLive(live);
  }

  function seriesAt(id, qty, i) {
    var s = S.net.series(id, qty);
    return s ? at(s, i) : NaN;
  }

  /* ---------------- chart ---------------- */
  function setChartTab(q) {
    S.tab = q;
    document.querySelectorAll('.chart-tabs [role=tab]').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-q') === q ? 'true' : 'false'); });
  }
  document.querySelectorAll('.chart-tabs [role=tab]').forEach(function (b) {
    b.addEventListener('click', function () { setChartTab(b.getAttribute('data-q')); drawChart(); });
  });

  function niceStep(span, n) {
    var raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / mag;
    return (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * mag;
  }

  function drawChart() {
    var cv = $('chart'), dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = cv.clientWidth, Hh = cv.clientHeight;
    if (!W) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); }
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, Hh);
    var unit = { p: 'psia', T: '°R', mdot: 'scfm' }[S.tab];
    var all = sensors();
    document.querySelectorAll('.chart-tabs [role=tab]').forEach(function (b) {
      var q = b.getAttribute('data-q'), n = all.filter(function (c) { return tabOf(qtyOf(c)) === q; }).length;
      b.textContent = QLABEL[q] + (n ? ' (' + n + ')' : '');
    });
    var probes = all.filter(function (c) { return tabOf(qtyOf(c)) === S.tab; }).map(function (c) {
      return { id: c.id, qty: qtyOf(c), color: sensorColor(c), comp: c };
    });
    var legend = $('legend'); legend.innerHTML = '';
    var net = S.net, dur = S.net ? S.dur || duration() : duration();
    probes.forEach(function (p) {
      var v = net && S.idx >= 0 ? M.probeSeries(net, p) : null;
      var sp = h('button', { class: 'lg', title: 'Select ' + p.comp.name + ' on the diagram' },
        '<i style="background:' + p.color + '"></i><b>' + esc(editor.displayName(p.comp)) + '</b> ' + esc(sensorWhere(p.comp)) +
        (v ? ' <span class="lg-v">' + esc(sensorText(p.comp, at(v, S.idx))) + '</span>' : ''));
      sp.addEventListener('click', function () { editor.select({ kind: 'comp', id: p.id }); });
      legend.appendChild(sp);
    });
    var series = [];
    if (net) probes.forEach(function (p) {
      var s = M.probeSeries(net, p); if (s) series.push({ p: p, v: s });
    });
    var objs = (S.mission.objectives || []).filter(function (o) { return tabOf(o.probe.qty) === S.tab; });
    var lo = Infinity, hi = -Infinity;
    series.forEach(function (s) { s.v.forEach(function (v) { if (v < lo) lo = v; if (v > hi) hi = v; }); });
    objs.forEach(function (o) {
      [o.min, o.max].forEach(function (v) { if (v !== undefined && (o.type !== 'band' || true)) { if (v < lo) lo = v; if (v > hi) hi = v; } });
    });
    if (lo === Infinity) { lo = 0; hi = 1; }
    if (S.tab !== 'T') lo = Math.min(lo, 0);
    if (hi - lo < 1e-6) { hi += 1; lo -= S.tab === 'T' ? 1 : 0; }
    var pad = (hi - lo) * 0.08; hi += pad; if (S.tab === 'T') lo -= pad;
    var L = 48, R = 10, T = 10, B = 26, pw = W - L - R, ph = Hh - T - B;
    var X = function (t) { return L + pw * t / dur; }, Y = function (v) { return T + ph * (1 - (v - lo) / (hi - lo)); };
    ctx.font = '11px system-ui, sans-serif';
    ctx.strokeStyle = '#263246'; ctx.fillStyle = '#8b9ab0'; ctx.lineWidth = 1;
    var ys = niceStep(hi - lo, 5);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (var v = Math.ceil(lo / ys) * ys; v <= hi + 1e-9; v += ys) {
      ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(W - R, Y(v)); ctx.stroke();
      ctx.fillText(+v.toFixed(6) + '', L - 6, Y(v));
    }
    var xs = niceStep(dur, 6);
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (var t = 0; t <= dur + 1e-9; t += xs) {
      ctx.beginPath(); ctx.moveTo(X(t), T); ctx.lineTo(X(t), T + ph); ctx.stroke();
      ctx.fillText(+t.toFixed(3) + ' s', X(t), T + ph + 6);
    }
    ctx.save(); ctx.translate(12, T + ph / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(unit, 0, 0); ctx.restore();
    // objective overlays
    objs.forEach(function (o) {
      ctx.save();
      if (o.type === 'band') {
        var y0 = Y(o.max !== undefined ? Math.min(o.max, hi) : hi), y1 = Y(o.min !== undefined ? Math.max(o.min, lo) : lo);
        ctx.fillStyle = 'rgba(128, 237, 153, 0.10)'; ctx.fillRect(X(o.from), y0, X(Math.min(o.to, dur)) - X(o.from), y1 - y0);
        ctx.strokeStyle = 'rgba(128, 237, 153, 0.5)'; ctx.setLineDash([4, 3]); ctx.strokeRect(X(o.from), y0, X(Math.min(o.to, dur)) - X(o.from), y1 - y0);
        ctx.fillStyle = 'rgba(128, 237, 153, 0.9)'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText(tagOf(o.probe.id) + ' target', X(o.from) + 4, y0 + 3);
      } else if (o.type === 'limit') {
        ctx.strokeStyle = 'rgba(255, 107, 107, 0.8)'; ctx.setLineDash([6, 4]);
        var lv = o.max !== undefined ? o.max : o.min;
        ctx.beginPath(); ctx.moveTo(L, Y(lv)); ctx.lineTo(W - R, Y(lv)); ctx.stroke();
        ctx.fillStyle = 'rgba(255, 107, 107, 0.9)'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        ctx.fillText(tagOf(o.probe.id) + ' limit ' + lv, L + 4, Y(lv) - 2);
      } else if (o.type === 'reach' || o.type === 'final') {
        var tx = o.type === 'reach' ? o.by : dur, tv = o.min !== undefined ? o.min : o.max;
        ctx.strokeStyle = 'rgba(255, 209, 102, 0.8)'; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(L, Y(tv)); ctx.lineTo(X(tx), Y(tv)); ctx.lineTo(X(tx), T + ph); ctx.stroke();
        ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(X(tx), Y(tv), 4, 0, 7); ctx.fill();
        ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillText(tagOf(o.probe.id) + ' ' + tv, X(tx) - 6, Y(tv) - 3);
      }
      ctx.restore();
    });
    // series
    var tt = net ? net.history.t : [];
    series.forEach(function (s) {
      ctx.strokeStyle = s.p.color; ctx.lineWidth = 2; ctx.beginPath();
      for (var i = 0; i < s.v.length; i++) { var x = X(tt[i]), y = Y(s.v[i]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.stroke();
    });
    if (net && S.idx >= 0 && !S.running) {
      ctx.strokeStyle = '#e6edf6'; ctx.setLineDash([2, 3]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X(tt[S.idx]), T); ctx.lineTo(X(tt[S.idx]), T + ph); ctx.stroke(); ctx.setLineDash([]);
    }
    if (!probes.length) {
      ctx.fillStyle = '#8b9ab0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText({ p: 'No pressure transducers yet.', T: 'No thermocouples yet.', mdot: 'No flow meters yet.' }[S.tab], L + pw / 2, T + ph / 2 - 9);
      ctx.fillText('Select a part or pipe, then tap ' + { p: 'Pressure', T: 'Thermocouple', mdot: 'Flow meter' }[S.tab] + ' in the parts bar.', L + pw / 2, T + ph / 2 + 9);
    } else if (!net) {
      ctx.fillStyle = '#8b9ab0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Run a test to see results.', L + pw / 2, T + ph / 2);
    }
  }
  window.addEventListener('resize', function () { drawChart(); });

  /* ---------------- side panels ---------------- */
  function showSide(tab) {
    S.sideTab = tab;
    document.querySelectorAll('.side-tabs [role=tab]').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-tab') === tab ? 'true' : 'false'); });
    $('missionPanel').hidden = tab !== 'mission';
    $('inspectPanel').hidden = tab !== 'inspect';
  }
  document.querySelectorAll('.side-tabs [role=tab]').forEach(function (b) {
    b.addEventListener('click', function () { showSide(b.getAttribute('data-tab')); });
  });

  function renderMissionPanel() {
    var m = S.mission, p = $('missionPanel'); p.innerHTML = '';
    if (m.sandbox) {
      p.appendChild(h('h2', null, 'Free build'));
      p.appendChild(h('p', null, rich(m.brief)));
      renderCodeCheck(p);
      var gas = G.gas(S.design.gas), st = gas.state(U.rToK(U.T_STD_R), U.rhoStd(gas.id));
      p.appendChild(h('h3', null, esc(gas.name) + ' at 14.696 psia, 519.67 °R (60 °F)'));
      p.appendChild(h('dl', { class: 'readouts' },
        '<dt>Molar mass</dt><dd>' + fmt(gas.M * 1000, 3) + ' lb/lbmol</dd>' +
        '<dt>Gas constant R</dt><dd>' + fmt(U.RU_US / (gas.M * 1000), 2) + ' ft·lbf/(lbm·°R)</dd>' +
        '<dt>' + rich('$\\gamma=c_p/c_v$') + '</dt><dd>' + fmt(st.cp / st.cv, 3) + '</dd>' +
        '<dt>Speed of sound</dt><dd>' + fmt(st.c / U.FT, 0) + ' ft/s</dd>' +
        '<dt>Density</dt><dd>' + fmt(st.rho / U.LBM * U.FT3, 5) + ' lbm/ft³</dd>' +
        '<dt>Critical temperature</dt><dd>' + fmt(degR(gas.Tc), 1) + ' °R</dd>'));
      renderGasModel(p, S.design.gas);
      p.appendChild(h('h3', null, 'How to build'));
      p.appendChild(h('p', { class: 'small muted' }, 'Tap a part to add it (or drag it onto the diagram). Drag from one port to another to lay a pipe, or tap one port then another. Select anything to edit it in the Inspector. Run a test to simulate the transient.'));
      return;
    }
    p.appendChild(h('h2', null, esc(m.title)));
    if (m.codeTag) p.appendChild(h('p', { class: 'code-tag' }, '<span class="chip">' + esc(m.codeTag.code) + '</span> <span class="small muted">' + esc(m.codeTag.paras) + '</span>'));
    p.appendChild(h('p', null, rich(m.brief)));
    var cost = M.designCost(S.design, C);
    p.appendChild(h('div', { class: 'budget' }, '<span>Gas <b>' + esc(G.gas(m.gas).name) + '</b></span><span>Test <b>' + m.duration + ' s</b></span>' +
      '<span>Cost <b>' + cost + '</b></span>'));
    p.appendChild(h('h3', null, 'Objectives'));
    p.appendChild(h('ul', { class: 'objectives', id: 'objList' }));
    renderObjectivesOnly();
    p.appendChild(h('h3', null, 'Stars'));
    p.appendChild(h('ul', { class: 'star-guide' },
      '<li><span class="m-stars">' + starsStr(1) + '</span> Meet every objective</li>' +
      '<li><span class="m-stars">' + starsStr(2) + '</span> …and cost <b>' + m.budget + '</b> or less</li>' +
      '<li><span class="m-stars">' + starsStr(3) + '</span> …and cost <b>' + m.par + '</b> or less</li>'));
    if (S.finished && S.results) {
      var st = S.lastStars !== undefined ? S.lastStars : 0, allPass = S.results.every(function (r) { return r.pass; });
      var msg;
      if (!allPass) msg = codeViolations().length ? 'Not yet. The design breaks the ASME B31 Code: see Code check below for the rule, by how much and how to fix it.' :
        'Not yet. Check the failed objectives against the chart, adjust, and test again.';
      else if (st === 1) msg = 'All objectives met. Bring the cost down to ' + m.budget + ' or less for a second star.';
      else if (st === 2) msg = 'Two stars. Bring the cost down to ' + m.par + ' or less for the third.';
      else msg = 'Three stars: every objective met for ' + m.par + ' or less. Nicely engineered.';
      var over = S.net ? S.net.events.filter(function (e) { return e.kind === 'overrated'; }) : [];
      if (over.length) msg += ' ' + over.map(function (e) {
        return tagOf(e.comp) + ' could not pass the flow within its rated capacity' + ' at ' + e.t.toFixed(1) + ' s';
      }).join('; ') + ': size it for the flow it has to pass.';
      if (S.design.assisted) msg = 'The ' + assistedName() + ' scores ' + st + (st === 1 ? ' star' : ' stars') + ', but it does not count toward your record. Reset to the starting diagram to earn stars with your own design.';
      p.appendChild(h('div', { class: 'result ' + (allPass ? 'win' : 'lose') }, '<div class="stars">' + starsStr(st) + '</div><div>' + msg + '</div>'));
    }
    renderCodeCheck(p);
    var d = h('details', { class: 'concept' });
    d.appendChild(h('summary', null, 'The physics'));
    d.appendChild(h('p', { class: 'small' }, rich(m.concept)));
    if (m.ref) d.appendChild(h('p', { class: 'small' }, '<a href="' + esc(m.ref.url) + '" target="_blank" rel="noopener">' + esc(m.ref.label) + '</a>'));
    p.appendChild(d);
    renderGasModel(p, m.gas);
    p.appendChild(h('h3', null, 'Hints'));
    var hb = h('div', { class: 'hints' });
    for (var i = 0; i < S.hints && i < m.hints.length; i++) hb.appendChild(h('p', null, rich(m.hints[i])));
    p.appendChild(hb);
    if (S.hints < m.hints.length) {
      var b = h('button', null, 'Show a hint (' + (S.hints + 1) + ' of ' + m.hints.length + ')');
      b.addEventListener('click', function () { S.hints++; renderMissionPanel(); });
      p.appendChild(b);
    }
    renderSolution(p, m);
    var row2 = h('div', { class: 'row' });
    var rs = h('button', { class: 'danger' }, 'Reset to the starting diagram');
    rs.addEventListener('click', function () {
      if (S.running) return;
      S.design = M.startingDesign(m); editor.setDesign(S.design, m); defaultTab(); designChanged();
    });
    row2.appendChild(rs);
    p.appendChild(row2);
  }

  // The suggested design as a small read-only P&ID: each part's key size under it, the
  // parts and pipes the solution adds or changes highlighted, edited pipes labelled.
  function num(v) { return String(+(+v).toPrecision(4)); }
  function specOf(c) {
    var P = c.params || {};
    switch (c.type) {
      case 'supply': return num(P.p) + ' psia';
      case 'tank': return num(P.V) + ' ft³';
      case 'rack': return num(P.n) + ' × K bottle';
      case 'orifice': case 'check': return C.Stock.label(c.type, 'd', P.d) || 'Ø ' + num(P.d) + ' in';
      case 'valve': return 'Cv ' + num(P.Cv);
      case 'regulator': return 'set ' + num(P.set) + ' psia, Cv ' + num(P.Cv);
      case 'relief': return num(P.set) + ' psia, ' + (C.Stock.RELIEF[P.orf] ? P.orf + ' orifice' : num(P.qr) + ' scfm');
      case 'burst': return num(P.dp) + ' psid, Ø ' + num(P.d) + ' in';
      case 'cooler': return num(P.Tout) + ' °R out';
      case 'line': return pipeSpec(P);
      default: return '';
    }
  }
  function pipeSpec(P) {
    return C.Stock.pipeLabel(Object.assign(C.defaults('pipe'), P), true) + ', ' + num(P.L) + ' ft';
  }
  function solutionDiagram(m) {
    var fig = h('figure', { class: 'sol-diagram' });
    var start = M.startingDesign(m), sol = M.solvedDesign(m);
    var before = {}, mark = {}, text = {}, pipeText = {};
    start.components.concat(start.pipes).forEach(function (x) { before[x.id] = JSON.stringify(x.params); });
    sol.components.forEach(function (c) {
      if (before[c.id] !== JSON.stringify(c.params)) mark[c.id] = true;
      var t = specOf(c); if (t) text[c.id] = t;
    });
    sol.pipes.forEach(function (p) {
      if (before[p.id] === JSON.stringify(p.params)) return;
      mark[p.id] = true;
      // every pipe the solution sizes is labelled: a hook-up at the default bore would not pass its flow
      var D = C.defaults('pipe');
      if (before[p.id] !== undefined || p.params.L !== D.L || p.params.D !== D.D) pipeText[p.id] = pipeSpec(p.params);
    });
    var box = h('div', { class: 'sol-diagram-scroll' });
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Suggested piping diagram for ' + m.title);
    box.appendChild(svg);
    fig.appendChild(box);
    E.preview(svg, sol, { mark: mark, text: text, pipeText: pipeText, uid: 'sol-' + m.id + '-' });
    // Fits the panel by default; a tap shows it at full size to read the labels.
    svg.style.maxWidth = svg.getAttribute('width') + 'px';
    if (S.solZoom) fig.classList.add('zoom');
    box.setAttribute('role', 'button'); box.setAttribute('tabindex', '0');
    var zoom = function () { S.solZoom = fig.classList.toggle('zoom'); };
    box.addEventListener('click', zoom);
    box.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); zoom(); } });
    fig.appendChild(h('figcaption', { class: 'small muted' }, '<span class="hl">Orange</span> parts and pipes are the ones you add or change. Tap the diagram to zoom in or out.'));
    return fig;
  }

  // Suggested solution: hidden behind a button so it is never a spoiler by accident.
  // Reading it costs nothing; loading the design means runs of it are not recorded.
  function renderSolution(p, m) {
    var w = SOL && SOL.walkthrough(m);
    if (!w) return;
    var d = h('details', { class: 'eqbox solution', id: 'solDetails' });
    if (S.solOpen) d.open = true;
    d.appendChild(h('summary', null, 'Suggested solution'));
    d.addEventListener('toggle', function () { S.solOpen = d.open; });
    if (S.design.assisted) d.appendChild(h('p', { class: 'small lag' }, 'The ' + assistedName() + ' is on the diagram. Its runs do not count toward your stars until you reset.'));
    if (!S.solShown) {
      d.appendChild(h('p', { class: 'small muted' }, 'This gives away the expected answer and the working behind it. Try the hints first if you would rather work it out.'));
      var show = h('button', null, 'Show the suggested solution');
      show.addEventListener('click', function () { S.solShown = true; S.solOpen = true; renderMissionPanel(); });
      d.appendChild(show);
      p.appendChild(d);
      return;
    }
    d.appendChild(h('p', null, rich(w.summary)));
    d.appendChild(solutionDiagram(m));
    var bl = SOL.buildList ? SOL.buildList(m) : [];
    if (bl.length) {
      d.appendChild(h('h4', null, 'What to build'));
      var ol = h('ol', { class: 'small build-list' });
      bl.forEach(function (x) { ol.appendChild(h('li', null, rich(x.text))); });
      d.appendChild(ol);
      d.appendChild(h('p', { class: 'small muted' }, 'Pipe sizes count: a pipe left at the default 0.3 in bore can starve a part of flow.'));
    }
    var wrap = h('div', { class: 'eqs' });
    w.steps.forEach(function (st, i) {
      var box = h('div', { class: 'eq' });
      box.appendChild(h('div', { class: 'eq-title' }, (i + 1) + '. ' + rich(st.title)));
      box.appendChild(h('p', { class: 'small' }, rich(st.text)));
      if (st.tex) box.appendChild(texEl(st.tex));
      wrap.appendChild(box);
    });
    d.appendChild(wrap);
    d.appendChild(h('h4', null, 'What a test shows'));
    d.appendChild(h('p', { class: 'small' }, rich(w.result)));
    if (w.alternatives && w.alternatives.length) {
      d.appendChild(h('h4', null, 'Other options'));
      w.alternatives.forEach(function (a) {
        d.appendChild(h('p', { class: 'small' }, '<b>' + esc(a.title) + '</b> <span class="m-stars" aria-label="' + a.stars + ' stars">' + starsStr(a.stars) + '</span><br>' + rich(a.text)));
      });
    }
    var row = h('div', { class: 'row' });
    if (!S.solConfirm) {
      var ld = h('button', { class: 'primary' }, 'Load this design');
      ld.addEventListener('click', function () { S.solConfirm = true; renderMissionPanel(); });
      row.appendChild(ld);
    } else {
      d.appendChild(h('p', { class: 'small' }, 'This replaces your diagram. Runs of the suggested design show their score but do not count toward your stars. Reset to the starting diagram to play for stars again.'));
      var yes = h('button', { class: 'primary' }, 'Replace my diagram');
      yes.addEventListener('click', function () {
        if (S.running) return;
        S.solConfirm = false;
        S.design = M.solvedDesign(m); S.design.assisted = true;
        editor.setDesign(S.design, m); defaultTab(); designChanged();
        toast('Suggested design loaded. Run a test to see it work.');
      });
      var no = h('button', null, 'Cancel');
      no.addEventListener('click', function () { S.solConfirm = false; renderMissionPanel(); });
      row.appendChild(yes); row.appendChild(no);
    }
    d.appendChild(row);
    p.appendChild(d);
  }

  // A size picked from the off-the-shelf list (stock.js). A pipe size sets bore, wall and roughness.
  function renderSizes(p, item, pd, sizes, isLine, full, isCustom, free) {
    var id = 'f_' + pd.key + (isCustom ? '_size' : ''), f = h('div', { class: 'field size' });
    f.appendChild(h('label', { for: id }, rich(isLine ? 'Size' : pd.label)));
    var sel = h('select', { id: id }), groups = {}, cur = isLine ? C.Stock.findPipe(full) : C.Stock.find(item.type, pd.key, full[pd.key]);
    // a rated pipe is line pipe, so tubing is not offered for it
    var offer = isLine && C.isRated(full) ? sizes.filter(function (o) { return o.nps || o === cur; }) : sizes;
    offer.forEach(function (o) {
      var op = h('option', { value: String(sizes.indexOf(o)) }, esc(o.label)), into = sel;
      if (o.group) {
        into = groups[o.group];
        if (!into) { into = groups[o.group] = h('optgroup', { label: o.group }); sel.appendChild(into); }
      }
      if (o === cur && !isCustom) op.selected = true;
      into.appendChild(op);
    });
    if (free) { var oc = h('option', { value: 'custom' }, 'Custom…'); if (isCustom) oc.selected = true; sel.appendChild(oc); }
    sel.disabled = S.running;
    sel.addEventListener('change', function () {
      if (sel.value === 'custom') { S.custom = item.id + '.' + pd.key; renderInspector(); return; }
      S.custom = null;
      var o = sizes[+sel.value];
      if (isLine) C.Stock.setPipe(item.params, o); else item.params[pd.key] = o.v;
      editor.render(); designChanged(); renderInspector();
    });
    f.appendChild(h('div', { class: 'ctl' })).appendChild(sel);
    p.appendChild(f);
  }

  function renderObjectivesOnly() {
    var ul = $('objList'); if (!ul) return;
    ul.innerHTML = '';
    objectives().forEach(function (o, i) {
      var r = S.results && S.results[i];
      var status = r ? r.status : 'pending';
      var icon = status === 'pass' ? '✓' : status === 'fail' ? '✗' : '•';
      var li = h('li', { class: status }, '<span class="st">' + icon + '</span><span>' + rich(o.label) +
        (r && r.detail ? '<span class="detail">' + rich(r.detail) + '</span>' : '') + '</span>');
      ul.appendChild(li);
    });
  }

  /* ---------------- inspector ---------------- */
  function renderInspector() {
    var p = $('inspectPanel'); p.innerHTML = '';
    var sel = editor.selected;
    if (!sel) {
      p.appendChild(h('p', { class: 'empty' }, 'Select a part or a pipe on the diagram to edit it and read its live values.'));
      p.appendChild(h('p', { class: 'small muted' }, 'Keyboard: Delete removes the selection, R rotates it.'));
      return;
    }
    var isPipe = sel.kind === 'pipe';
    var item = isPipe ? editor.pipe(sel.id) : editor.comp(sel.id);
    if (!item) { editor.selected = null; renderInspector(); return; }
    var type = isPipe ? 'pipe' : item.type;
    var title = isPipe ? 'Pipe' : editor.displayName(item);
    p.appendChild(h('h2', null, esc(title) + (item.locked ? ' <span class="badge">fixed</span>' : '')));
    if (!isPipe) p.appendChild(h('p', { class: 'small muted' }, rich(C.CATALOG[type].desc)));
    else p.appendChild(h('p', { class: 'small muted' }, rich('Wall friction, fittings losses and compressibility are all included. Its gas volume counts toward the line capacitance. Give it a material to rate it: its ASME B31.8 design pressure, $P=\\frac{2St}{D_o}\\,F\\,E\\,T$ with $E=T=1$, is then checked against the higher end pressure.')));

    if (!isPipe && !item.locked) {
      var nf = h('div', { class: 'field' });
      nf.appendChild(h('label', { for: 'f_name' }, 'Label'));
      var ni = h('input', { id: 'f_name', type: 'text', maxlength: '24', placeholder: C.CATALOG[type].label });
      ni.value = item.name || '';
      ni.disabled = S.running;
      ni.addEventListener('change', function () { item.name = ni.value.trim().slice(0, 24) || undefined; editor.render(); designChanged(); });
      nf.appendChild(h('div', { class: 'ctl' })).appendChild(ni);
      p.appendChild(nf);
    }
    var params = C.paramList(type), regCapUpdate = null;
    // A mission takes off-the-shelf sizes only; the free build adds "Custom" to every size list.
    var free = !!S.mission.sandbox, isLine = isPipe || type === 'line', St = C.Stock;
    var full = Object.assign(C.defaults(type), item.params);
    var editable = function (key) {
      if (!free && type === 'valve' && key === 'xT') return false; // comes with the valve
      return !item.locked || (item.editable && item.editable.indexOf(key) >= 0);
    };
    var inStock = function (key) { return isLine ? !!St.findPipe(full) : !!St.find(type, key, full[key]); };
    var custom = function (key) { return free && (S.custom === item.id + '.' + key || !inStock(key)); };
    var shown = function (pd) {
      if (pd.key === 'qr') return full.orf === 'rated';
      // a stock pipe size brings its wall and roughness with it
      if (isLine && (pd.key === 't' || pd.key === 'eps') && editable('D') && !custom('D')) return false;
      return !(pd.rated && !C.isRated(full));
    };
    var given = [];   // fixed values of a part the mission has locked: information, not controls
    if (params.some(function (pd) { return shown(pd) && editable(pd.key); })) p.appendChild(h('h3', null, 'Settings'));
    params.forEach(function (pd) {
      if (!shown(pd)) return;
      if (!editable(pd.key)) {
        var gv = item.params[pd.key] !== undefined ? item.params[pd.key] : pd.def;
        if (pd.type === 'select') pd.options.forEach(function (o) { if (o[0] === gv) gv = o[1]; });
        var gl = isLine && pd.key === 'D' ? (St.findPipe(full) || {}).label : St.label(type, pd.key, gv);
        given.push('<dt>' + rich(isLine && gl ? 'Size' : pd.label) + '</dt><dd>' + esc(gl || String(gv)) + (pd.unit && !gl ? ' ' + esc(pd.unit) : '') + '</dd>');
        return;
      }
      var sizes = isLine && pd.key === 'D' ? St.pipeSizes(item.sizes) : St.list(type, pd.key);
      if (sizes) {
        renderSizes(p, item, pd, sizes, isLine, full, custom(pd.key), free);
        if (!custom(pd.key)) return;
      }
      var f = h('div', { class: 'field' });
      var id = 'f_' + pd.key;
      f.appendChild(h('label', { for: id }, rich(pd.label)));
      var ctl = h('div', { class: 'ctl' });
      var val = item.params[pd.key] !== undefined ? item.params[pd.key] : pd.def;
      var inp;
      if (pd.type === 'select') {
        inp = h('select', { id: id });
        pd.options.forEach(function (o) { if (o[0] === 'rated' && pd.key === 'orf' && !free) return; var op = h('option', { value: o[0] }, esc(o[1])); if (o[0] === val) op.selected = true; inp.appendChild(op); });
      } else {
        inp = h('input', { id: id, type: 'number', min: pd.min, max: pd.max, step: pd.step, inputmode: 'decimal' });
        inp.value = val;
      }
      inp.disabled = S.running;
      inp.addEventListener('change', function () {
        var v = pd.type === 'select' ? inp.value : parseFloat(inp.value);
        if (pd.type !== 'select') {
          if (!isFinite(v)) { inp.value = val; return; }
          v = Math.max(pd.min, Math.min(pd.max, v));
          inp.value = v;
        }
        item.params[pd.key] = v; val = v;
        if (regCapUpdate && (pd.key === 'Cv' || pd.key === 'set')) regCapUpdate();
        if (isPipe || pd.key === 'd' || pd.key === 'V') editor.render();
        designChanged();
        // line pipe grades belong to steel pipe: a tube that is given one becomes the nearest pipe size
        if (pd.key === 'grade' && C.isRated(item.params) && inStock('D')) {
          var now = St.findPipe(Object.assign(C.defaults(type), item.params));
          if (now && !now.nps) { St.setPipe(item.params, St.nearestPipe(Object.assign(C.defaults(type), item.params), item.sizes)); editor.render(); designChanged(); }
        }
        if (pd.key === 'grade' || type === 'relief') renderInspector();
      });
      ctl.appendChild(inp);
      if (pd.unit !== undefined) ctl.appendChild(h('span', { class: 'unit' }, esc(pd.unit)));
      f.appendChild(ctl);
      p.appendChild(f);
    });
    if (given.length) {
      p.appendChild(h('h3', null, 'Given'));
      p.appendChild(h('dl', { class: 'readouts' }, given.join('')));
    }
    if (type === 'valve' || type === 'regulator') {
      var Pv = Object.assign(C.defaults(type), item.params), eq = C.cvEquivalent(Pv.Cv, type === 'regulator' ? C.REG_XT : Pv.xT);
      p.appendChild(h('p', { class: 'small muted' }, rich('Same choked flow as an orifice with $C_dA=' + fmt(eq.CdA, 4) + '\\ \\mathrm{in^2}$ (Ø ' + fmt(eq.d, 3) +
        ' in at $C_d=0.8$), for air or nitrogen' + (type === 'regulator' ? ' at full open' : '') + '.')));
    }
    if (type === 'regulator') {
      var capGas = S.design.gas || 'air';
      var capP = h('p', { class: 'small', id: 'regCap' });
      var capTxt = function () {
        var rp = Object.assign(C.defaults('regulator'), item.params), q = C.regulatorCapacity(rp.Cv, rp.set, capGas);
        capP.innerHTML = '<strong>Rated flow ' + fmt(q, q >= 100 ? 0 : 1) + ' scfm</strong> ' + rich('of ' + G.gas(capGas).name + ', wide open with the inlet at ' + C.REG_RATING_INLET + '× set (' + fmt(C.REG_RATING_INLET * rp.set, 0) + ' psia). It follows from $C_v$ and set: change either to see it move. Assumed: $x_T=' + C.REG_XT + '$ and a droop of ' + 100 * C.REG_DROOP + ' % of set at full open.');
        capP.querySelectorAll('[data-inline]').forEach(typeset);
      };
      capTxt(); regCapUpdate = capTxt;
      p.appendChild(capP);
    }
    if (type === 'relief') {
      var Pr = Object.assign(C.defaults(type), item.params), qr = C.reliefQr(Pr), re = C.reliefEquivalent(qr, Pr.set);
      p.appendChild(h('p', { class: 'small', id: 'reliefCap' }, '<strong>Rated capacity ' + fmt(qr, 0) + ' scfm of air</strong>' + (St.RELIEF[Pr.orf] ? ', from the orifice letter and the set pressure.' : '.')));
      p.appendChild(h('p', { class: 'small muted' }, 'Rated in scfm of air at 10 % overpressure (' + fmt(1.1 * Pr.set, 1) + ' psia inlet, ASME VIII): a flow area ' + rich('$C_dA=' + fmt(re.CdA, 4) + '\\ \\mathrm{in^2}$') +
        ' (Ø ' + fmt(re.d, 3) + ' in at ' + rich('$C_d=0.8$') + '). If its inlet climbs above ' + fmt(1.1 * Pr.set, 1) + ' psia for 0.2 s, the flow is past its rating and the mission fails.'));
    }
    if (!isPipe && item.params.failOpenAt !== undefined) {
      p.appendChild(h('p', { class: 'small', style: 'color:var(--warn)' }, 'Scripted fault: this regulator fails wide open at ' + item.params.failOpenAt + ' s.'));
    }

    p.appendChild(h('h3', null, 'Values'));
    p.appendChild(h('dl', { class: 'readouts', id: 'readouts' }));
    renderReadouts();
    if (S.sideTab === 'inspect') refreshEquations();

    if (!isPipe && C.isSensor(type)) renderSensorPlace(p, item);
    else renderInstrumentButtons(p, item, isPipe);

    var row2 = h('div', { class: 'row' });
    if (!isPipe && !item.locked && !C.isSensor(type)) {
      var rot = h('button', null, '↻ Rotate');
      rot.addEventListener('click', function () { editor.rotateSelected(); });
      rot.disabled = S.running;
      row2.appendChild(rot);

    }
    if (!item.locked) {
      var del = h('button', { class: 'danger' }, 'Delete');
      del.addEventListener('click', function () { editor.removeSelected(); });
      del.disabled = S.running;
      row2.appendChild(del);
    }
    p.appendChild(row2);
    var cost = C.cost(type, Object.assign(C.defaults(type), item.params));
    if (!isPipe && C.isSensor(type)) p.appendChild(h('p', { class: 'small muted' }, 'Instruments are free: they never count toward cost.'));
    else if (!item.locked || (item.editable && item.editable.length)) {
      var unchanged = item.existing && item.orig && Object.keys(item.orig).every(function (k) { return item.orig[k] === item.params[k]; });
      p.appendChild(h('p', { class: 'small muted' }, unchanged ? 'Already in the ground: free unless you change it (replacing it costs ' + cost + ').' : 'Cost: ' + cost));
    }
    if (isPipe || type === 'line') {
      var pd0 = C.designPressure(Object.assign(C.defaults(type), item.params));
      if (pd0 !== null) p.appendChild(h('p', { class: 'small' }, 'B31.8 design pressure: <b>' + fmt(pd0, 0) + ' psig</b> (' + fmt(pd0 + U.P_ATM_PSIA, 0) + ' psia) at or below 250 °F. Gas from a hotter source lowers it during a test (Table 841.1.8-1).'));
    }
    renderEquations(p, item, type, isPipe);
  }

  /* ---------------- equations & sources ---------------- */
  // KaTeX is vendored and loaded the first time an equation is shown; if the vendored
  // copy cannot be fetched, the same version is tried from a CDN. Until one loads (or if
  // neither can), each equation shows as plain readable text, never as TeX source.
  var KATEX_FROM = ['vendor/katex/', 'https://cdn.jsdelivr.net/npm/katex@0.16.47/dist/'];
  var katexState = window.katex ? 'ready' : 'idle';
  function loadKatex(k) {
    k = k || 0;
    if (k === 0 && katexState !== 'idle') return;
    if (k >= KATEX_FROM.length) { katexState = 'failed'; return; }
    katexState = 'loading';
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = KATEX_FROM[k] + 'katex.min.css';
    var js = document.createElement('script'); js.src = KATEX_FROM[k] + 'katex.min.js';
    js.onload = function () { katexState = 'ready'; document.querySelectorAll('[data-tex]').forEach(typeset); };
    js.onerror = function () { css.remove(); js.remove(); loadKatex(k + 1); };
    document.head.appendChild(css);
    document.head.appendChild(js);
  }
  function typeset(el) {
    var src = el.getAttribute('data-tex');
    if (katexState === 'ready' && window.katex) {
      try { window.katex.render(src, el, { throwOnError: false, displayMode: !el.hasAttribute('data-inline'), output: 'htmlAndMathml' }); return; } catch (e) { /* fall through */ }
    }
    el.textContent = el.hasAttribute('data-inline') ? R.tex.toText(src).replace(/\n/g, ' ') : R.tex.toText(src);
    if (katexState === 'idle') loadKatex();
  }
  function texEl(src, cls) { var d = h('div', { class: 'tex ' + (cls || ''), 'data-tex': src }); typeset(d); return d; }
  function srcList(list) {
    if (!list || !list.length) return null;
    var ul = h('ul', { class: 'srcs' });
    list.forEach(function (sx) {
      if (!sx) return;
      ul.appendChild(h('li', null, rich(sx.text) + (sx.url ? ' <a href="' + esc(sx.url) + '" target="_blank" rel="noopener">Open source</a>' : '')));
    });
    return ul;
  }
  function eqBlocks(blocks) {
    var wrap = h('div', { class: 'eqs' });
    blocks.forEach(function (b) {
      var box = h('div', { class: 'eq' });
      box.appendChild(h('div', { class: 'eq-title' }, rich(b.title)));
      box.appendChild(texEl(b.tex));
      if (b.sub) box.appendChild(texEl(b.sub, 'sub'));
      if (b.note) box.appendChild(h('p', { class: 'small muted' }, rich(b.note)));
      if (b.lag) box.appendChild(h('p', { class: 'small lag' }, rich(b.lag)));
      var sl = srcList(b.src); if (sl) box.appendChild(sl);
      wrap.appendChild(box);
    });
    return wrap;
  }
  var EQ_OPEN = 'manifold.eqOpen';
  function eqOpenPref() { try { return localStorage.getItem(EQ_OPEN) === '1'; } catch (e) { return false; } }
  function liveNow(kind, id) {
    if (!S.net || S.idx < 0) return null;
    try { return R.liveFor(S.net, S.idx, kind, id); } catch (e) { return null; }
  }
  function renderEquations(p, item, type, isPipe) {
    var d = h('details', { class: 'eqbox', id: 'eqDetails' });
    if (eqOpenPref()) d.open = true;
    d.appendChild(h('summary', null, 'Equations & sources'));
    d.appendChild(h('p', { class: 'small muted' }, 'Units: psia (psi for a difference, psig for gauge), °R, lbm, ft, in, s. ' +
      'Flow in scfm at 14.696 psia and 60 °F (519.67 °R). ' + rich('$g_c=32.174\\ \\mathrm{lbm\\,ft/(lbf\\,s^2)}$') + '. ' +
      'The second line under each equation puts in the numbers at the time on the timeline.'));
    d.appendChild(h('div', { id: 'eqBody' }));
    var defs = R.defaults(type);
    if (defs.length) {
      d.appendChild(h('h4', null, 'Where the values come from'));
      var ul = h('ul', { class: 'defaults' });
      defs.forEach(function (x) {
        var li = h('li', { class: 'def ' + x.check });
        li.appendChild(h('div', { class: 'def-head' }, '<b>' + rich(x.name) + '</b> <span class="def-val">' + rich(x.value) + '</span> <span class="badge chk-' + x.check + '">' + esc(R.LABELS[x.check]) + '</span>'));
        if (x.why) li.appendChild(h('p', { class: 'small' }, rich(x.why)));
        var sl = srcList(x.sources); if (sl) li.appendChild(sl);
        ul.appendChild(li);
      });
      d.appendChild(ul);
      d.appendChild(h('p', { class: 'small muted' }, 'Checked against source: read against the page named. Standard value: a textbook or code figure that is cited but was not re-read for this game. Game assumption: a modelling choice with the reason given. Starting value: only a place to start.'));
    }
    d.addEventListener('toggle', function () {
      try { localStorage.setItem(EQ_OPEN, d.open ? '1' : '0'); } catch (e) { /* ignore */ }
      if (d.open) refreshEquations(true);
    });
    p.appendChild(d);
    S.eqFor = { kind: isPipe ? 'pipe' : 'comp', id: item.id, type: type, item: item };
    refreshEquations(true);
  }
  var lastEq = 0;
  function refreshEquations(force) {
    var d = $('eqDetails'), body = $('eqBody');
    if (!d || !body || !S.eqFor || !d.open) return;
    var now = performance.now();
    if (!force && S.running && now - lastEq < 400) return;
    lastEq = now;
    var f = S.eqFor, params = Object.assign(C.defaults(f.type), f.item.params || {});
    var gasId = S.net ? S.net.gas.id : S.design.gas;
    var lv = C.isSensor(f.type) ? null : liveNow(f.kind, f.id);
    var blocks = R.equations(f.type, params, lv, gasId);
    if (C.isSensor(f.type) && f.item.at) {
      var at0 = f.item.at, host = at0.pipe ? { kind: 'pipe', id: at0.pipe } : { kind: 'comp', id: at0.c };
      var hostItem = at0.pipe ? editor.pipe(at0.pipe) : editor.comp(at0.c);
      if (f.type === 'fm' && hostItem) {
        var hlv = liveNow(host.kind, host.id);
        blocks = blocks.slice(0, 1);
        blocks[0] = Object.assign({}, R.equations(at0.pipe ? 'pipe' : hostItem.type, hostItem.params, hlv, gasId).filter(function (b) { return b.title === 'Standard flow'; })[0] || blocks[0]);
      }
    }
    body.innerHTML = '';
    body.appendChild(h('p', { class: 'small muted live-note' }, lv ? rich('Numbers at $t=' + fmt(lv.t, 1) + '\\ \\mathrm{s}$ of the last test.') : 'Run a test to see the equations with your numbers.'));
    body.appendChild(eqBlocks(blocks));
  }

  function renderGasModel(p, gasId) {
    var info = R.gasInfo(gasId), d = h('details', { class: 'eqbox' });
    d.appendChild(h('summary', null, 'Gas model, units & sources'));
    d.appendChild(h('p', { class: 'small' }, 'Pressures are in psia (absolute), pressure differences in psi, temperatures in °R (°F + 459.67) and gas flow in scfm: standard cubic feet per minute at 14.696 psia and 60 °F (519.67 °R). Diameters and wall thicknesses are in inches, pipe lengths in ft and volumes in ft³. Valves and regulators are sized by their flow coefficient Cv. The solver works in SI internally and converts at the edges.'));
    d.appendChild(h('h4', null, esc(info.name) + ' properties'));
    var ul = h('ul', { class: 'defaults' });
    info.rows.forEach(function (x) {
      var li = h('li', { class: 'def' });
      li.appendChild(h('div', { class: 'def-head' }, '<b>' + rich(x.name) + '</b> <span class="def-val">' + rich(x.value) + '</span>' + (x.check ? ' <span class="badge chk-' + x.check + '">' + esc(R.LABELS[x.check]) + '</span>' : '')));
      if (x.note) li.appendChild(h('p', { class: 'small lag' }, rich(x.note)));
      var sl = srcList(x.sources); if (sl) li.appendChild(sl);
      ul.appendChild(li);
    });
    d.appendChild(ul);
    d.appendChild(h('h4', null, 'Equations'));
    d.appendChild(eqBlocks(info.equations));
    p.appendChild(d);
  }

  // Inspector for an instrument: where it reads.
  function renderSensorPlace(p, item) {
    p.appendChild(h('h3', null, 'Reads at'));
    var f = h('div', { class: 'field' });
    f.appendChild(h('label', { for: 'f_at' }, 'Location'));
    var sel = h('select', { id: 'f_at' }), opts = [], cur = JSON.stringify(item.at || null);
    S.design.components.forEach(function (c) {
      if (C.isSensor(c.type)) return;
      var def = C.CATALOG[c.type];
      if (def.node === 'device' && item.type !== 'fm') ['in', 'out'].forEach(function (pn) { opts.push({ c: c.id, p: pn }); });
      else opts.push({ c: c.id });
    });
    S.design.pipes.forEach(function (q) { opts.push({ pipe: q.id }); });
    opts = opts.filter(function (a) { return C.canAttach(item.type, a, S.design); });
    if (!C.canAttach(item.type, item.at, S.design)) sel.appendChild(h('option', { value: 'null' }, 'Not attached'));
    opts.forEach(function (a) {
      var v = JSON.stringify(a), o = h('option', { value: v }, esc(editor.describeAt(a).replace(/^pipe /, 'Pipe ')));
      if (v === cur) o.selected = true;
      sel.appendChild(o);
    });
    sel.disabled = !!item.locked || S.running;
    sel.addEventListener('change', function () { item.at = JSON.parse(sel.value); editor.render(); designChanged(); });
    f.appendChild(h('div', { class: 'ctl' })).appendChild(sel);
    p.appendChild(f);
    if (item.at && item.at.p && !item.locked) {
      var seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Side of the part' });
      [['in', 'Inlet'], ['out', 'Outlet']].forEach(function (o) {
        var b = h('button', { 'aria-pressed': item.at.p === o[0] ? 'true' : 'false' }, o[1]);
        b.disabled = S.running;
        b.addEventListener('click', function () { item.at = { c: item.at.c, p: o[0] }; editor.render(); designChanged(); });
        seg.appendChild(b);
      });
      p.appendChild(seg);
    }
    p.appendChild(h('p', { class: 'small muted' }, item.locked ? 'This mission checks its objectives with this instrument.' :
      'You can also drag it onto another part, inlet, outlet or pipe.'));
  }

  // Quick-add instruments on the selected part or pipe, and list the ones already there.
  function renderInstrumentButtons(p, item, isPipe) {
    p.appendChild(h('h3', null, 'Instruments'));
    var here = sensors().filter(function (c) { return c.at && (isPipe ? c.at.pipe === item.id : c.at.c === item.id); });
    if (here.length) {
      var ul = h('div', { class: 'row' });
      here.forEach(function (c) {
        var b = h('button', { class: 'tagbtn' }, '<i style="background:' + sensorColor(c) + '"></i>' + esc(editor.displayName(c)) + (c.at.p ? ' (' + c.at.p + 'let)' : ''));
        b.addEventListener('click', function () { editor.select({ kind: 'comp', id: c.id }); });
        ul.appendChild(b);
      });
      p.appendChild(ul);
    }
    var row = h('div', { class: 'row' }), dev = !isPipe && C.CATALOG[item.type].node === 'device';
    var base = isPipe ? { pipe: item.id } : { c: item.id };
    var choices = [['pt', dev ? { c: item.id, p: 'in' } : base, '+ Pressure'], ['tc', dev ? { c: item.id, p: 'in' } : base, '+ Temperature'], ['fm', base, '+ Flow']];
    choices.forEach(function (ch) {
      if (!C.canAttach(ch[0], ch[1], S.design)) return;
      var b = h('button', { title: C.CATALOG[ch[0]].desc }, esc(ch[2]));
      b.disabled = S.running;
      b.addEventListener('click', function () { placeSensor(ch[0], ch[1]); });
      row.appendChild(b);
    });
    p.appendChild(row);
    if (dev) p.appendChild(h('p', { class: 'small muted' }, 'Pressure and temperature go on the inlet; switch an instrument to the outlet in its own settings.'));
  }

  function renderReadouts() {
    var dl = $('readouts'); if (!dl) return;
    var sel = editor.selected, net = S.net;
    if (!net || S.idx < 0 || !sel) { dl.innerHTML = '<dt>Run a test to see values.</dt><dd></dd>'; return; }
    var i = S.idx, H = net.history, g = net.gas, t = H.t[i], rows = [];
    function row(k, v) { rows.push('<dt>' + k + '</dt><dd>' + v + '</dd>'); }
    // B31 code violations of this part up to the moment on the timeline
    function codeRows(id) {
      codeViolations().filter(function (v) { return v.comp === id && v.t <= t; }).forEach(function (v) {
        row('Code', '<span class="badge hot">⚠</span> ' + esc(v.code + ' ' + v.para + ': ' + v.title.toLowerCase()) + ' at ' + v.t.toFixed(1) + ' s');
      });
    }
    function pipeRows(L, li) {
      var Fv = at(H.F[li], i), pa = at(H.p[L.a], i), pb = at(H.p[L.b], i);
      var up = Fv >= 0 ? L.a : L.b, pu = at(H.p[up], i), Tu = at(H.T[up], i), rho = g.density(pu, Tu);
      var st = g.state(Tu, rho), V = Math.abs(Fv) / (rho * L.area), mu = g.viscosity(Tu);
      var Re = Math.abs(Fv) / L.area * L.pipe.D / mu, f = F.frictionFactor(Re, L.pipe.eps / L.pipe.D);
      row('Flow', qTxt(Fv));
      row('Pressure drop', fmt(psia(Math.abs(pa - pb))) + ' psi');
      row('Inlet velocity', fmt(V / U.FT) + ' ft/s');
      row('Inlet Mach number', fmt(V / st.c, 3));
      row('Reynolds number', Re > 0 ? Math.round(Re).toLocaleString() + (Re < 2000 ? ' (laminar)' : Re < 4000 ? ' (transition)' : ' (turbulent)') : '\u2013');
      row('Friction factor f', Re > 0 ? fmt(f, 4) : '\u2013');
      row('fL/D', Re > 0 ? fmt(f * L.pipe.L / L.pipe.D) : '\u2013');
      if (L.pDesign !== undefined) {
        var pg = (Math.max(pa, pb) - net.pamb);
        row('Pressure (higher end)', fmt(psia(pg), 1) + ' psig (' + fmt(psia(pg + net.pamb), 1) + ' psia)');
        row('Design pressure', fmt(psia(L.pDesign), 0) + ' psig (' + fmt(psia(L.pDesign + net.pamb), 0) + ' psia)' + (pg > L.pDesign ? ' <span class="badge hot">exceeded</span>' : ''));
      }
      codeRows(L.id);
    }
    function scf(kg) { return fmt(kg / U.rhoStd(g.id) / U.FT3) + ' scf (' + fmt(kg / U.LBM) + ' lbm)'; }
    function rackRows(c, nd, k, p, T, r, st) {
      var m = r * nd.V, m0 = g.density(H.p[k][0], H.T[k][0]) * nd.V, rv = net.reserve(c.id, i);
      row('Bottles', nd.bottles + ' × ' + fmt(nd.V / nd.bottles / U.FT3, 2) + ' ft³ = ' + fmt(nd.V / U.FT3, 2) + ' ft³ water volume');
      row('Gas at start', scf(m0));
      row('Gas left', scf(m) + ', Z ' + fmt(st.Z, 3));
      row('Used so far', scf(m0 - m));
      if (rv && rv.pNeed !== null) {
        var who = editor.comp(rv.by), name = who ? editor.displayName(who) : rv.by;
        row('Still usable', scf(Math.max(0, rv.usable)) + (rv.usable <= 0 ? ' <span class="badge hot">exhausted</span>' : ''));
        row('Needed at the rack', pTxt(rv.pNeed, 1) + ' (set by ' + esc(name) + ')');
      }
      net.events.filter(function (e) { return (e.kind === 'wideopen' || e.kind === 'unchoke') && e.t <= t; }).forEach(function (e) {
        var who = editor.comp(e.comp), nm = who ? editor.displayName(who) : e.comp;
        var j = 0; while (j < H.t.length - 1 && H.t[j] < e.t) j++;
        row(e.kind === 'wideopen' ? 'Regulator wide open' : 'Unchoked', esc(nm) + ' at ' + e.t.toFixed(1) + ' s, rack at ' + pTxt(H.p[k][j], 0));
      });
    }
    var sc = sel.kind === 'comp' && editor.comp(sel.id);
    if (sc && C.isSensor(sc.type)) {
      var sv = M.probeSeries(net, { id: sc.id, qty: qtyOf(sc) });
      if (!sv) { dl.innerHTML = '<dt>Not attached in the last test.</dt><dd></dd>'; return; }
      var seen = sv.slice(0, i + 1);
      row('Reading', sensorText(sc, at(sv, i)));
      row('Lowest so far', sensorText(sc, Math.min.apply(null, seen)));
      row('Highest so far', sensorText(sc, Math.max.apply(null, seen)));
      row('Location', esc(sensorWhere(sc)));
      dl.innerHTML = rows.join('');
      return;
    }
    if (sel.kind === 'pipe') {
      var li = net.pipeLink[sel.id]; if (li === undefined) { dl.innerHTML = '<dt>Not part of the last test.</dt><dd></dd>'; return; }
      pipeRows(net.links[li], li);
    } else {
      var c = editor.comp(sel.id), cn = net.compNodes[sel.id];
      if (!cn) { dl.innerHTML = '<dt>Not part of the last test.</dt><dd></dd>'; return; }
      if (cn.main !== undefined) {
        var n = net.nodes[cn.main], p = at(H.p[cn.main], i), T = at(H.T[cn.main], i), r = g.density(p, T), s = g.state(T, r);
        row('Pressure', pTxt(p));
        row('Temperature', tTxt(T) + ' (' + fmt(U.rToF(degR(T)), 1) + ' °F)');
        if (c.type === 'tank') {
          row('Gas mass', fmt(r * n.V / U.LBM) + ' lbm');
          row('Density', fmt(r / U.LBM * U.FT3) + ' lbm/ft³');
          row('Compressibility Z', fmt(s.Z, 4));
          row('Peak so far', pTxt(Math.max.apply(null, H.p[cn.main].slice(0, i + 1)), 1));
          row('Rating (MAWP)', pTxt(n.mawp, 0) + (p > n.mawp ? ' <span class="badge hot">exceeded</span>' : ''));
        }
        if (c.type === 'rack') rackRows(c, n, cn.main, p, T, r, s);
        if (c.type !== 'tank' && c.type !== 'junction') row(c.type === 'supply' || c.type === 'rack' ? 'Flow out' : 'Flow in', qTxt(seriesAt(sel.id, 'mdot', i)));
        else row('Net inflow', qTxt(seriesAt(sel.id, 'mdot', i)));
      } else {
        var li2 = net.compLink[sel.id], L2 = net.links[li2], Fd = at(H.F[li2], i);
        if (L2.type === 'line') {
          row('Inlet', pTxt(at(H.p[L2.a], i)) + ' · ' + tTxt(at(H.T[L2.a], i)));
          row('Outlet', pTxt(at(H.p[L2.b], i)) + ' · ' + tTxt(at(H.T[L2.b], i)));
          pipeRows(L2, li2);
          dl.innerHTML = rows.join('');
          return;
        }
        var pin = at(H.p[L2.a], i), pout = at(H.p[L2.b], i), Tin = at(H.T[L2.a], i), Tout = at(H.T[L2.b], i);
        row('Inlet', pTxt(pin) + ' · ' + tTxt(Tin));
        row('Outlet', pTxt(pout) + ' · ' + tTxt(Tout));
        row('Flow', qTxt(Fd));
        var hiP = Math.max(pin, pout), loP = Math.min(pin, pout), Tup = pin >= pout ? Tin : Tout;
        var kc = F.kappaEff(g, hiP, Tup), rc = F.criticalRatio(kc), ratio = loP / hiP;
        var choked = Math.abs(Fd) > 1e-7 && ratio <= rc;
        row('Pressure ratio', fmt(ratio, 3) + (choked ? ' <span class="badge hot">choked</span>' : Math.abs(Fd) > 1e-7 ? ' <span class="badge ok">subsonic</span>' : ''));
        row('Critical ratio', fmt(rc, 3));
        if (L2.type === 'valve') row('Opening', Math.round(100 * L2.liftAt(t)) + ' %');
        if (L2.type === 'regulator' || L2.type === 'relief' || L2.type === 'check') row('Opening', Math.round(100 * L2.liftOf(pin, pout, t)) + ' %');
        net.events.filter(function (e) { return e.comp === sel.id && (e.kind === 'wideopen' || e.kind === 'unchoke') && e.t <= t; }).forEach(function (e) {
          row(e.kind === 'wideopen' ? 'Went wide open' : 'Unchoked', 'at ' + e.t.toFixed(1) + ' s, inlet ' + pTxt(e.p, 0));
        });
        // a regulator's capacity follows from its Cv and the inlet pressure it has now: wide open, outlet at set less the droop
        if (L2.type === 'regulator' && pin > 0) {
          var rho0 = g.density(pin, Tin), pr0 = { zrt: pin / rho0, kappa: F.kappaEff(g, pin, Tin), mu: 0 };
          var qCap = U.kgsToScfm(L2.Cv * F.cvFlow(pin, L2.setP * (1 - L2.droopF), pr0, pr0, L2.xT), g.id);
          row('Capacity now', fmt(qCap, qCap >= 100 ? 0 : 1) + ' scfm wide open at the present inlet pressure');
        }
        if (L2.type === 'relief') {
          var pLim = 1.1 * L2.setP;
          row('Rated capacity', fmt(L2.qr, 0) + ' scfm air, inlet limit ' + pTxt(pLim, 1) + (pin > pLim ? ' <span class="badge hot">over capacity</span>' : ' <span class="badge ok">within</span>'));
        }
        net.events.filter(function (e) { return e.comp === sel.id && e.kind === 'overrated' && e.t <= t; }).forEach(function (e) {
          row('Past its rating', 'at ' + e.t.toFixed(1) + ' s');
        });
        if (L2.type === 'burst') {
          var ev = net.events.filter(function (e) { return e.comp === sel.id; })[0];
          row('Disc', ev && ev.t <= t ? 'ruptured at ' + ev.t.toFixed(2) + ' s' : 'intact');
        }
      }
    }
    codeRows(sel.id);
    dl.innerHTML = rows.join('');
  }

  /* ---------------- selection bar on the diagram ---------------- */
  function renderSelBar() {
    var sel = editor.selected, bar = $('selBar');
    var item = sel && (sel.kind === 'pipe' ? editor.pipe(sel.id) : editor.comp(sel.id));
    if (!item) { bar.hidden = true; return; }
    bar.hidden = false;
    $('selName').textContent = sel.kind === 'pipe' ? 'Pipe (' + pipeSpec(Object.assign(C.defaults('pipe'), item.params)) + ')' : editor.displayName(item);
    $('selRotate').hidden = sel.kind === 'pipe' || !!item.locked || C.isSensor(item.type);
    $('selDelete').hidden = !!item.locked;
    $('selDelete').disabled = $('selRotate').disabled = S.running;
  }
  $('selDelete').addEventListener('click', function () {
    if (S.running) { toast('Stop the test before editing.'); return; }
    var sel = editor.selected;
    editor.removeSelected();
    if (sel && !editor.selected) toast(sel.kind === 'pipe' ? 'Pipe deleted.' : 'Part deleted.');
  });
  $('selRotate').addEventListener('click', function () { editor.rotateSelected(); });
  $('selEdit').addEventListener('click', function () {
    showSide('inspect');
    revealPanel($('inspectPanel'));
  });

  // Scrolls a side panel into view. On a phone the chart card is pinned to the top of the
  // screen, so the panel's top has to land below it, not under it.
  function revealPanel(panel) {
    var cc = document.querySelector('.chart-card'), pinned = cc && getComputedStyle(cc).position === 'sticky';
    var top = pinned ? cc.getBoundingClientRect().height + 8 : 8, r = panel.getBoundingClientRect();
    if (r.top >= top && r.top <= window.innerHeight - 120) return; // already in sight
    window.scrollTo({ top: window.scrollY + r.top - top, behavior: 'smooth' });
  }

  // The outcome of a finished run, over the diagram: the stars and how many objectives
  // passed. Details opens the Mission panel with the full list.
  function showResult() {
    var m = S.mission, rs = S.results || [];
    if (!rs.length && !(m.sandbox && codeViolations().length)) return;
    var bar = $('resultBar'), ok = rs.filter(function (r) { return r.pass; }).length, st = S.lastStars || 0;
    var msg;
    if (m.sandbox) msg = codeViolations().length + ' code violation' + (codeViolations().length === 1 ? '' : 's') + '. See Code check.';
    else if (ok === rs.length) msg = st === 3 ? 'All objectives met.' : st === 2 ? 'All met. Par is ' + m.par + '.' : 'All met, over the ' + m.budget + ' budget.';
    else msg = (rs.length - ok) + ' of ' + rs.length + ' objective' + (rs.length === 1 ? '' : 's') + ' missed.';
    if (S.design.assisted && !m.sandbox) msg += ' ' + (S.design.assisted === 'shared' ? 'Shared' : 'Suggested') + ' design: not counted.';
    $('rbStars').textContent = m.sandbox ? '' : starsStr(st);
    $('rbStars').setAttribute('aria-label', st + ' stars');
    $('rbMsg').textContent = msg;
    bar.classList.toggle('fail', !m.sandbox && ok < rs.length);
    bar.hidden = false;
  }
  function hideResult() { var b = $('resultBar'); if (b) b.hidden = true; }
  $('rbClose').addEventListener('click', hideResult);
  $('rbMore').addEventListener('click', function () {
    showSide('mission');
    var target = $('objList') || $('missionPanel');
    revealPanel(target);
  });

  /* ---------------- controls ---------------- */
  $('runBtn').addEventListener('click', startRun);
  $('stopBtn').addEventListener('click', stopRun);
  $('clearAllBtn').addEventListener('click', clearAll);
  $('zoomIn').addEventListener('click', function () { editor.zoomBy(1.25); });
  $('zoomOut').addEventListener('click', function () { editor.zoomBy(0.8); });
  $('fitBtn').addEventListener('click', function () { editor.fit(); });
  G.GAS_IDS.forEach(function (id) {
    var g = G.gas(id); $('gasSel').appendChild(h('option', { value: id }, esc(g.name + ' (' + g.formula + ')')));
  });
  $('gasSel').addEventListener('change', function () { S.design.gas = this.value; designChanged(); });
  $('duration').addEventListener('change', function () {
    var v = Math.max(1, Math.min(3600, +this.value || 30)); this.value = v; S.design.duration = v; designChanged();
  });
  document.addEventListener('keydown', function (ev) {
    var tag = (ev.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    if (ev.key === 'Delete' || ev.key === 'Backspace') { if (!S.running) { editor.removeSelected(); ev.preventDefault(); } }
    else if (ev.key === 'r' || ev.key === 'R') { if (!S.running) editor.rotateSelected(); }
    else if (ev.key === 'Escape') { stopPlacing(); editor.pending = null; editor.select(null); }
  });

  /* ---------------- share links, design files, results ---------------- */
  function missionById(id) { return ALL.filter(function (m) { return m.id === id; })[0] || null; }
  function closeFileMenu() { $('fileMenu').open = false; }
  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type }));
    var a = h('a', { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  // Ask before a design from outside replaces the one on that mission's diagram.
  function openShared(m, design, from) {
    var ok = window.confirm('Open the design from this ' + from + ' in "' + m.title + '"?\n\n' +
      'It replaces the design saved for that mission. Its runs show a score but do not count toward your stars; ' +
      'Delete all clears it and puts the stars back in play.');
    if (!ok) return false;
    loadMission(m, SH.adopt(m, design));
    toast('Shared design opened. Run a test to see it work.');
    return true;
  }
  function openFromHash(o) {
    var m = o.mission && missionById(o.mission);
    if (!m) { if (o.mission) toast('No mission is called "' + o.mission + '". Opened the last one instead.'); return null; }
    if (o.design && openShared(m, o.design, 'link')) return m;
    if (S.mission !== m) loadMission(m); else history.replaceState(null, '', '#mission=' + encodeURIComponent(m.id));
    return m;
  }
  $('shareBtn').addEventListener('click', function () {
    closeFileMenu();
    var url = location.href.split('#')[0] + SH.hashFor(S.mission.id, S.design);
    var ask = function () { window.prompt('Copy this link. It opens this mission with your design:', url); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { toast('Link copied. It opens this mission with your design.'); }, ask);
    } else ask();
  });
  $('exportBtn').addEventListener('click', function () {
    closeFileMenu();
    download('manifold-' + S.mission.id + '.json', SH.exportJson(S.mission.id, S.design), 'application/json');
  });
  $('importBtn').addEventListener('click', function () { closeFileMenu(); $('importFile').value = ''; $('importFile').click(); });
  $('importFile').addEventListener('change', function () {
    var f = this.files && this.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      var o = SH.importJson(String(rd.result));
      if (!o) { toast('That file is not a Manifold design.'); return; }
      var m = missionById(o.mission) || S.mission;
      openShared(m, o.design, 'file');
    };
    rd.readAsText(f);
  });
  $('csvBtn').addEventListener('click', function () {
    closeFileMenu();
    if (!S.net) { toast('Run a test first: the file holds its readings.'); return; }
    var cols = [];
    sensors().forEach(function (c) {
      var q = qtyOf(c), v = M.probeSeries(S.net, { id: c.id, qty: q });
      if (v) cols.push({ label: editor.displayName(c) + ' at ' + sensorWhere(c), unit: { p: 'psia', T: '°R', mdot: 'scfm' }[q], values: v });
    });
    if (!cols.length) { toast('Add an instrument and run a test: the file holds every instrument\'s readings.'); return; }
    download('manifold-' + S.mission.id + '-results.csv', SH.resultsCsv(S.net.history.t, cols), 'text/csv');
    if (!S.finished) toast('The test was still running: the file stops at ' + S.net.history.t[S.net.history.t.length - 1].toFixed(1) + ' s.');
  });
  // Progress codes: the stars and the last mission, to carry to another device. Taking one in keeps
  // the better of the two scores for every mission, so a code never takes a star away.
  function lastOpenId() { try { return localStorage.getItem('manifold.last'); } catch (e) { return S.mission && S.mission.id; } }
  $('progressCopyBtn').addEventListener('click', function () {
    closeFileMenu();
    var code = SH.progressCode(progress, lastOpenId());
    var ask = function () { window.prompt('Your progress code. Copy it, then use File > Enter progress code on your other device:', code); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(function () { toast('Progress code copied: ' + code); }, ask);
    } else ask();
  });
  $('progressEnterBtn').addEventListener('click', function () {
    closeFileMenu();
    if (S.running) { toast('Stop the test first.'); return; }
    var text = window.prompt('Enter a progress code from another device. You keep your best stars on every mission:', '');
    if (text === null || !text.trim()) return;
    var got = SH.parseProgressCode(text);
    if (!got) { toast('That is not a whole progress code. Check it and try again: nothing was changed.'); return; }
    var r = SH.mergeProgress(progress, got.stars);
    progress = r.progress; save(STORE, progress);
    var m = got.last && missionById(got.last);
    if (m && m !== S.mission) loadMission(m); else renderNav();
    toast(r.gained ? 'Progress added: ' + r.gained + ' new ★.' : 'Nothing new in that code: you already had those stars.');
  });
  document.addEventListener('click', function (ev) { if (!$('fileMenu').contains(ev.target)) closeFileMenu(); });
  window.addEventListener('hashchange', function () { if (!S.running) openFromHash(SH.parseHash(location.hash)); });

  /* ---------------- start ---------------- */
  var lastId = null;
  try { lastId = localStorage.getItem('manifold.last'); } catch (e) { /* ignore */ }
  // #mission=<id> opens that mission; with &design= it offers the shared design first
  var startHash = SH.parseHash(location.hash);
  var first = (startHash.mission && missionById(startHash.mission)) || missionById(lastId) || ALL[0];
  loadMission(first);
  if (startHash.mission && !missionById(startHash.mission)) toast('No mission is called "' + startHash.mission + '". Opened the last one instead.');
  else if (startHash.design) openShared(first, startHash.design, 'link');
  // the SVG may not have had its size at first layout
  requestAnimationFrame(function () { editor.fit(); drawChart(); });
})();
