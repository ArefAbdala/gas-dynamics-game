/*
 * Piping-diagram editor (SVG): place, move, rotate and connect components,
 * pan and zoom, and show live simulation values on the diagram.
 */
(function (root) {
  'use strict';

  var Comp = root.GSComponents;
  var NS = 'http://www.w3.org/2000/svg';
  var GRID = 20;

  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function snap(v) { return Math.round(v / GRID) * GRID; }

  /* ---------- symbols (local coordinates, flow left to right) ---------- */
  function bowtie(g, w) {
    el('path', { d: 'M' + (-w) + ',-11 L0,0 L' + (-w) + ',11 Z M' + w + ',-11 L0,0 L' + w + ',11 Z', class: 'sym-body' }, g);
  }
  // ISA-style instrument bubble
  function instrument(g, letters) {
    el('circle', { r: 16, class: 'sym-inst' }, g);
    var t = el('text', { x: 0, y: 0.5, class: 'inst-text' }, g);
    t.textContent = letters;
  }
  var SYMBOL = {
    supply: function (g) {
      el('rect', { x: -30, y: -30, width: 60, height: 60, rx: 10, class: 'sym-body' }, g);
      for (var i = -1; i <= 1; i++) el('rect', { x: -21 + (i + 1) * 13, y: -20, width: 10, height: 34, rx: 5, class: 'sym-line' }, g);
      el('path', { d: 'M16,22 L26,22', class: 'sym-line' }, g);
    },
    vent: function (g) {
      el('path', { d: 'M-25,-6 L-8,-6 L14,-20 L14,20 L-8,6 L-25,6 Z', class: 'sym-body' }, g);
      el('path', { d: 'M18,-12 q5,4 0,8 M22,-4 q5,4 0,8 M18,4 q5,4 0,8', class: 'sym-line' }, g);
    },
    tank: function (g, c, parts) {
      el('rect', { x: -30, y: -45, width: 60, height: 90, rx: 26, class: 'sym-body' }, g);
      var clip = (parts.uid || '') + 'clip-' + c.id.replace(/[^\w-]/g, '_');
      var cp = el('clipPath', { id: clip }, g);
      el('rect', { x: -27, y: -42, width: 54, height: 84, rx: 23 }, cp);
      parts.fill = el('rect', { x: -27, y: 42, width: 54, height: 0, class: 'tank-fill', 'clip-path': 'url(#' + clip + ')' }, g);
    },
    rack: function (g, c, parts) {
      el('rect', { x: -38, y: -38, width: 70, height: 76, rx: 6, class: 'sym-body' }, g);
      var clip = (parts.uid || '') + 'clip-' + c.id.replace(/[^\w-]/g, '_'), cp = el('clipPath', { id: clip }, g);
      for (var i = 0; i < 3; i++) {
        var x = -32 + 18 * i;
        el('rect', { x: x, y: -26, width: 14, height: 58, rx: 6 }, cp);
        el('rect', { x: x, y: -26, width: 14, height: 58, rx: 6, class: 'sym-line' }, g);
        el('path', { d: 'M' + (x + 7) + ',-26 L' + (x + 7) + ',-32', class: 'sym-line' }, g);
      }
      el('path', { d: 'M-25,-32 L26,-32 L26,0 L40,0', class: 'sym-line' }, g);
      parts.fill = el('rect', { x: -32, y: 32, width: 50, height: 0, class: 'tank-fill', 'clip-path': 'url(#' + clip + ')' }, g);
      parts.fillBase = 32; parts.fillH = 58;
    },
    junction: function (g) {
      el('path', { d: 'M-20,0 L20,0 M0,-20 L0,20', class: 'sym-pipe' }, g);
      el('circle', { r: 8, class: 'sym-node' }, g);
    },
    line: function (g, c, parts) {
      parts.run = el('path', { d: 'M-60,0 L60,0', class: 'sym-run' }, g);
      el('path', { d: 'M-52,-7 L-52,7 M52,-7 L52,7', class: 'sym-line' }, g);
    },
    orifice: function (g) {
      el('path', { d: 'M-25,0 L25,0', class: 'sym-pipe' }, g);
      el('path', { d: 'M-3,-18 L-3,-4 M-3,4 L-3,18 M3,-18 L3,-4 M3,4 L3,18', class: 'sym-plate' }, g);
    },
    valve: function (g, c, parts) {
      bowtie(g, 20);
      el('path', { d: 'M0,0 L0,-16', class: 'sym-line' }, g);
      parts.act = el('rect', { x: -9, y: -24, width: 18, height: 9, rx: 2, class: 'sym-act' }, g);
    },
    check: function (g) {
      el('path', { d: 'M-25,0 L-14,0 M14,0 L25,0', class: 'sym-pipe' }, g);
      el('path', { d: 'M-14,-13 L8,0 L-14,13 Z', class: 'sym-body' }, g);
      el('path', { d: 'M10,-14 L10,14', class: 'sym-plate' }, g);
    },
    regulator: function (g) {
      bowtie(g, 22);
      el('path', { d: 'M0,0 L0,-14', class: 'sym-line' }, g);
      el('path', { d: 'M-13,-14 A13,11 0 0 1 13,-14 Z', class: 'sym-body' }, g);
      el('path', { d: 'M13,-18 L22,-18 L22,-6', class: 'sym-sense' }, g);
    },
    relief: function (g) {
      el('path', { d: 'M-25,0 L-12,0', class: 'sym-pipe' }, g);
      el('path', { d: 'M-12,-11 L0,0 L-12,11 Z M0,0 L12,-11 L12,11 Z', class: 'sym-body' }, g);
      el('path', { d: 'M12,0 L25,0', class: 'sym-pipe' }, g);
      el('path', { d: 'M0,0 L0,-6 L-6,-9 L6,-13 L-6,-17 L6,-21 L0,-24', class: 'sym-line' }, g);
    },
    burst: function (g, c, parts) {
      el('path', { d: 'M-22,0 L-6,0 M6,0 L22,0', class: 'sym-pipe' }, g);
      parts.disc = el('path', { d: 'M-2,-17 Q10,0 -2,17', class: 'sym-plate' }, g);
      el('circle', { r: 19, class: 'sym-ring' }, g);
    },
    pt: function (g) { instrument(g, 'PT'); },
    tc: function (g) { instrument(g, 'TC'); },
    fm: function (g) { instrument(g, 'FM'); },
    cooler: function (g) {
      el('rect', { x: -22, y: -18, width: 44, height: 36, rx: 6, class: 'sym-body' }, g);
      el('path', { d: 'M-28,0 L-22,0 M22,0 L28,0', class: 'sym-pipe' }, g);
      el('path', { d: 'M-16,8 L-10,-8 L-4,8 L2,-8 L8,8 L14,-8', class: 'sym-line' }, g);
    }
  };

  function symbolInto(g, type, c, parts) { SYMBOL[type](g, c || { id: 'icon' }, parts || {}); }

  /* ---------- editor ---------- */

  function Editor(svg, opts) {
    this.svg = svg;
    this.opts = opts || {};
    this.design = null;
    this.selected = null; // {kind:'comp'|'pipe', id}
    this.view = { x: 0, y: 0, k: 1 };
    this.readOnly = false;
    this.live = null; // values to paint: {comps: {id: {...}}, pipes: {id: {...}}}
    this.pending = null; // tap-to-connect start port
    this.dashPhase = 0;
    this.build();
    this.bind();
  }

  Editor.prototype.build = function () {
    var svg = this.svg;
    svg.innerHTML = '';
    var defs = el('defs', null, svg);
    var pat = el('pattern', { id: 'grid', width: GRID, height: GRID, patternUnits: 'userSpaceOnUse' }, defs);
    el('circle', { cx: 0, cy: 0, r: 1.1, class: 'grid-dot' }, pat);
    var mk = el('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 5, refY: 5, markerWidth: 5, markerHeight: 5, orient: 'auto' }, defs);
    el('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrowhead' }, mk);
    this.world = el('g', { class: 'world' }, svg);
    this.bg = el('rect', { x: -5000, y: -5000, width: 10000, height: 10000, fill: 'url(#grid)', class: 'bg' }, this.world);
    this.gPipes = el('g', null, this.world);
    this.gLeads = el('g', { class: 'leads' }, this.world);
    this.gComps = el('g', null, this.world);
    this.gOver = el('g', null, this.world);
    this.rubber = el('path', { class: 'rubber', d: '' }, this.gOver);
  };

  Editor.prototype.setDesign = function (design, mission) {
    this.design = design;
    this.mission = mission;
    this.selected = null;
    this.pending = null;
    this.render();
    this.fit();
  };

  Editor.prototype.applyView = function () {
    var v = this.view;
    this.world.setAttribute('transform', 'translate(' + (-v.x * v.k) + ',' + (-v.y * v.k) + ') scale(' + v.k + ')');
  };

  Editor.prototype.fit = function () {
    var r = this.svg.getBoundingClientRect();
    if (!r.width || !this.design) return;
    var xs = [], ys = [];
    this.design.components.forEach(function (c) { xs.push(c.x - 50, c.x + 50); ys.push(c.y - 70, c.y + 70); });
    if (!xs.length) { xs = [0, 800]; ys = [0, 480]; }
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var w = Math.max(x1 - x0, 300), h = Math.max(y1 - y0, 200);
    var foot = 60; // keep clear of the instrument buttons along the bottom edge
    var k = Math.min(r.width / (w + 80), (r.height - foot) / (h + 60), 1.6);
    // On phones keep symbols legible; the rest of the diagram is a pan away.
    k = Math.max(r.width < 600 ? 0.55 : 0.3, k);
    this.view = { k: k, x: (x0 + x1) / 2 - r.width / (2 * k), y: (y0 + y1) / 2 - (r.height - foot) / (2 * k) };
    this.applyView();
  };

  Editor.prototype.zoomBy = function (f, cx, cy) {
    var r = this.svg.getBoundingClientRect(), v = this.view;
    if (cx === undefined) { cx = r.width / 2; cy = r.height / 2; }
    var wx = v.x + cx / v.k, wy = v.y + cy / v.k;
    v.k = Math.max(0.25, Math.min(3, v.k * f));
    v.x = wx - cx / v.k; v.y = wy - cy / v.k;
    this.applyView();
  };

  Editor.prototype.toWorld = function (clientX, clientY) {
    var r = this.svg.getBoundingClientRect(), v = this.view;
    return { x: v.x + (clientX - r.left) / v.k, y: v.y + (clientY - r.top) / v.k };
  };

  Editor.prototype.comp = function (id) {
    var cs = this.design.components;
    for (var i = 0; i < cs.length; i++) if (cs[i].id === id) return cs[i];
    return null;
  };
  Editor.prototype.pipe = function (id) {
    var ps = this.design.pipes;
    for (var i = 0; i < ps.length; i++) if (ps[i].id === id) return ps[i];
    return null;
  };
  Editor.prototype.portUsed = function (cid, port) {
    return this.design.pipes.some(function (p) { return (p.a.c === cid && p.a.p === port) || (p.b.c === cid && p.b.p === port); });
  };

  Editor.prototype.pipePath = function (p) {
    var A = this.comp(p.a.c), B = this.comp(p.b.c);
    if (!A || !B) return '';
    var a = Comp.portPos(A, p.a.p), b = Comp.portPos(B, p.b.p);
    var da = Comp.portDir(A, p.a.p), db = Comp.portDir(B, p.b.p);
    var s = 14, a1 = { x: a.x + da.x * s, y: a.y + da.y * s }, b1 = { x: b.x + db.x * s, y: b.y + db.y * s };
    var pts = [a, a1];
    if (Math.abs(da.x) > 0.5) {
      var mx = (a1.x + b1.x) / 2;
      if (Math.abs(db.x) > 0.5) pts.push({ x: mx, y: a1.y }, { x: mx, y: b1.y });
      else pts.push({ x: b1.x, y: a1.y });
    } else {
      var my = (a1.y + b1.y) / 2;
      if (Math.abs(db.y) > 0.5) pts.push({ x: a1.x, y: my }, { x: b1.x, y: my });
      else pts.push({ x: a1.x, y: b1.y });
    }
    pts.push(b1, b);
    return 'M' + pts.map(function (q) { return q.x.toFixed(1) + ',' + q.y.toFixed(1); }).join(' L');
  };

  Editor.prototype.displayName = function (c) {
    return c.name || Comp.CATALOG[c.type].label;
  };

  // Human description of an instrument attachment, e.g. "Receiver" or "Regulator outlet".
  Editor.prototype.describeAt = function (at) {
    if (!at) return 'nothing';
    if (at.pipe) {
      var p = this.pipe(at.pipe); if (!p) return 'nothing';
      var A = this.comp(p.a.c), B = this.comp(p.b.c);
      return 'pipe ' + (A ? this.displayName(A) : '?') + ' → ' + (B ? this.displayName(B) : '?');
    }
    var c = this.comp(at.c); if (!c) return 'nothing';
    return this.displayName(c) + (at.p ? (at.p === 'in' ? ' inlet' : ' outlet') : '');
  };

  Editor.prototype.render = function () {
    var self = this, d = this.design;
    this.gPipes.innerHTML = ''; this.gComps.innerHTML = '';
    this.parts = { comps: {}, pipes: {} };
    if (!d) return;
    d.pipes.forEach(function (p) {
      var g = el('g', { class: 'pipe' + (self.isSel('pipe', p.id) ? ' sel' : '') + (p.locked ? ' locked' : '') +
        (self.placing && Comp.canAttach(self.placing, { pipe: p.id }, d) ? ' target' : ''), 'data-pipe': p.id }, self.gPipes);
      var path = self.pipePath(p);
      var w = Math.max(2.5, Math.min(9, 1.5 + (p.params.D || 0.3) * 25.4 / 3)); // D in inches, drawn as before in mm
      el('path', { d: path, class: 'pipe-hit' }, g);
      var body = el('path', { d: path, class: 'pipe-body', 'stroke-width': w }, g);
      var flow = el('path', { d: path, class: 'pipe-flow', 'stroke-width': Math.max(1.2, w * 0.4) }, g);
      self.parts.pipes[p.id] = { g: g, body: body, flow: flow };
    });
    this.layoutSensors();
    d.components.forEach(function (c) {
      var def = Comp.CATALOG[c.type];
      var g = el('g', { class: 'comp comp-' + c.type + (self.isSel('comp', c.id) ? ' sel' : '') + (c.locked ? ' locked' : '') + (self.isTarget(c) ? ' target' : ''),
        'data-comp': c.id, transform: 'translate(' + c.x + ',' + c.y + ')' }, self.gComps);
      var inner = el('g', { transform: 'rotate(' + (c.rot || 0) + ')' }, g);
      el('rect', { x: -def.w / 2 - 6, y: -def.h / 2 - 6, width: def.w + 12, height: def.h + 12, rx: 10, class: 'comp-hit' }, inner);
      var parts = { uid: self.uid || '' };
      SYMBOL[c.type](inner, c, parts);
      if (c.type === 'check' || c.type === 'regulator' || c.type === 'orifice' || c.type === 'valve' || c.type === 'relief' || c.type === 'cooler' || c.type === 'burst') {
        el('path', { d: 'M-8,' + (def.h / 2 + 2) + ' L8,' + (def.h / 2 + 2), class: 'dir-arrow', 'marker-end': 'url(#arrow)' }, inner);
      }
      Object.keys(def.ports).forEach(function (pn) {
        var pos = def.ports[pn];
        el('circle', { cx: pos[0], cy: pos[1], r: 6, class: 'port' + (self.portUsed(c.id, pn) ? ' used' : '') +
          (self.pending && self.pending.c === c.id && self.pending.p === pn ? ' pending' : ''), 'data-port': pn, 'data-comp': c.id }, inner);
      });
      var ly = Comp.isSensor(c.type) ? 28 : (Math.abs(Math.round(Math.sin((c.rot || 0) * Math.PI / 180))) ? def.w : def.h) / 2 + 16;
      var lx = 0, vy = ly + 15, anchor = null;
      if (Comp.isSensor(c.type)) {
        // label on the far side from the point it reads, so it never sits on the pipe
        var dir = (self.sensorDir || {})[c.id] || 'down';
        if (dir === 'up') { ly = -22; vy = -36; }
        else if (dir === 'right') { lx = 22; ly = -2; vy = 12; anchor = 'start'; }
        else { ly = 30; vy = 44; }
      }
      var label = el('text', { x: lx, y: ly, class: 'comp-label' }, g);
      label.textContent = self.displayName(c);
      var val = el('text', { x: lx, y: vy, class: 'comp-value' }, g);
      if (anchor) { label.style.textAnchor = anchor; val.style.textAnchor = anchor; }
      if (c.locked && !Comp.isSensor(c.type)) { var lk = el('text', { x: def.w / 2 + 2, y: -def.h / 2 + 2, class: 'lock' }, g); lk.textContent = '🔒'; }
      parts.g = g; parts.val = val;
      self.parts.comps[c.id] = parts;
    });
    this.renderLeads();
    this.paintLive();
  };

  // Where an instrument's attachment sits on the diagram (world coordinates).
  Editor.prototype.attachPoint = function (at) {
    if (!at) return null;
    if (at.pipe) {
      var p = this.pipe(at.pipe); if (!p) return null;
      var pts = this.pipePath(p).slice(1).split(' L').map(function (q) { var a = q.split(','); return { x: +a[0], y: +a[1] }; });
      var len = 0, i, seg = [];
      for (i = 1; i < pts.length; i++) { seg.push(Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)); len += seg[i - 1]; }
      var half = len / 2;
      for (i = 1; i < pts.length; i++) {
        if (half <= seg[i - 1] || i === pts.length - 1) {
          var f = seg[i - 1] ? Math.min(1, half / seg[i - 1]) : 0;
          return { x: pts[i - 1].x + f * (pts[i].x - pts[i - 1].x), y: pts[i - 1].y + f * (pts[i].y - pts[i - 1].y) };
        }
        half -= seg[i - 1];
      }
      return pts[0];
    }
    var c = this.comp(at.c); if (!c) return null;
    return at.p ? Comp.portPos(c, at.p) : { x: c.x, y: c.y };
  };

  // Instruments are laid out automatically next to the point they read, so the
  // diagram stays tidy and they follow their part when it moves.
  Editor.prototype.anchorOf = function (at) {
    if (!at) return null;
    if (at.pipe) {
      var q = this.attachPoint(at); if (!q) return null;
      var p = this.pipe(at.pipe), pts = this.pipePath(p).slice(1).split(' L').map(function (s) { var a = s.split(','); return { x: +a[0], y: +a[1] }; });
      var vertical = false;
      for (var i = 1; i < pts.length; i++) {
        var A = pts[i - 1], B = pts[i];
        if (Math.min(A.x, B.x) - 0.5 <= q.x && q.x <= Math.max(A.x, B.x) + 0.5 && Math.min(A.y, B.y) - 0.5 <= q.y && q.y <= Math.max(A.y, B.y) + 0.5) { vertical = Math.abs(B.x - A.x) < Math.abs(B.y - A.y); break; }
      }
      return { x: q.x, y: q.y, dx: vertical ? 1 : 0, dy: vertical ? 0 : -1, gap: 44 };
    }
    var c = this.comp(at.c); if (!c) return null;
    var def = Comp.CATALOG[c.type];
    if (at.p) {
      var pp = Comp.portPos(c, at.p), dir = Comp.portDir(c, at.p);
      // stand off sideways from a horizontal port, and outward from a vertical one
      return Math.abs(dir.x) > 0.5 ? { x: pp.x, y: pp.y, dx: 0, dy: -1, gap: 44 + def.h / 2 } : { x: pp.x, y: pp.y, dx: dir.x, dy: dir.y, gap: 44 };
    }
    // whole parts: the lead runs into the middle of the body (drawn underneath it)
    var hh = (Math.abs(Math.round(Math.sin((c.rot || 0) * Math.PI / 180))) ? def.w : def.h) / 2;
    return { x: c.x, y: c.y, dx: 0, dy: -1, gap: hh + 48 };
  };

  Editor.prototype.layoutSensors = function () {
    var self = this, d = this.design, groups = {};
    this.sensorDir = {};
    d.components.forEach(function (c) {
      if (!Comp.isSensor(c.type) || !Comp.canAttach(c.type, c.at, d)) return;
      var a = self.anchorOf(c.at); if (!a) return;
      var key = Math.round(a.x) + ',' + Math.round(a.y);
      (groups[key] = groups[key] || { a: a, list: [] }).list.push(c);
    });
    Object.keys(groups).forEach(function (k) {
      var g = groups[k], a = g.a, n = g.list.length, px = -a.dy, py = a.dx; // perpendicular for spreading
      g.list.forEach(function (c, i) {
        var off = (i - (n - 1) / 2) * 62;
        c.x = Math.round(a.x + a.dx * a.gap + px * off);
        c.y = Math.round(a.y + a.dy * a.gap + py * off);
        self.sensorDir[c.id] = a.dx > 0.5 ? 'right' : a.dy > 0.5 ? 'down' : 'up';
      });
    });
  };

  // Placement mode: the next tap on a part, port or pipe attaches a new instrument.
  Editor.prototype.setPlacing = function (type) {
    this.placing = type || null;
    this.svg.classList.toggle('placing', !!this.placing);
    this.render();
  };
  Editor.prototype.isTarget = function (c) {
    if (!this.placing || Comp.isSensor(c.type)) return false;
    var def = Comp.CATALOG[c.type], d = this.design, t = this.placing;
    if (Comp.canAttach(t, { c: c.id }, d)) return true;
    return def.node === 'device' && Comp.canAttach(t, { c: c.id, p: 'in' }, d);
  };

  // Dashed signal leads from each instrument to the point it measures.
  Editor.prototype.renderLeads = function () {
    var self = this, d = this.design;
    this.gLeads.innerHTML = '';
    if (!d) return;
    d.components.forEach(function (c) {
      if (!Comp.isSensor(c.type)) return;
      var ok = Comp.canAttach(c.type, c.at, d), q = ok && self.attachPoint(c.at);
      var g = self.parts && self.parts.comps[c.id] && self.parts.comps[c.id].g;
      if (g) g.classList.toggle('unattached', !q);
      if (!q) return;
      var dx = q.x - c.x, dy = q.y - c.y, r = Math.hypot(dx, dy) || 1;
      el('path', { d: 'M' + (c.x + 16 * dx / r).toFixed(1) + ',' + (c.y + 16 * dy / r).toFixed(1) + ' L' + q.x.toFixed(1) + ',' + q.y.toFixed(1), class: 'lead' }, self.gLeads);
      el('circle', { cx: q.x, cy: q.y, r: 3.5, class: 'lead-dot' }, self.gLeads);
    });
  };

  // The best attachment for an instrument dropped at world point (x, y), or null.
  Editor.prototype.targetAt = function (type, x, y, k) {
    var self = this, d = this.design, best = null, bd = 34 / Math.min(1, k || 1);
    d.components.forEach(function (c) {
      if (Comp.isSensor(c.type)) return;
      var def = Comp.CATALOG[c.type];
      if (def.node === 'device') Object.keys(def.ports).forEach(function (pn) {
        var q = Comp.portPos(c, pn), dist = Math.hypot(q.x - x, q.y - y) - 6;
        var at = type === 'fm' ? { c: c.id } : { c: c.id, p: pn };
        if (dist < bd && Comp.canAttach(type, at, d)) { bd = dist; best = at; }
      });
      var hw = (Math.abs(Math.round(Math.sin((c.rot || 0) * Math.PI / 180))) ? def.h : def.w) / 2;
      var hh = (Math.abs(Math.round(Math.sin((c.rot || 0) * Math.PI / 180))) ? def.w : def.h) / 2;
      var out = Math.max(Math.abs(x - c.x) - hw, Math.abs(y - c.y) - hh, 0);
      if (out < bd && Comp.canAttach(type, { c: c.id }, d) && (out === 0 || !best)) {
        // inside a body: device bodies resolve to the nearer port for p/T sensors
        var at = { c: c.id };
        if (def.node === 'device' && type !== 'fm') {
          var pa = Object.keys(def.ports).map(function (pn) { var q = Comp.portPos(c, pn); return [Math.hypot(q.x - x, q.y - y), pn]; }).sort(function (a, b) { return a[0] - b[0]; });
          at.p = pa[0][1];
        }
        if (out === 0) { bd = -1; best = at; } else if (out < bd) { bd = out; best = at; }
      }
    });
    if (bd >= 0) d.pipes.forEach(function (p) {
      var pts = self.pipePath(p).slice(1).split(' L').map(function (q) { var a = q.split(','); return { x: +a[0], y: +a[1] }; });
      for (var i = 1; i < pts.length; i++) {
        var A = pts[i - 1], B = pts[i], vx = B.x - A.x, vy = B.y - A.y, L2 = vx * vx + vy * vy;
        var t = L2 ? Math.max(0, Math.min(1, ((x - A.x) * vx + (y - A.y) * vy) / L2)) : 0;
        var dist = Math.hypot(A.x + t * vx - x, A.y + t * vy - y);
        if (dist < bd) { bd = dist; best = { pipe: p.id }; }
      }
    });
    return best;
  };

  Editor.prototype.nextTag = function (type) {
    var pre = Comp.CATALOG[type].short, n = 1, names = {};
    this.design.components.forEach(function (c) { if (c.name) names[c.name] = 1; });
    while (names[pre + '-' + n]) n++;
    return pre + '-' + n;
  };

  // Place an instrument, attached to `at` when given (else near x, y).
  Editor.prototype.addSensor = function (type, at, x, y) {
    if (this.readOnly) return null;
    var q = at && this.attachPoint(at), cs = this.design.components;
    var c = { id: this.newId(type), type: type, name: this.nextTag(type), x: 0, y: 0, rot: 0, params: {}, at: at || null };
    var bx = q ? q.x : x, by = q ? q.y : y;
    var tries = q ? [[0, -70], [50, -70], [-50, -70], [0, 70], [50, 70], [-50, 70], [0, -130], [60, -130], [-60, -130], [0, 130]] : [[0, 0], [50, 0], [-50, 0], [0, 50], [0, -50]];
    function free(x, y) { return !cs.some(function (o) { return Math.abs(o.x - x) < (Comp.isSensor(o.type) ? 44 : 30 + Comp.CATALOG[o.type].w / 2) && Math.abs(o.y - y) < (Comp.isSensor(o.type) ? 44 : 30 + Comp.CATALOG[o.type].h / 2); }); }
    var pick = tries[0];
    for (var i = 0; i < tries.length; i++) if (free(snap(bx + tries[i][0]), snap(by + tries[i][1]))) { pick = tries[i]; break; }
    c.x = snap(bx + pick[0]); c.y = snap(by + pick[1]);
    cs.push(c);
    this.render();
    this.changed();
    this.select({ kind: 'comp', id: c.id });
    return c;
  };

  Editor.prototype.isSel = function (kind, id) { return this.selected && this.selected.kind === kind && this.selected.id === id; };

  // Selecting only toggles classes: rebuilding the SVG here would remove the element
  // under the finger, and mobile browsers then drop the rest of that touch (no pan).
  Editor.prototype.select = function (sel) {
    this.selected = sel;
    this.markSelection();
    if (this.opts.onSelect) this.opts.onSelect(sel);
  };
  Editor.prototype.markSelection = function () {
    var self = this, P = this.parts;
    if (!P) return;
    Object.keys(P.comps).forEach(function (id) { P.comps[id].g.classList.toggle('sel', self.isSel('comp', id)); });
    Object.keys(P.pipes).forEach(function (id) { P.pipes[id].g.classList.toggle('sel', self.isSel('pipe', id)); });
  };

  // live = {comps: {id: {text, fillFrac, fillColor, lift, burst}}, pipes: {id: {color, speed}}}
  Editor.prototype.setLive = function (live) { this.live = live; this.paintLive(); };

  Editor.prototype.paintLive = function () {
    var L = this.live, P = this.parts;
    if (!P) return;
    Object.keys(P.comps).forEach(function (id) {
      var parts = P.comps[id], v = L && L.comps[id];
      parts.val.textContent = v && v.text ? v.text : '';
      parts.g.classList.toggle('alarm', !!(v && v.alarm));
      if (parts.fill) {
        var f = v && v.fillFrac !== undefined ? Math.max(0, Math.min(1, v.fillFrac)) : 0;
        var base = parts.fillBase !== undefined ? parts.fillBase : 42, fh = parts.fillH || 84;
        parts.fill.setAttribute('y', base - fh * f);
        parts.fill.setAttribute('height', fh * f);
        if (v && v.fillColor) parts.fill.style.fill = v.fillColor; else parts.fill.style.fill = '';
      }
      if (parts.run) parts.run.style.stroke = v && v.color ? v.color : '';
      if (parts.act) parts.act.classList.toggle('open', !!(v && v.lift > 0.5));
      if (parts.disc) parts.disc.classList.toggle('broken', !!(v && v.burst));
    });
    Object.keys(P.pipes).forEach(function (id) {
      var parts = P.pipes[id], v = L && L.pipes[id];
      parts.body.style.stroke = v && v.color ? v.color : '';
      parts.flow.style.opacity = v && Math.abs(v.speed) > 1e-4 ? 1 : 0;
      parts.flowSpeed = v ? v.speed : 0;
    });
  };

  // advance the flow-dash animation (call each frame)
  Editor.prototype.animate = function (dtSec) {
    var P = this.parts;
    if (!P) return;
    Object.keys(P.pipes).forEach(function (id) {
      var pp = P.pipes[id];
      if (!pp.flowSpeed) return;
      pp.phase = ((pp.phase || 0) - pp.flowSpeed * dtSec) % 1000;
      pp.flow.style.strokeDashoffset = pp.phase;
    });
  };

  /* ---------- editing operations ---------- */

  Editor.prototype.newId = function (prefix) {
    var used = {}, d = this.design;
    d.components.forEach(function (c) { used[c.id] = 1; });
    d.pipes.forEach(function (p) { used[p.id] = 1; });
    var i = 1;
    while (used[prefix + i]) i++;
    return prefix + i;
  };

  Editor.prototype.addComponent = function (type, x, y) {
    if (this.readOnly) return null;
    var c = { id: this.newId(type.slice(0, 3)), type: type, x: snap(x), y: snap(y), rot: 0, params: Comp.defaults(type) };
    // find the nearest free spot so new parts never land on top of each other
    var cs = this.design.components, x0 = c.x, y0 = c.y;
    // clear of every part's drawn size plus room for a pipe between them (a pipe part is 120 wide)
    var nd = Comp.CATALOG[type];
    function free(x, y) {
      return !cs.some(function (o) {
        var od = Comp.CATALOG[o.type] || nd;
        return Math.abs(o.x - x) < (od.w + nd.w) / 2 + 60 && Math.abs(o.y - y) < (od.h + nd.h) / 2 + 50;
      });
    }
    search:
    for (var ring = 0; ring < 8; ring++) {
      for (var j = -ring; j <= ring; j++) {
        for (var i = -ring; i <= ring; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
          var x = snap(x0 + i * 120), y = snap(y0 + j * 140);
          if (free(x, y)) { c.x = x; c.y = y; break search; }
        }
      }
    }
    this.design.components.push(c);
    this.render();
    this.changed();
    this.select({ kind: 'comp', id: c.id });
    return c;
  };

  Editor.prototype.removeSelected = function () {
    var s = this.selected, d = this.design;
    if (!s || this.readOnly) return;
    if (s.kind === 'comp') {
      var c = this.comp(s.id);
      if (!c || c.locked) return;
      var gone = {}; gone[s.id] = 1;
      d.pipes.forEach(function (p) { if (p.a.c === s.id || p.b.c === s.id) gone[p.id] = 1; });
      d.components = d.components.filter(function (x) { return x.id !== s.id; });
      d.pipes = d.pipes.filter(function (p) { return p.a.c !== s.id && p.b.c !== s.id; });
      d.components.forEach(function (x) { if (x.at && !x.locked && (gone[x.at.c] || gone[x.at.pipe])) x.at = null; });
    } else {
      var p = this.pipe(s.id);
      if (!p || p.locked) return;
      d.pipes = d.pipes.filter(function (x) { return x.id !== s.id; });
      d.components.forEach(function (x) { if (x.at && !x.locked && x.at.pipe === s.id) x.at = null; });
    }
    this.render();
    this.changed();
    this.select(null);
  };

  Editor.prototype.rotateSelected = function () {
    var s = this.selected;
    if (!s || s.kind !== 'comp' || this.readOnly) return;
    var c = this.comp(s.id);
    if (!c || c.locked || Comp.isSensor(c.type)) return;
    c.rot = ((c.rot || 0) + 90) % 360;
    this.changed();
    this.render();
  };

  Editor.prototype.connect = function (a, b) {
    if (this.readOnly) return false;
    if (a.c === b.c) return false;
    if (this.portUsed(a.c, a.p) || this.portUsed(b.c, b.p)) return false;
    var p = { id: this.newId('p'), a: a, b: b, params: Comp.defaults('pipe') };
    // a connector onto a placed pipe run is a short stub of the same bore
    var run = [this.comp(a.c), this.comp(b.c)].filter(function (c) { return c && c.type === 'line'; })[0];
    if (run) { p.params.L = 0.3; p.params.D = run.params.D; p.params.t = run.params.t; p.params.eps = run.params.eps; p.params.K = 0; }
    this.design.pipes.push(p);
    this.render();
    this.changed();
    this.select({ kind: 'pipe', id: p.id });
    if (this.opts.onToast) this.opts.onToast('Pipe connected. Tap Edit to set its length and size.');
    return true;
  };

  Editor.prototype.changed = function () { if (this.opts.onChange) this.opts.onChange(); };

  /* ---------- pointer handling ---------- */

  Editor.prototype.bind = function () {
    var self = this, svg = this.svg;
    var pointers = {}, drag = null, pinch = null;

    // Nearest port within `px` screen pixels of a client point (snap target).
    function nearestPort(x, y, px, exclude) {
      var r = svg.getBoundingClientRect(), v = self.view, best = null, bd = px;
      self.design.components.forEach(function (c) {
        Object.keys(Comp.CATALOG[c.type].ports).forEach(function (pn) {
          if (exclude && exclude.c === c.id && exclude.p === pn) return;
          var q = Comp.portPos(c, pn);
          var d = Math.hypot(r.left + (q.x - v.x) * v.k - x, r.top + (q.y - v.y) * v.k - y);
          if (d < bd) { bd = d; best = { c: c.id, p: pn }; }
        });
      });
      return best;
    }
    function snapRadius(ev) { return ev.pointerType === 'mouse' ? 12 : 26; }
    function portAt(x, y, ev, exclude) {
      var e = document.elementFromPoint(x, y);
      if (e && e.classList && e.classList.contains('port') && !(exclude && exclude.c === e.getAttribute('data-comp') && exclude.p === e.getAttribute('data-port')))
        return { c: e.getAttribute('data-comp'), p: e.getAttribute('data-port') };
      return nearestPort(x, y, snapRadius(ev), exclude);
    }

    svg.addEventListener('pointerdown', function (ev) {
      pointers[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
      var ids = Object.keys(pointers);
      if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: self.view.k };
        drag = null; self.rubber.setAttribute('d', '');
        return;
      }
      svg.setPointerCapture(ev.pointerId);
      var t = ev.target, w = self.toWorld(ev.clientX, ev.clientY);
      if (self.placing) {
        drag = { kind: 'pan', sx: ev.clientX, sy: ev.clientY, vx: self.view.x, vy: self.view.y, moved: false, place: true };
        return;
      }
      // Ports are small, so a touch near one snaps to it unless it lands squarely on a
      // part's drawn body (which keeps parts like the tee selectable and draggable).
      var onBody = t.closest && t.closest('[data-comp]') && !t.classList.contains('comp-hit') && !t.classList.contains('port');
      var snapped = !self.readOnly && !t.classList.contains('port') && !onBody ? nearestPort(ev.clientX, ev.clientY, snapRadius(ev)) : null;
      if ((t.classList.contains('port') || snapped) && !self.readOnly) {
        var port = snapped || { c: t.getAttribute('data-comp'), p: t.getAttribute('data-port') };
        drag = { kind: 'wire', from: port, sx: ev.clientX, sy: ev.clientY, moved: false };
        return;
      }
      var cg = t.closest('[data-comp]'), pg = t.closest('[data-pipe]');
      var pan = { kind: 'pan', sx: ev.clientX, sy: ev.clientY, vx: self.view.x, vy: self.view.y, moved: false, keepSel: true };
      if (cg) {
        var c = self.comp(cg.getAttribute('data-comp'));
        var wasSel = self.isSel('comp', c.id);
        if (self.pending) { self.pending = null; self.render(); }
        if (!wasSel) self.select({ kind: 'comp', id: c.id });
        // A finger on a part that is not yet selected (or cannot move) pans the view;
        // drag a selected part to move it. The mouse moves any unlocked part directly.
        if (c.locked || self.readOnly || (ev.pointerType === 'touch' && !wasSel)) { drag = pan; return; }
        drag = { kind: 'move', id: c.id, ox: w.x - c.x, oy: w.y - c.y, sx: ev.clientX, sy: ev.clientY, moved: false };
        return;
      }
      if (pg) {
        if (self.pending) { self.pending = null; self.render(); }
        self.select({ kind: 'pipe', id: pg.getAttribute('data-pipe') });
        drag = pan;
        return;
      }
      drag = { kind: 'pan', sx: ev.clientX, sy: ev.clientY, vx: self.view.x, vy: self.view.y, moved: false };
    });

    svg.addEventListener('pointermove', function (ev) {
      if (pointers[ev.pointerId]) pointers[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
      if (pinch) {
        var ids = Object.keys(pointers);
        if (ids.length < 2) return;
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var r = svg.getBoundingClientRect();
        var nd = Math.hypot(a.x - b.x, a.y - b.y);
        var f = (pinch.k * nd / pinch.d) / self.view.k;
        self.zoomBy(f, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
        return;
      }
      if (!drag) return;
      var dist = Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy);
      if (dist > 5) drag.moved = true;
      if (drag.kind === 'pan' && drag.moved) {
        self.view.x = drag.vx - (ev.clientX - drag.sx) / self.view.k;
        self.view.y = drag.vy - (ev.clientY - drag.sy) / self.view.k;
        self.applyView();
      } else if (drag.kind === 'move' && drag.moved) {
        var w = self.toWorld(ev.clientX, ev.clientY), c = self.comp(drag.id);
        var nx = snap(w.x - drag.ox), ny = snap(w.y - drag.oy);
        if (nx !== c.x || ny !== c.y) {
          c.x = nx; c.y = ny;
          self.parts.comps[c.id].g.setAttribute('transform', 'translate(' + nx + ',' + ny + ')');
          self.design.pipes.forEach(function (p) {
            if (p.a.c === c.id || p.b.c === c.id) {
              var pp = self.parts.pipes[p.id], d = self.pipePath(p);
              pp.g.querySelectorAll('path').forEach(function (e) { e.setAttribute('d', d); });
            }
          });
          self.renderLeads();
          drag.dirty = true;
        }
      } else if (drag.kind === 'wire' && drag.moved) {
        var A = self.comp(drag.from.c), pa = Comp.portPos(A, drag.from.p), w2 = self.toWorld(ev.clientX, ev.clientY);
        self.rubber.setAttribute('d', 'M' + pa.x + ',' + pa.y + ' L' + w2.x + ',' + w2.y);
      }
    });

    function end(ev) {
      delete pointers[ev.pointerId];
      if (pinch) { if (Object.keys(pointers).length < 2) pinch = null; drag = null; return; }
      if (!drag) return;
      var d = drag; drag = null;
      if (d.kind === 'wire') {
        self.rubber.setAttribute('d', '');
        if (d.moved) {
          var target = portAt(ev.clientX, ev.clientY, ev, d.from);
          if (target) self.connect(d.from, target);
        } else if (self.pending && !(self.pending.c === d.from.c && self.pending.p === d.from.p)) {
          var from = self.pending; self.pending = null;
          if (!self.connect(from, d.from)) self.render();
        } else if (self.pending) {
          self.pending = null; self.render();
        } else if (!self.portUsed(d.from.c, d.from.p)) {
          self.pending = d.from; self.render();
          if (self.opts.onToast) self.opts.onToast('Now tap another free port to connect a pipe.');
        } else {
          // tap on a used port: select its pipe
          var pp = self.design.pipes.filter(function (p) { return (p.a.c === d.from.c && p.a.p === d.from.p) || (p.b.c === d.from.c && p.b.p === d.from.p); })[0];
          if (pp) self.select({ kind: 'pipe', id: pp.id });
        }
      } else if (d.kind === 'move' && d.dirty) {
        var mc = self.comp(d.id);
        if (mc && Comp.isSensor(mc.type)) {
          // dropping an instrument onto a part, port or pipe attaches it there
          var tw = self.toWorld(ev.clientX, ev.clientY), tg = self.targetAt(mc.type, tw.x, tw.y, self.view.k);
          if (tg) {
            mc.at = tg;
            if (self.opts.onToast) self.opts.onToast(mc.name + ' now reads ' + self.describeAt(tg) + '.');
          }
          self.render();
        }
        self.changed();
      } else if (d.kind === 'pan' && !d.moved && d.place) {
        var pw = self.toWorld(ev.clientX, ev.clientY);
        var tgt = self.targetAt(self.placing, pw.x, pw.y, self.view.k * (ev.pointerType === 'mouse' ? 1 : 0.6));
        if (tgt && self.opts.onPlace) self.opts.onPlace(self.placing, tgt);
        else if (self.opts.onToast) self.opts.onToast('Tap a highlighted part, an inlet or outlet, or a pipe.');
      } else if (d.kind === 'pan' && !d.moved && !d.keepSel) {
        if (self.pending) { self.pending = null; self.render(); }
        self.select(null);
      }
    }
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);

    svg.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var r = svg.getBoundingClientRect();
      self.zoomBy(Math.exp(-ev.deltaY * 0.0015), ev.clientX - r.left, ev.clientY - r.top);
    }, { passive: false });
  };

  /* ---------- read-only picture of a design ---------- */
  // Draws a design the way the editor does, minus the grid, ports, pan and zoom, with
  // opts.text[id] under each part, opts.pipeText[id] beside each pipe and opts.mark[id]
  // highlighted. The picture is sized to its contents at opts.scale screen px per unit.
  function preview(svg, design, opts) {
    opts = opts || {};
    var ed = Object.create(Editor.prototype);
    ed.svg = svg; ed.opts = {}; ed.selected = null; ed.pending = null; ed.live = null;
    ed.readOnly = true; ed.uid = opts.uid || 'pv-'; ed.view = { x: 0, y: 0, k: 1 };
    svg.innerHTML = '';
    svg.classList.add('preview');
    ed.world = el('g', { class: 'world' }, svg);
    ed.gPipes = el('g', null, ed.world);
    ed.gLeads = el('g', { class: 'leads' }, ed.world);
    ed.gComps = el('g', null, ed.world);
    ed.design = design;
    ed.render();
    var mark = opts.mark || {}, text = opts.text || {}, pipeText = opts.pipeText || {};
    var xs = [], ys = [], boxes = [];
    // pipe runs and instrument bubbles are obstacles for part labels
    design.pipes.forEach(function (p) {
      var q = ed.pipePath(p).slice(1).split(' L').map(function (s) { var a = s.split(','); return { x: +a[0], y: +a[1] }; });
      for (var i = 1; i < q.length; i++) boxes.push({ x0: Math.min(q[i - 1].x, q[i].x) - 3, x1: Math.max(q[i - 1].x, q[i].x) + 3, y0: Math.min(q[i - 1].y, q[i].y) - 3, y1: Math.max(q[i - 1].y, q[i].y) + 3, pipe: true });
    });
    design.components.forEach(function (c) { if (Comp.isSensor(c.type)) boxes.push({ x0: c.x - 17, x1: c.x + 17, y0: c.y - 17, y1: c.y + 17 }); });
    design.components.slice().sort(function (a, b) { return a.x - b.x; }).forEach(function (c) {
      var P = ed.parts.comps[c.id], def = Comp.CATALOG[c.type];
      if (!P) return;
      if (text[c.id]) P.val.textContent = text[c.id];
      if (mark[c.id]) P.g.classList.add('changed');
      var sensor = Comp.isSensor(c.type), turned = Math.abs(Math.round(Math.sin((c.rot || 0) * Math.PI / 180)));
      var hh = (turned ? def.w : def.h) / 2, hw = (turned ? def.h : def.w) / 2;
      var lw = sensor ? 0 : Math.max(text[c.id] ? text[c.id].length : 0, ed.displayName(c).length) * 4.9;
      var lh = text[c.id] ? 40 : 22;
      if (!sensor) {
        // Labels go under a part unless a pipe leaves it downward or they would run into
        // a neighbour's label; then they go above it.
        var down = Object.keys(def.ports).some(function (pn) { return ed.portUsed(c.id, pn) && Comp.portDir(c, pn).y > 0.5; });
        var box = { x0: c.x - lw, x1: c.x + lw, y0: c.y + hh + 4, y1: c.y + hh + 4 + lh };
        var hit = function (b) { return boxes.some(function (o) { var g = o.pipe ? 0 : 6; return b.x0 < o.x1 + g && b.x1 > o.x0 - g && b.y0 < o.y1 && b.y1 > o.y0; }); };
        var lab = P.g.querySelector('.comp-label');
        if (down || hit(box)) {
          box = { x0: box.x0, x1: box.x1, y0: c.y - hh - 6 - lh, y1: c.y - hh - 6 };
          if (text[c.id]) { lab.setAttribute('y', -hh - 27); P.val.setAttribute('y', -hh - 9); }
          else lab.setAttribute('y', -hh - 9);
        } else {
          lab.setAttribute('y', hh + 19); P.val.setAttribute('y', hh + 37);
        }
        boxes.push(box);
        xs.push(box.x0 - 4, box.x1 + 4); ys.push(box.y0 - 2, box.y1 + 4);
      }
      xs.push(c.x - hw - 4, c.x + hw + 4); ys.push(c.y - hh - 6, c.y + hh + 6);
    });
    design.pipes.forEach(function (p) {
      var P = ed.parts.pipes[p.id], pts = ed.pipePath(p).slice(1).split(' L').map(function (q) { var a = q.split(','); return { x: +a[0], y: +a[1] }; });
      if (!P || pts.length < 2) return;
      pts.forEach(function (q) { xs.push(q.x); ys.push(q.y); });
      if (mark[p.id]) P.g.classList.add('changed');
      if (!pipeText[p.id]) return;
      // label the longest straight run, just above it (or to its right if vertical)
      var best = 0, bi = 1;
      for (var i = 1; i < pts.length; i++) { var len = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); if (len > best) { best = len; bi = i; } }
      var a = pts[bi - 1], b = pts[bi], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, vert = Math.abs(a.x - b.x) < 1;
      var t = el('text', { x: vert ? mx + 10 : mx, y: vert ? my + 4 : my - 12, class: 'pipe-note' }, P.g);
      if (vert) t.style.textAnchor = 'start';
      t.textContent = pipeText[p.id];
      var hw = pipeText[p.id].length * 4.2;
      xs.push(vert ? mx + 10 + 2 * hw : mx - hw, vert ? mx : mx + hw); ys.push(my - 26);
    });
    if (!xs.length) return;
    var x0 = Math.min.apply(null, xs) - 8, x1 = Math.max.apply(null, xs) + 8, y0 = Math.min.apply(null, ys) - 6, y1 = Math.max.apply(null, ys) + 4;
    var k = opts.scale || 0.66;
    svg.setAttribute('viewBox', [x0, y0, x1 - x0, y1 - y0].map(function (v) { return v.toFixed(0); }).join(' '));
    svg.setAttribute('width', Math.round((x1 - x0) * k));
    svg.setAttribute('height', Math.round((y1 - y0) * k));
  }

  root.GSEditor = { Editor: Editor, symbolInto: symbolInto, el: el, preview: preview };
})(this);
