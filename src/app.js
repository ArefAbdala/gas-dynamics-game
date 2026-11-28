/* Manifold: UI wiring, test runner, chart and panels. */
(function () {
  'use strict';

  var G = window.GSGas, F = window.GSFlow, C = window.GSComponents, N = window.GSNetwork, M = window.GSMissions, E = window.GSEditor;
  var STORE = 'manifold.progress.v1', DESIGN_STORE = 'manifold.design.v1.';
  var K0 = 273.15;

  function $(id) { return document.getElementById(id); }
  function h(tag, attrs, html) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); }
    if (html !== undefined) e.innerHTML = html;
    return e;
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
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  /* ---------------- missions nav ---------------- */
  function starsStr(n) { return '★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n); }
  function renderNav() {
    var nav = $('missions'); nav.innerHTML = '';
    var total = 0;
    ALL.forEach(function (m, i) {
      var st = progress[m.id] || 0; if (!m.sandbox) total += st;
      var b = h('button', { 'aria-current': S.mission === m ? 'true' : 'false' });
      b.innerHTML = '<span class="m-num">' + (m.sandbox ? 'Free build' : 'Mission ' + (i + 1)) + '</span><span class="m-title"></span>' +
        (m.sandbox ? '<span class="m-num">any gas, any parts</span>' : '<span class="m-stars">' + starsStr(st) + '</span>');
      b.querySelector('.m-title').textContent = m.title;
      b.addEventListener('click', function () { loadMission(m); });
      nav.appendChild(b);
    });
    $('total').textContent = '★ ' + total + ' / ' + M.MISSIONS.length * 3;
  }

  /* ---------------- design persistence ---------------- */
  function signature(m) { return JSON.stringify([m.gas, m.components, m.pipes]); }
  function saveDesign() {
    if (!S.mission || !S.design) return;
    save(DESIGN_STORE + S.mission.id, { sig: signature(S.mission), design: S.design });
  }
  function restoreDesign(m) {
    var st = load(DESIGN_STORE + m.id, null);
    if (st && st.sig === signature(m) && st.design && st.design.components) return st.design;
    if (st && st.design && st.design.components) return M.mergeDesign(m, st.design); // mission changed: keep the player's parts
    var d = M.startingDesign(m);
    if (m.sandbox) d.gas = 'n2';
    return d;
  }

  function loadMission(m) {
    stopRun(); stopPlacing();
    S.mission = m;
    S.design = restoreDesign(m);
    S.net = null; S.results = null; S.finished = false; S.idx = -1; S.hints = 0;
    document.body.classList.toggle('sandbox', !!m.sandbox);
    $('gasSel').value = S.design.gas;
    $('duration').value = S.design.duration || m.duration;
    $('gasChip').textContent = G.gas(m.gas).name + ' (' + G.gas(m.gas).formula + ')';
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
  }

  function designChanged() {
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
    $('cost').innerHTML = 'Cost <b class="' + (c > m.budget ? 'over' : '') + '">' + c + '</b> · budget ' + m.budget + ' · par ' + m.par;
  }

  /* ---------------- instruments ---------------- */
  var COLORS = ['#4cc9f0', '#f2793a', '#80ed99', '#c792ea', '#ffd166', '#ff6b9a', '#9fb7ff', '#b5e48c'];
  var QLABEL = { p: 'Pressure', T: 'Temperature', mdot: 'Mass flow' };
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
    return q === 'p' ? fmt(v, v >= 100 ? 1 : 2) + ' bar' : q === 'T' ? fmt(v, 1) + ' °C' : fmt(v, Math.abs(v) >= 100 ? 0 : 1) + ' g/s';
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
    var dsn = S.design;
    if (!dsn.components.length) { toast('Add some parts first.'); return; }
    try {
      dsn.duration = duration();
      S.net = new N.Network(dsn);
    } catch (e) { toast('Cannot build the system: ' + e.message); S.net = null; return; }
    S.dur = duration();
    S.dtOut = S.dur / 400;
    S.running = true; S.finished = false; S.results = null; S.idx = -1;
    editor.readOnly = true;
    $('runBtn').disabled = true; $('stopBtn').disabled = false;
    $('scrubBar').hidden = true;
    S.lastFrame = performance.now();
    requestAnimationFrame(tick);
    renderInspector(); renderSelBar();
  }

  function stopRun() {
    if (!S.running) return;
    S.running = false;
    setTimeout(renderSelBar, 0);
    editor.readOnly = false;
    $('runBtn').disabled = false; $('stopBtn').disabled = true;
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
      $('runBtn').disabled = false; $('stopBtn').disabled = true;
      return;
    }
    S.idx = net.history.t.length - 1;
    $('clock').textContent = 't = ' + net.t.toFixed(1) + ' s';
    paintDiagram();
    editor.animate(dtw);
    drawChart();
    if (net.t >= S.dur - 1e-9) { finishRun(); return; }
    evaluateObjectives(false); renderObjectivesOnly();
    if (S.sideTab === 'inspect') renderReadouts();
    requestAnimationFrame(tick);
  }

  function finishRun() {
    S.running = false; S.finished = true;
    renderSelBar();
    editor.readOnly = false;
    $('runBtn').disabled = false; $('stopBtn').disabled = true;
    evaluateObjectives(true);
    var m = S.mission;
    if (!m.sandbox) {
      var cost = M.designCost(S.design, C), st = M.stars(m, S.results, cost);
      S.lastStars = st;
      if (st > (progress[m.id] || 0)) { progress[m.id] = st; save(STORE, progress); }
      renderNav();
    }
    showScrub();
    renderMissionPanel(); renderInspector(); drawChart();
    if (!m.sandbox) showSide('mission');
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

  function evaluateObjectives(final) {
    if (!S.net) { S.results = null; return; }
    S.results = (S.mission.objectives || []).map(function (o) { return M.evaluate(o, S.net, final); });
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
    paintDiagram(); drawChart(); renderReadouts();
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
  function tColor(T) { return lerpCol(['#3a86ff', '#2a6f97', '#7a6f4f', '#f2793a', '#d6304a'], (T - (K0 - 40)) / 160); }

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
          o.text = fmt(p / 1e5, 1) + ' bar · ' + fmt(T - K0, 0) + ' °C';
          o.fillFrac = p / mawp; o.fillColor = tColor(T);
          o.alarm = p > mawp;
        } else if (c.type === 'vent') {
          o.text = fmt(M.toDisplay('mdot', seriesAt(c.id, 'mdot', i)), 1) + ' g/s';
        } else if (c.type === 'supply') {
          o.text = fmt(M.toDisplay('mdot', seriesAt(c.id, 'mdot', i)), 1) + ' g/s out';
        } else {
          o.text = fmt(p / 1e5, 2) + ' bar';
        }
      } else {
        var li = net.compLink[c.id], L = net.links[li], F = at(H.F[li], i);
        var pa = at(H.p[L.a], i), pb = at(H.p[L.b], i);
        o.text = fmt(F * 1000, 1) + ' g/s';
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
    var unit = { p: 'bar(a)', T: '°C', mdot: 'g/s' }[S.tab];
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
      p.appendChild(h('p', null, esc(m.brief)));
      var gas = G.gas(S.design.gas), st = gas.state(293.15, gas.density(1e5, 293.15));
      p.appendChild(h('h3', null, esc(gas.name) + ' at 1 bar, 20 °C'));
      p.appendChild(h('dl', { class: 'readouts' },
        '<dt>Molar mass</dt><dd>' + fmt(gas.M * 1000, 3) + ' g/mol</dd>' +
        '<dt>Gas constant R</dt><dd>' + fmt(gas.R, 1) + ' J/kg·K</dd>' +
        '<dt>γ = c<sub>p</sub>/c<sub>v</sub></dt><dd>' + fmt(st.cp / st.cv, 3) + '</dd>' +
        '<dt>Speed of sound</dt><dd>' + fmt(st.c, 0) + ' m/s</dd>' +
        '<dt>Density</dt><dd>' + fmt(st.rho, 3) + ' kg/m³</dd>' +
        '<dt>Critical temperature</dt><dd>' + fmt(gas.Tc - K0, 1) + ' °C</dd>'));
      p.appendChild(h('h3', null, 'How to build'));
      p.appendChild(h('p', { class: 'small muted' }, 'Tap a part to add it (or drag it onto the diagram). Drag from one port to another to lay a pipe, or tap one port then another. Select anything to edit it in the Inspector. Run a test to simulate the transient.'));
      var row = h('div', { class: 'row' });
      var clr = h('button', { class: 'danger' }, 'Clear diagram');
      clr.addEventListener('click', function () {
        if (S.running) return;
        S.design.components = []; S.design.pipes = [];
        editor.setDesign(S.design, m); designChanged();
      });
      row.appendChild(clr);
      p.appendChild(row);
      return;
    }
    p.appendChild(h('h2', null, esc(m.title)));
    p.appendChild(h('p', null, esc(m.brief)));
    var cost = M.designCost(S.design, C);
    p.appendChild(h('div', { class: 'budget' }, '<span>Gas <b>' + esc(G.gas(m.gas).name) + '</b></span><span>Test <b>' + m.duration + ' s</b></span>' +
      '<span>Cost <b class="' + (cost > m.budget ? 'over' : '') + '">' + cost + '</b> / budget ' + m.budget + ' / par ' + m.par + '</span>'));
    p.appendChild(h('h3', null, 'Objectives'));
    p.appendChild(h('ul', { class: 'objectives', id: 'objList' }));
    renderObjectivesOnly();
    if (S.finished && S.results) {
      var st = S.lastStars !== undefined ? S.lastStars : 0, allPass = S.results.every(function (r) { return r.pass; });
      var msg;
      if (!allPass) msg = 'Not yet. Check the failed objectives against the chart, adjust, and test again.';
      else if (st === 1) msg = 'All objectives met, but over budget. Can you do it with less?';
      else if (st === 2) msg = 'Within budget. Par is lower still.';
      else msg = 'Objectives met at or under par. Nicely engineered.';
      p.appendChild(h('div', { class: 'result ' + (allPass ? 'win' : 'lose') }, '<div class="stars">' + starsStr(st) + '</div><div>' + msg + '</div>'));
    }
    var d = h('details', { class: 'concept' });
    d.appendChild(h('summary', null, 'The physics'));
    d.appendChild(h('p', { class: 'small' }, esc(m.concept)));
    if (m.ref) d.appendChild(h('p', { class: 'small' }, '<a href="' + esc(m.ref.url) + '" target="_blank" rel="noopener">' + esc(m.ref.label) + '</a>'));
    p.appendChild(d);
    p.appendChild(h('h3', null, 'Hints'));
    var hb = h('div', { class: 'hints' });
    for (var i = 0; i < S.hints && i < m.hints.length; i++) hb.appendChild(h('p', null, esc(m.hints[i])));
    p.appendChild(hb);
    if (S.hints < m.hints.length) {
      var b = h('button', null, 'Show a hint (' + (S.hints + 1) + ' of ' + m.hints.length + ')');
      b.addEventListener('click', function () { S.hints++; renderMissionPanel(); });
      p.appendChild(b);
    }
    var row2 = h('div', { class: 'row' });
    var rs = h('button', { class: 'danger' }, 'Reset to the starting diagram');
    rs.addEventListener('click', function () {
      if (S.running) return;
      S.design = M.startingDesign(m); editor.setDesign(S.design, m); defaultTab(); designChanged();
    });
    row2.appendChild(rs);
    p.appendChild(row2);
  }

  function renderObjectivesOnly() {
    var ul = $('objList'); if (!ul) return;
    ul.innerHTML = '';
    (S.mission.objectives || []).forEach(function (o, i) {
      var r = S.results && S.results[i];
      var status = r ? r.status : 'pending';
      var icon = status === 'pass' ? '✓' : status === 'fail' ? '✗' : '•';
      var li = h('li', { class: status }, '<span class="st">' + icon + '</span><span>' + esc(o.label) +
        (r && r.detail ? '<span class="detail">' + esc(r.detail) + '</span>' : '') + '</span>');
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
    if (!isPipe) p.appendChild(h('p', { class: 'small muted' }, esc(C.CATALOG[type].desc)));
    else p.appendChild(h('p', { class: 'small muted' }, 'Wall friction, fittings losses and compressibility are all included. Its gas volume counts toward the line capacitance. Give it a material to rate it: its ASME B31.8 design pressure, (2 S t / D) × F with E = T = 1, is then checked against the higher end pressure.'));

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
    var params = C.paramList(type);
    var editable = function (key) { return !item.locked || (item.editable && item.editable.indexOf(key) >= 0); };
    if (params.length) p.appendChild(h('h3', null, 'Settings'));
    params.forEach(function (pd) {
      if (pd.rated && !C.isRated(Object.assign(C.defaults(type), item.params))) return;
      var f = h('div', { class: 'field' });
      var id = 'f_' + pd.key;
      f.appendChild(h('label', { for: id }, esc(pd.label)));
      var ctl = h('div', { class: 'ctl' });
      var val = item.params[pd.key] !== undefined ? item.params[pd.key] : pd.def;
      var inp;
      if (pd.type === 'select') {
        inp = h('select', { id: id });
        pd.options.forEach(function (o) { var op = h('option', { value: o[0] }, esc(o[1])); if (o[0] === val) op.selected = true; inp.appendChild(op); });
      } else {
        inp = h('input', { id: id, type: 'number', min: pd.min, max: pd.max, step: pd.step, inputmode: 'decimal' });
        inp.value = val;
      }
      inp.disabled = !editable(pd.key) || S.running;
      inp.addEventListener('change', function () {
        var v = pd.type === 'select' ? inp.value : parseFloat(inp.value);
        if (pd.type !== 'select') {
          if (!isFinite(v)) { inp.value = val; return; }
          v = Math.max(pd.min, Math.min(pd.max, v));
          inp.value = v;
        }
        item.params[pd.key] = v; val = v;
        if (isPipe || pd.key === 'd' || pd.key === 'V') editor.render();
        designChanged();
        if (pd.key === 'grade') renderInspector();
      });
      ctl.appendChild(inp);
      if (pd.unit !== undefined) ctl.appendChild(h('span', { class: 'unit' }, esc(pd.unit)));
      f.appendChild(ctl);
      p.appendChild(f);
    });
    if (!isPipe && item.params.failOpenAt !== undefined) {
      p.appendChild(h('p', { class: 'small', style: 'color:var(--warn)' }, 'Scripted fault: this regulator fails wide open at ' + item.params.failOpenAt + ' s.'));
    }

    p.appendChild(h('h3', null, 'Values'));
    p.appendChild(h('dl', { class: 'readouts', id: 'readouts' }));
    renderReadouts();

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
    if (!isPipe && C.isSensor(type)) p.appendChild(h('p', { class: 'small muted' }, 'Instruments are free: they never count toward cost or par.'));
    else if (!item.locked || (item.editable && item.editable.length)) {
      var unchanged = item.existing && item.orig && Object.keys(item.orig).every(function (k) { return item.orig[k] === item.params[k]; });
      p.appendChild(h('p', { class: 'small muted' }, unchanged ? 'Already in the ground: free unless you change it (replacing it costs ' + cost + ').' : 'Cost: ' + cost));
    }
    if (isPipe || type === 'line') {
      var pd0 = C.designPressure(Object.assign(C.defaults(type), item.params));
      if (pd0 !== null) p.appendChild(h('p', { class: 'small' }, 'B31.8 design pressure: <b>' + fmt(pd0) + ' bar(g)</b>'));
    }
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
    function pipeRows(L, li) {
      var Fv = at(H.F[li], i), pa = at(H.p[L.a], i), pb = at(H.p[L.b], i);
      var up = Fv >= 0 ? L.a : L.b, pu = at(H.p[up], i), Tu = at(H.T[up], i), rho = g.density(pu, Tu);
      var st = g.state(Tu, rho), V = Math.abs(Fv) / (rho * L.area), mu = g.viscosity(Tu);
      var Re = Math.abs(Fv) / L.area * L.pipe.D / mu, f = F.frictionFactor(Re, L.pipe.eps / L.pipe.D);
      row('Mass flow', fmt(Fv * 1000) + ' g/s');
      row('Pressure drop', fmt(Math.abs(pa - pb) / 1e5) + ' bar');
      row('Inlet velocity', fmt(V) + ' m/s');
      row('Inlet Mach number', fmt(V / st.c, 3));
      row('Reynolds number', Re > 0 ? Math.round(Re).toLocaleString() + (Re < 2000 ? ' (laminar)' : Re < 4000 ? ' (transition)' : ' (turbulent)') : '\u2013');
      row('Friction factor f', Re > 0 ? fmt(f, 4) : '\u2013');
      row('fL/D', Re > 0 ? fmt(f * L.pipe.L / L.pipe.D) : '\u2013');
      if (L.pDesign !== undefined) {
        var pg = (Math.max(pa, pb) - net.pamb);
        row('Pressure (higher end)', fmt(pg / 1e5) + ' bar(g)');
        row('Design pressure', fmt(L.pDesign / 1e5) + ' bar(g)' + (pg > L.pDesign ? ' <span class="badge hot">exceeded</span>' : ''));
      }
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
        row('Pressure', fmt(p / 1e5) + ' bar(a)');
        row('Temperature', fmt(T - K0, 1) + ' °C');
        if (c.type === 'tank') {
          row('Gas mass', fmt(r * n.V) + ' kg');
          row('Density', fmt(r) + ' kg/m³');
          row('Compressibility Z', fmt(s.Z, 4));
          row('Peak so far', fmt(Math.max.apply(null, H.p[cn.main].slice(0, i + 1)) / 1e5) + ' bar');
          row('Rating', fmt(n.mawp / 1e5, 0) + ' bar' + (p > n.mawp ? ' <span class="badge hot">exceeded</span>' : ''));
        }
        if (c.type !== 'tank' && c.type !== 'junction') row(c.type === 'supply' ? 'Flow out' : 'Flow in', fmt(M.toDisplay('mdot', seriesAt(sel.id, 'mdot', i))) + ' g/s');
        else row('Net inflow', fmt(M.toDisplay('mdot', seriesAt(sel.id, 'mdot', i))) + ' g/s');
      } else {
        var li2 = net.compLink[sel.id], L2 = net.links[li2], Fd = at(H.F[li2], i);
        if (L2.type === 'line') {
          row('Inlet', fmt(at(H.p[L2.a], i) / 1e5) + ' bar · ' + fmt(at(H.T[L2.a], i) - K0, 1) + ' \u00b0C');
          row('Outlet', fmt(at(H.p[L2.b], i) / 1e5) + ' bar · ' + fmt(at(H.T[L2.b], i) - K0, 1) + ' \u00b0C');
          pipeRows(L2, li2);
          dl.innerHTML = rows.join('');
          return;
        }
        var pin = at(H.p[L2.a], i), pout = at(H.p[L2.b], i), Tin = at(H.T[L2.a], i), Tout = at(H.T[L2.b], i);
        row('Inlet', fmt(pin / 1e5) + ' bar · ' + fmt(Tin - K0, 1) + ' °C');
        row('Outlet', fmt(pout / 1e5) + ' bar · ' + fmt(Tout - K0, 1) + ' °C');
        row('Mass flow', fmt(Fd * 1000) + ' g/s');
        var hiP = Math.max(pin, pout), loP = Math.min(pin, pout), Tup = pin >= pout ? Tin : Tout;
        var kc = F.kappaEff(g, hiP, Tup), rc = F.criticalRatio(kc), ratio = loP / hiP;
        var choked = Math.abs(Fd) > 1e-7 && ratio <= rc;
        row('Pressure ratio', fmt(ratio, 3) + (choked ? ' <span class="badge hot">choked</span>' : Math.abs(Fd) > 1e-7 ? ' <span class="badge ok">subsonic</span>' : ''));
        row('Critical ratio', fmt(rc, 3));
        if (L2.type === 'valve') row('Opening', Math.round(100 * L2.liftAt(t)) + ' %');
        if (L2.type === 'regulator' || L2.type === 'relief') row('Opening', Math.round(100 * L2.liftOf(pin, pout, t)) + ' %');
        if (L2.type === 'burst') {
          var ev = net.events.filter(function (e) { return e.comp === sel.id; })[0];
          row('Disc', ev && ev.t <= t ? 'ruptured at ' + ev.t.toFixed(2) + ' s' : 'intact');
        }
      }
    }
    dl.innerHTML = rows.join('');
  }

  /* ---------------- selection bar on the diagram ---------------- */
  function renderSelBar() {
    var sel = editor.selected, bar = $('selBar');
    var item = sel && (sel.kind === 'pipe' ? editor.pipe(sel.id) : editor.comp(sel.id));
    if (!item) { bar.hidden = true; return; }
    bar.hidden = false;
    $('selName').textContent = sel.kind === 'pipe' ? 'Pipe (' + (item.params.D || 8) + ' mm, ' + (item.params.L || 1) + ' m)' : editor.displayName(item);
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
    var panel = $('inspectPanel');
    if (panel.getBoundingClientRect().top > window.innerHeight - 80) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  /* ---------------- controls ---------------- */
  $('runBtn').addEventListener('click', startRun);
  $('stopBtn').addEventListener('click', stopRun);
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

  /* ---------------- start ---------------- */
  var lastId = null;
  try { lastId = localStorage.getItem('manifold.last'); } catch (e) { /* ignore */ }
  var first = ALL.filter(function (m) { return m.id === lastId; })[0] || ALL[0];
  loadMission(first);
  // the SVG may not have had its size at first layout
  requestAnimationFrame(function () { editor.fit(); drawChart(); });
})();
