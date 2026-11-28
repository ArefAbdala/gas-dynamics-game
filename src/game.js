/* Mach Lab — game UI, rendering and main loop. */
(function () {
  'use strict';

  var An = window.GDAnalytic, Lv = window.GDLevels;
  var ALL = Lv.LEVELS.concat(Lv.SANDBOXES);
  var STEADY_TOL = 2e-5;
  var STORE_KEY = 'machlab.progress.v1';

  function $(id) { return document.getElementById(id); }

  /* ---------------- persistence (best effort) ---------------- */
  var progress = {};
  try { progress = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { progress = {}; }
  function saveProgress() { try { localStorage.setItem(STORE_KEY, JSON.stringify(progress)); } catch (e) { /* ignore */ } }

  /* ---------------- colour maps ---------------- */
  function hex(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function buildLut(stops) { // stops: [[pos 0..1, '#hex'], ...]
    var lut = [], css = [];
    for (var i = 0; i < 256; i++) {
      var t = i / 255, k = 0;
      while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
      var a = stops[k], b = stops[k + 1], f = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])));
      var ca = hex(a[1]), cb = hex(b[1]);
      var c = [0, 1, 2].map(function (j) { return Math.round(ca[j] + (cb[j] - ca[j]) * f); });
      lut.push('rgb(' + c.join(',') + ')');
    }
    css = stops.map(function (s) { return s[1] + ' ' + (s[0] * 100).toFixed(1) + '%'; }).join(',');
    return { lut: lut, css: 'linear-gradient(90deg,' + css + ')' };
  }
  // Mach map is diverging about M = 1 (range 0..3): blue subsonic, white sonic, red supersonic.
  var MACH_MAP = buildLut([[0, '#14306e'], [0.15, '#2f6fd0'], [0.30, '#9fd0f5'], [1 / 3, '#f5f5f5'],
    [0.45, '#fdd38a'], [0.67, '#f2793a'], [1, '#a5102a']]);
  var SEQ_MAP = buildLut([[0, '#2c1a5a'], [0.25, '#3b4d9a'], [0.5, '#21908d'], [0.75, '#5ec962'], [1, '#fde725']]);

  var FIELD_LABEL = { M: 'Mach', p: 'p / p₀', rho: 'ρ / ρ₀', T: 'T / T₀' };

  /* ---------------- state ---------------- */
  var S = {
    level: null, params: null, setup: null, solver: null,
    phase: 'run', // nozzle: 'run'; tube: 'ready' | 'firing' | 'done'
    steady: false, colorBy: 'M', theory: false, particles: [], metrics: null, prim: null
  };

  /* ---------------- canvas helpers ---------------- */
  function fitCanvas(cv) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: w, h: h };
  }

  /* ---------------- level navigation ---------------- */
  function isUnlocked(idx) {
    var lv = ALL[idx];
    if (lv.sandbox || idx === 0) return true;
    return (progress[ALL[idx - 1].id] || 0) >= 1;
  }
  function starsStr(n) { return '★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n); }

  function renderLevelTabs() {
    var nav = $('levels'); nav.innerHTML = '';
    var total = 0;
    ALL.forEach(function (lv, i) {
      var b = document.createElement('button');
      var st = progress[lv.id] || 0; total += lv.sandbox ? 0 : st;
      var unlocked = isUnlocked(i);
      b.disabled = !unlocked;
      b.setAttribute('aria-current', S.level === lv ? 'true' : 'false');
      var num = lv.sandbox ? 'Sandbox' : 'Level ' + (i + 1);
      b.innerHTML = '<span class="lv-num">' + num + (unlocked ? '' : ' · locked') + '</span>' +
        '<span class="lv-title"></span>' +
        (lv.sandbox ? '' : '<span class="lv-stars">' + starsStr(st) + '</span>');
      b.querySelector('.lv-title').textContent = lv.title;
      b.addEventListener('click', function () { loadLevel(lv); });
      nav.appendChild(b);
      if (S.level === lv) setTimeout(function () { b.scrollIntoView({ block: 'nearest', inline: 'center' }); }, 0);
    });
    $('total').textContent = '★ ' + total + ' / ' + Lv.LEVELS.length * 3;
  }

  function loadLevel(lv) {
    S.level = lv;
    S.params = Lv.defaultParams(lv);
    S.colorBy = lv.kind === 'nozzle' ? 'M' : 'p';
    $('colorBy').value = S.colorBy;
    S.theory = !!lv.sandbox;
    $('theory').checked = S.theory;
    $('levelTitle').textContent = lv.title;
    $('levelBrief').textContent = lv.brief;
    $('hintText').textContent = lv.hint;
    $('objectiveCard').hidden = !!lv.sandbox;
    buildControls();
    resetSim();
    renderLevelTabs();
  }

  function resetSim() {
    S.setup = Lv.setupFor(S.level, S.params);
    S.solver = Lv.createSolver(S.level, S.setup);
    S.phase = S.level.kind === 'nozzle' ? 'run' : 'ready';
    S.steady = false;
    seedParticles();
    updateButtons();
  }

  function onParamsChanged() {
    S.setup = Lv.setupFor(S.level, S.params);
    if (S.level.kind === 'nozzle') {
      Lv.updateSolver(S.level, S.solver, S.setup);
      S.steady = false;
    } else {
      resetSim();
    }
  }

  /* ---------------- controls ---------------- */
  function decimals(step) { var s = String(step); return s.indexOf('.') < 0 ? 0 : s.length - s.indexOf('.') - 1; }

  function buildControls() {
    var box = $('controls'); box.innerHTML = '';
    S.level.controls.forEach(function (c) {
      var d = decimals(c.step);
      var wrap = document.createElement('div'); wrap.className = 'ctrl';
      var id = 'ctl-' + c.key;
      wrap.innerHTML =
        '<div class="ctrl-head"><label for="' + id + '"></label><output for="' + id + '"></output></div>' +
        '<div class="ctrl-row">' +
        '<button type="button" class="nudge" aria-label="Decrease">−</button>' +
        '<input type="range" id="' + id + '">' +
        '<button type="button" class="nudge" aria-label="Increase">+</button></div>';
      wrap.querySelector('label').textContent = c.label;
      var input = wrap.querySelector('input'), out = wrap.querySelector('output');
      input.min = c.min; input.max = c.max; input.step = c.step; input.value = S.params[c.key];
      out.textContent = Number(S.params[c.key]).toFixed(d);
      function set(v) {
        v = Math.min(c.max, Math.max(c.min, Math.round(v / c.step) * c.step));
        v = Number(v.toFixed(d));
        if (v === S.params[c.key]) return;
        S.params[c.key] = v; input.value = v; out.textContent = v.toFixed(d);
        onParamsChanged();
      }
      input.addEventListener('input', function () { set(Number(input.value)); });
      var btns = wrap.querySelectorAll('button');
      holdRepeat(btns[0], function () { set(S.params[c.key] - c.step); });
      holdRepeat(btns[1], function () { set(S.params[c.key] + c.step); });
      box.appendChild(wrap);
    });
  }

  // Press-and-hold auto-repeat that works for touch and mouse.
  function holdRepeat(btn, fn) {
    var timer = null, delay;
    function stop() { if (timer) { clearTimeout(timer); timer = null; } }
    function tick() { fn(); delay = Math.max(40, delay * 0.8); timer = setTimeout(tick, delay); }
    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault(); stop(); fn(); delay = 350; timer = setTimeout(tick, delay);
      if (btn.setPointerCapture) { try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } }
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { btn.addEventListener(ev, stop); });
    btn.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } });
  }

  function updateButtons() {
    var a = $('actionBtn'), r = $('restartBtn');
    if (S.level.kind === 'nozzle') {
      a.hidden = true;
      r.textContent = '↺ Restart flow from rest';
    } else {
      a.hidden = false;
      a.textContent = S.phase === 'ready' ? '💥 Burst diaphragm' : (S.phase === 'firing' ? 'Running…' : '💥 Burst again');
      a.disabled = S.phase === 'firing';
      r.textContent = '↺ Reset tube';
    }
  }

  /* ---------------- particles ---------------- */
  function seedParticles() {
    var n = window.innerWidth < 600 ? 140 : 220;
    S.particles = [];
    for (var i = 0; i < n; i++) S.particles.push({ x: Math.random() * (S.level.kind === 'nozzle' ? 1.15 : 1), s: Math.random() * 2 - 1 });
  }

  function velocityAt(prim, x) {
    var n = prim.u.length, i = Math.floor(x * n);
    if (i < 0) i = 0; if (i > n - 1) i = n - 1;
    return prim.u[i];
  }

  function advectParticles(prim, dt) {
    var nozzle = S.level.kind === 'nozzle';
    S.particles.forEach(function (q) {
      q.x += velocityAt(prim, Math.min(q.x, 0.999)) * dt;
      if (nozzle) {
        if (q.x > 1.15 || q.x < 0) { q.x = 0; q.s = Math.random() * 2 - 1; }
      } else {
        if (q.x < 0) q.x = 0; if (q.x > 1) q.x = 1;
      }
    });
  }

  /* ---------------- flow canvas ---------------- */
  function fieldValues(prim) {
    var key = S.colorBy, arr = prim[key === 'M' ? 'M' : key];
    if (key === 'M') return { arr: arr, min: 0, max: 3, map: MACH_MAP };
    var lo = Infinity, hi = -Infinity;
    for (var i = 0; i < arr.length; i++) { if (arr[i] < lo) lo = arr[i]; if (arr[i] > hi) hi = arr[i]; }
    if (S.level.kind === 'nozzle') { lo = Math.min(lo, 0); hi = Math.max(hi, 1); }
    if (hi - lo < 1e-6) hi = lo + 1;
    return { arr: arr, min: lo, max: hi, map: SEQ_MAP };
  }

  function colorOf(f, v) {
    var t = (v - f.min) / (f.max - f.min);
    var k = Math.round(Math.min(1, Math.max(0, t)) * 255);
    return f.map.lut[k];
  }

  function drawFlow(prim, m) {
    var c = fitCanvas($('flow')), ctx = c.ctx, W = c.w, H = c.h;
    var nozzle = S.level.kind === 'nozzle', sv = S.solver, n = sv.n;
    var narrow = W < 500;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0e141f'; ctx.fillRect(0, 0, W, H);

    var X0 = nozzle ? (narrow ? 30 : 46) : 10, X1 = nozzle ? W - (narrow ? 44 : 70) : W - 10;
    var cy = H / 2;
    var rScale = nozzle ? (H / 2 - 16) / Math.sqrt(1.6) : (H / 2 - 30);
    function px(x) { return X0 + x * (X1 - X0); }
    function rad(A) { return nozzle ? Math.sqrt(A) * rScale : rScale; }

    var f = fieldValues(prim);
    $('cbMin').textContent = f.min.toFixed(2);
    $('cbMax').textContent = f.max.toFixed(2);
    $('cbLabel').textContent = nozzle ? FIELD_LABEL[S.colorBy] : FIELD_LABEL[S.colorBy].replace('₀', '₁');
    $('cbGrad').style.background = f.map.css;

    // reservoir
    if (nozzle) {
      var r0 = rad(sv.Af[0]) * 1.25;
      ctx.fillStyle = colorOf(f, S.colorBy === 'M' ? 0 : 1); // stagnant reservoir gas
      ctx.fillRect(4, cy - r0, X0 - 4, 2 * r0);
      ctx.fillStyle = '#0b0f17'; ctx.font = '600 12px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('p₀', (X0 + 4) / 2, cy + 4);
    }

    // interior coloured by field, trapezoid per cell
    for (var i = 0; i < n; i++) {
      var xa = px(i / n), xb = px((i + 1) / n) + 0.6;
      var ra = rad(sv.Af[i]), rb = rad(sv.Af[i + 1]);
      ctx.fillStyle = colorOf(f, f.arr[i]);
      ctx.beginPath();
      ctx.moveTo(xa, cy - ra); ctx.lineTo(xb, cy - rb); ctx.lineTo(xb, cy + rb); ctx.lineTo(xa, cy + ra);
      ctx.closePath(); ctx.fill();
    }

    // exhaust plume
    if (nozzle) {
      var e = n - 1, re = rad(sv.Af[n]);
      var ratio = Math.max(0.05, prim.p[e] / S.setup.pb);
      var grow = Math.min(1.6, Math.max(0.55, Math.pow(ratio, 0.3)));
      var xEnd = W - 2;
      var grad = ctx.createLinearGradient(X1, 0, xEnd, 0);
      grad.addColorStop(0, colorOf(f, f.arr[e])); grad.addColorStop(1, 'rgba(14,20,31,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(X1, cy - re);
      ctx.quadraticCurveTo((X1 + xEnd) / 2, cy - re * grow, xEnd, cy - re * (0.5 + 0.5 * grow));
      ctx.lineTo(xEnd, cy + re * (0.5 + 0.5 * grow));
      ctx.quadraticCurveTo((X1 + xEnd) / 2, cy + re * grow, X1, cy + re);
      ctx.closePath(); ctx.fill();
      if (m && m.exitMach > 1.02 && Math.abs(ratio - 1) > 0.05) { // shock diamonds
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
        var cells = 3, L = (xEnd - X1) / cells;
        for (var k = 0; k < cells; k++) {
          var a = X1 + k * L, rr = re * (1 - 0.18 * k);
          ctx.beginPath();
          ctx.moveTo(a, cy - rr); ctx.lineTo(a + L / 2, cy); ctx.lineTo(a + L, cy - rr);
          ctx.moveTo(a, cy + rr); ctx.lineTo(a + L / 2, cy); ctx.lineTo(a + L, cy + rr);
          ctx.stroke();
        }
      }
      ctx.fillStyle = '#8b9ab0'; ctx.font = '12px system-ui'; ctx.textAlign = 'right';
      ctx.fillText('p_b ' + S.setup.pb.toFixed(3), W - 4, 14);
    }

    // particles (pathlines of the simulated velocity field)
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    S.particles.forEach(function (q) {
      var x = q.x, xpx, r;
      if (x <= 1) { r = rad(sv.Af[Math.min(n, Math.round(x * n))]); xpx = px(x); }
      else { r = rad(sv.Af[n]); xpx = X1 + (x - 1) / 0.15 * (W - X1); }
      ctx.fillRect(xpx - 1, cy + q.s * r * 0.92 - 1, 2, 2);
    });

    // walls
    ctx.strokeStyle = '#c9d3e0'; ctx.lineWidth = 2.5;
    [-1, 1].forEach(function (sgn) {
      ctx.beginPath();
      for (var k = 0; k <= n; k += 2) {
        var x = px(k / n), y = cy + sgn * rad(sv.Af[k]);
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });

    // target marks
    S.level.marks.forEach(function (mk) {
      if (mk.type !== 'x') return;
      var x = px(mk.x);
      ctx.setLineDash([5, 4]); ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, 6); ctx.lineTo(x, H - 6); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#ffd166'; ctx.font = '12px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('▼ ' + mk.label, x, 14);
    });

    // diaphragm (before burst) and detected shock
    if (!nozzle && S.phase === 'ready') {
      var xd = px(S.setup.xd);
      ctx.strokeStyle = '#f72585'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(xd, cy - rScale); ctx.lineTo(xd, cy + rScale); ctx.stroke();
      ctx.fillStyle = '#f72585'; ctx.font = '12px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('diaphragm', xd, H - 8);
    }
    var sx = m ? m.shockX : null;
    if (sx !== null && sx !== undefined && (nozzle || S.phase !== 'ready')) {
      var xs = px(sx), rs = rad(sv.Af[Math.round(sx * n)]);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(xs, cy - rs); ctx.lineTo(xs, cy + rs); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = '600 12px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('shock', xs, cy + rs + 13 > H - 2 ? H - 4 : cy + rs + 13);
    }
    if (!nozzle) {
      ctx.fillStyle = '#e6edf6'; ctx.font = '12px system-ui'; ctx.textAlign = 'left';
      ctx.fillText('t = ' + sv.t.toFixed(3) + ' / ' + S.setup.tEnd.toFixed(2), 12, 16);
    }
  }

  /* ---------------- chart ---------------- */
  function niceMax(v) {
    if (v <= 0) return 1;
    var p = Math.pow(10, Math.floor(Math.log10(v))), r = v / p;
    return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * p;
  }

  function drawChart(prim, theory) {
    var c = fitCanvas($('chart')), ctx = c.ctx, W = c.w, H = c.h;
    var nozzle = S.level.kind === 'nozzle', narrow = W < 500;
    var padL = 40, padR = 40, padT = 12, padB = 28;
    var pw = W - padL - padR, ph = H - padT - padB;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#131a26'; ctx.fillRect(0, 0, W, H);

    var series, L, R;
    if (nozzle) {
      var mMax = 0; for (var i = 0; i < prim.M.length; i++) mMax = Math.max(mMax, prim.M[i]);
      if (theory) theory.M.forEach(function (v) { mMax = Math.max(mMax, v); });
      L = { max: niceMax(Math.max(1.2, mMax * 1.1)), label: 'Mach' };
      R = { max: 1, label: 'p / p₀' };
      series = [
        { y: prim.M, x: prim.x, axis: L, color: '#4cc9f0' },
        { y: prim.p, x: prim.x, axis: R, color: '#f72585' }
      ];
      if (theory) {
        series.push({ y: theory.M, x: theory.x, axis: L, color: '#4cc9f0', dash: true });
        series.push({ y: theory.p, x: theory.x, axis: R, color: '#f72585', dash: true });
      }
    } else {
      var hi = 1;
      for (var j = 0; j < prim.p.length; j++) hi = Math.max(hi, prim.p[j], prim.rho[j]);
      var uMax = 0.5; for (j = 0; j < prim.u.length; j++) uMax = Math.max(uMax, prim.u[j]);
      L = { max: niceMax(hi * 1.05), label: 'p/p₁, ρ/ρ₁' };
      R = { max: niceMax(uMax * 1.1), label: 'u' };
      series = [
        { y: prim.p, x: prim.x, axis: L, color: '#f72585' },
        { y: prim.rho, x: prim.x, axis: L, color: '#ffd166' },
        { y: prim.u, x: prim.x, axis: R, color: '#80ed99' }
      ];
      if (theory) {
        series.push({ y: theory.p, x: theory.x, axis: L, color: '#f72585', dash: true });
        series.push({ y: theory.rho, x: theory.x, axis: L, color: '#ffd166', dash: true });
        series.push({ y: theory.u, x: theory.x, axis: R, color: '#80ed99', dash: true });
      }
    }

    function X(x) { return padL + x * pw; }
    function Y(v, ax) { return padT + ph * (1 - v / ax.max); }

    // grid & ticks
    ctx.font = '11px system-ui'; ctx.lineWidth = 1;
    var ticks = narrow ? 4 : 5;
    for (var t = 0; t <= ticks; t++) {
      var f = t / ticks, y = padT + ph * (1 - f);
      ctx.strokeStyle = '#223047'; ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + pw, y); ctx.stroke();
      ctx.fillStyle = '#8b9ab0';
      ctx.textAlign = 'right'; ctx.fillText(fmtTick(L.max * f), padL - 5, y + 4);
      ctx.textAlign = 'left'; ctx.fillText(fmtTick(R.max * f), padL + pw + 5, y + 4);
    }
    var xt = narrow ? 4 : 10;
    ctx.textAlign = 'center';
    for (t = 0; t <= xt; t++) ctx.fillText((t / xt).toFixed(xt === 4 ? 2 : 1), X(t / xt), H - 12);
    ctx.fillText('x', padL + pw / 2, H - 1);

    // Mach = 1 reference line
    if (nozzle && L.max > 1) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.setLineDash([2, 4]);
      ctx.beginPath(); ctx.moveTo(padL, Y(1, L)); ctx.lineTo(padL + pw, Y(1, L)); ctx.stroke(); ctx.setLineDash([]);
    }

    // target marks
    S.level.marks.forEach(function (mk) {
      ctx.strokeStyle = '#ffd166'; ctx.setLineDash([6, 4]); ctx.lineWidth = 1.5; ctx.beginPath();
      if (mk.type === 'x') { ctx.moveTo(X(mk.x), padT); ctx.lineTo(X(mk.x), padT + ph); }
      else if (mk.type === 'mach') { ctx.moveTo(padL, Y(mk.y, L)); ctx.lineTo(padL + pw, Y(mk.y, L)); }
      else if (mk.type === 'p') { ctx.moveTo(padL, Y(mk.y, R)); ctx.lineTo(padL + pw, Y(mk.y, R)); }
      ctx.stroke(); ctx.setLineDash([]);
    });

    // series
    ctx.save();
    ctx.beginPath(); ctx.rect(padL, padT - 2, pw, ph + 4); ctx.clip();
    series.forEach(function (s) {
      ctx.strokeStyle = s.color; ctx.lineWidth = s.dash ? 1.5 : 2.2;
      ctx.globalAlpha = s.dash ? 0.8 : 1;
      ctx.setLineDash(s.dash ? [5, 4] : []);
      ctx.beginPath();
      for (var k = 0; k < s.y.length; k++) {
        var xx = X(s.x[k]), yy = Y(s.y[k], s.axis);
        if (k === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    });
    ctx.restore();
    ctx.globalAlpha = 1; ctx.setLineDash([]);
  }

  function fmtTick(v) { return v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2); }

  function legendHtml() {
    var items = S.level.kind === 'nozzle'
      ? [['#4cc9f0', 'Mach (left)'], ['#f72585', 'p / p₀ (right)']]
      : [['#f72585', 'p / p₁'], ['#ffd166', 'ρ / ρ₁'], ['#80ed99', 'u (right)']];
    if (S.theory) items.push(['#8b9ab0', 'dashed = exact theory']);
    if (S.level.marks.length) items.push(['#ffd166', 'target']);
    return items.map(function (it) { return '<span style="--c:' + it[0] + '">' + it[1] + '</span>'; }).join('');
  }

  /* ---------------- theory ---------------- */
  function theoryProfiles() {
    if (!S.theory) return null;
    if (S.level.kind === 'nozzle') return An.nozzleSolution(S.setup.geom, S.setup.pb, 1.4, 300);
    var t = S.solver.t;
    var ex = An.exactRiemann(S.setup.left, S.setup.right, 1.4);
    var out = { x: [], p: [], rho: [], u: [] };
    for (var i = 0; i < 400; i++) {
      var x = (i + 0.5) / 400;
      var s = t > 0 ? ex.sample((x - S.setup.xd) / t) : (x < S.setup.xd ? S.setup.left : S.setup.right);
      out.x.push(x); out.p.push(s.p); out.rho.push(s.rho); out.u.push(s.u);
    }
    out.exact = ex;
    return out;
  }

  /* ---------------- instruments & objective ---------------- */
  function regimeOf(m) {
    if (m.throatMach < 0.97) return 'Subsonic, not choked';
    if (m.shockX !== null) return 'Choked, shock inside';
    if (m.exitMach < 1) return 'Choked, subsonic exit';
    var r = m.exitPressure / S.setup.pb;
    if (Math.abs(r - 1) < 0.03) return 'Perfectly expanded';
    return r > 1 ? 'Underexpanded' : 'Overexpanded';
  }

  function f3(v, d) { return v === null || v === undefined || !isFinite(v) ? '—' : v.toFixed(d === undefined ? 3 : d); }

  function renderReadouts(m) {
    var rows;
    if (S.level.kind === 'nozzle') {
      rows = [
        ['Regime', S.steady ? regimeOf(m) : 'settling…'],
        ['Throat Mach', f3(m.throatMach)], ['Exit Mach', f3(m.exitMach)],
        ['Exit p / p₀', f3(m.exitPressure)], ['Mass flow ṁ', f3(m.massFlow, 4)],
        ['Shock at x', m.shockX === null ? 'none' : f3(m.shockX)],
        ['Thrust', f3(m.thrust, 4)], ['A_e / A_t', f3(S.setup.aExit / S.setup.aThroat)],
        ['Residual', S.solver.residual.toExponential(1)]
      ];
    } else {
      var ex = An.exactRiemann(S.setup.left, S.setup.right, 1.4);
      var a1 = Math.sqrt(1.4 * S.setup.right.p / S.setup.right.rho);
      rows = [
        ['Time t', f3(S.solver.t)],
        ['Shock at x', S.phase === 'ready' ? '—' : (m.shockX === null ? 'left the tube' : f3(m.shockX))],
        ['Shock Mach Mₛ (theory)', f3(ex.rightShockSpeed / a1)],
        ['p₂ / p₁ (theory)', f3(ex.pStar / S.setup.right.p)],
        ['Shock speed (theory)', f3(ex.rightShockSpeed)],
        ['Gas speed behind shock', f3(ex.uStar)]
      ];
    }
    $('readouts').innerHTML = rows.map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>'; }).join('');
  }

  function starsSpans(n) {
    var h = '';
    for (var i = 0; i < 3; i++) h += i < n ? '<span>★</span>' : '<span class="off">★</span>';
    return h;
  }

  function canSubmit() {
    if (S.level.sandbox) return false;
    return S.level.kind === 'nozzle' ? S.steady : S.phase === 'done';
  }

  function renderObjective(m) {
    if (S.level.sandbox) return;
    var nozzle = S.level.kind === 'nozzle', ready = canSubmit();
    var status;
    if (nozzle) status = ready ? 'Flow is steady: ready to submit.' : 'Flow settling… (residual ' + S.solver.residual.toExponential(1) + ')';
    else status = S.phase === 'ready' ? 'Set the burst ratio, then burst the diaphragm.' : (S.phase === 'firing' ? 'Shock running down the tube…' : 'Run complete: submit or adjust.');
    $('status').textContent = status;
    if (ready) {
      var r = S.level.score(m, S.setup);
      $('scoreText').textContent = r.text;
      $('starsLive').innerHTML = starsSpans(r.stars);
    } else {
      $('scoreText').textContent = '';
      $('starsLive').innerHTML = '';
    }
    $('submitBtn').disabled = !ready;
  }

  function submit() {
    if (!canSubmit()) return;
    var m = Lv.metricsFor(S.level, S.solver, S.setup);
    var r = S.level.score(m, S.setup);
    var prev = progress[S.level.id] || 0;
    if (r.stars > prev) { progress[S.level.id] = r.stars; saveProgress(); }
    $('resStars').innerHTML = starsSpans(r.stars);
    $('resTitle').textContent = r.stars === 3 ? 'Textbook perfect!' : r.stars === 2 ? 'Great run' : r.stars === 1 ? 'Level passed' : 'Not quite';
    $('resText').textContent = r.text;
    var idx = ALL.indexOf(S.level), next = ALL[idx + 1];
    $('resNext').hidden = !(next && r.stars >= 1);
    renderLevelTabs();
    var dlg = $('result');
    if (dlg.showModal) dlg.showModal(); else alert(r.text);
  }

  /* ---------------- main loop ---------------- */
  function frame() {
    var sv = S.solver, lv = S.level;
    if (lv.kind === 'nozzle') {
      var t0 = performance.now(), budget = S.steady ? 2 : 9, k = 0;
      while (performance.now() - t0 < budget && k < 2000) { for (var j = 0; j < 10; j++) sv.step(); k += 10; }
      // hysteresis: once steady, stay steady unless the flow is disturbed again
      S.steady = S.steady ? sv.residual < 50 * STEADY_TOL : (sv.steps > 200 && sv.residual < STEADY_TOL);
    } else if (S.phase === 'firing') {
      var tEnd = S.setup.tEnd, target = Math.min(tEnd, sv.t + tEnd / 150);
      var tStart = sv.t;
      sv.runToTime(target);
      advectParticles(sv.primitives(), sv.t - tStart);
      if (sv.t >= tEnd - 1e-12) { S.phase = 'done'; updateButtons(); }
    }

    var m = Lv.metricsFor(lv, sv, S.setup);
    var prim = sv.primitives();
    if (lv.kind === 'nozzle') advectParticles(prim, 0.0035);
    var th = theoryProfiles();
    drawFlow(prim, m);
    drawChart(prim, th);
    $('legend').innerHTML = legendHtml();
    renderReadouts(m);
    renderObjective(m);
    requestAnimationFrame(frame);
  }

  /* ---------------- wiring ---------------- */
  $('colorBy').addEventListener('change', function (e) { S.colorBy = e.target.value; });
  $('theory').addEventListener('change', function (e) { S.theory = e.target.checked; });
  $('actionBtn').addEventListener('click', function () {
    if (S.phase === 'done') resetSim();
    S.phase = 'firing'; updateButtons();
  });
  $('restartBtn').addEventListener('click', resetSim);
  $('submitBtn').addEventListener('click', submit);
  $('result').addEventListener('close', function () {
    if ($('result').returnValue === 'next') {
      var idx = ALL.indexOf(S.level);
      if (ALL[idx + 1]) loadLevel(ALL[idx + 1]);
    }
  });

  // start at the first level without 3 stars
  var start = Lv.LEVELS.filter(function (lv, i) { return isUnlocked(i) && (progress[lv.id] || 0) < 3; })[0] || Lv.LEVELS[0];
  loadLevel(start);
  requestAnimationFrame(frame);
})();
