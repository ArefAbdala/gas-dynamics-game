/*
 * Links, files and results that leave the game:
 *   #mission=<id>              opens a mission (the study guide links to them this way)
 *   #mission=<id>&design=<b64> opens a mission with a shared design
 *   a .json design file        the same design, to keep or send
 *   a .csv of a test's results every instrument's reading at every sample, in psia, °R and scfm
 *   a progress code            the stars and the last mission, to carry to another device
 * A design that comes in from a link or a file is checked before it is used: only known part
 * types, only pipes between parts that exist, and only the parameters the inspector offers for
 * each part, numbers held to the inspector's own limits and choices to its own list.
 */
(function (root) {
  'use strict';

  var isNode = typeof module !== 'undefined' && module.exports;
  var Comp = isNode ? require('./components.js') : root.GSComponents;
  var Gs = isNode ? require('./gas.js') : root.GSGas;
  var Mi = isNode ? require('./missions.js') : root.GSMissions;

  var FORMAT = 'manifold-design', VERSION = 1;

  // UTF-8 safe, URL safe base64 (no padding), in a browser or in Node.
  function toB64(s) {
    var b = isNode ? Buffer.from(s, 'utf8').toString('base64') : btoa(unescape(encodeURIComponent(s)));
    return b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromB64(b) {
    b = String(b).replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    return isNode ? Buffer.from(b, 'base64').toString('utf8') : decodeURIComponent(escape(atob(b)));
  }

  // Only the parameters the inspector shows for this kind of part: a number within its min and max,
  // a choice from its own list, anything else dropped (the part then takes its default).
  function cleanParams(type, p) {
    var out = {};
    if (!p || typeof p !== 'object') return out;
    (Comp.paramList(type) || []).forEach(function (def) {
      var v = p[def.key];
      if (def.type === 'select') {
        if (def.options.some(function (o) { return o[0] === v; })) out[def.key] = v;
      } else if (typeof v === 'number' && isFinite(v)) {
        out[def.key] = Math.min(def.max, Math.max(def.min, v));
      } else if (typeof v === 'boolean') out[def.key] = v;
    });
    return out;
  }
  function str(v, max) { return typeof v === 'string' && v.length <= (max || 40) ? v : undefined; }
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }
  function port(a, ids) {
    if (!a || typeof a !== 'object' || !ids[a.c]) return null;
    var o = { c: a.c };
    if (str(a.p, 12)) o.p = a.p;
    return o;
  }

  // A design as the game uses it, or null when there is nothing usable in it.
  function sanitize(d) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.components) || !Array.isArray(d.pipes)) return null;
    Comp.orificesToMfg(d);   // an older file or link typed a C_d: to the nearest construction, once
    Comp.regulatorsToCv(d);  // an older one gave regulators x_T, droop and a rated flow: dropped, once
    // typed bores and Cv, from before parts came in stock sizes: kept here, moved to stock sizes when
    // a mission takes the design in (adopt). A reference to a mark we do not know is refused below.
    if (d.stock === undefined && d.components.every(function (c) { return c && typeof c === 'object'; }) &&
      d.pipes.every(function (p) { return p && typeof p === 'object'; })) Comp.toStock(d, false);
    var ids = {}, src = {}, out = { components: [], pipes: [] };
    // a file or link is only ever written by this version: psia / degR, inches and ft3, ft
    var MARK = { units: 'us', sizes: 'in-ft3', lengths: 'ft', orifices: 'mfg', regulators: 'cv', stock: 1 };
    for (var mk in MARK) { if (d[mk] !== undefined && d[mk] !== MARK[mk]) return null; out[mk] = MARK[mk]; }
    if (Gs.GAS_IDS.indexOf(d.gas) >= 0) out.gas = d.gas;
    if (typeof d.duration === 'number' && d.duration >= 1 && d.duration <= 36000) out.duration = d.duration;
    d.components.slice(0, 400).forEach(function (c) {
      if (!c || !str(c.id) || !str(c.type, 20) || !Comp.CATALOG[c.type] || ids[c.id]) return;
      var o = { id: c.id, type: c.type, x: num(c.x), y: num(c.y), rot: num(c.rot), params: cleanParams(c.type, c.params) };
      if (str(c.name, 60)) o.name = c.name;
      if (c.locked === true) o.locked = true;
      if (c.paid === true) o.paid = true;
      if (Array.isArray(c.editable)) o.editable = c.editable.filter(function (k) { return str(k, 20); });
      ids[c.id] = o; src[c.id] = c;
      out.components.push(o);
    });
    var pids = {};
    d.pipes.slice(0, 800).forEach(function (p) {
      if (!p || !str(p.id) || pids[p.id]) return;
      var a = port(p.a, ids), b = port(p.b, ids);
      if (!a || !b) return;
      var o = { id: p.id, a: a, b: b, params: cleanParams('pipe', p.params) };
      if (p.locked === true) o.locked = true;
      if (p.existing === true) o.existing = true;
      if (p.orig) o.orig = cleanParams('pipe', p.orig);
      if (Array.isArray(p.editable)) o.editable = p.editable.filter(function (k) { return str(k, 20); });
      pids[p.id] = true;
      out.pipes.push(o);
    });
    // an instrument names the part or pipe it sits on, which may come later in the lists
    out.components.forEach(function (o) {
      var at = src[o.id].at;
      if (!at || typeof at !== 'object') return;
      if (str(at.pipe) && pids[at.pipe]) o.at = { pipe: at.pipe };
      else { var a = port(at, ids); if (a) o.at = a; }
    });
    return out;
  }

  // The design to open for mission m from a shared one: the mission's own fixed parts, the shared
  // design's own parts and pipes, and the shared values of the fixed parts' editable settings
  // (an orifice size, a regulator set point). It is marked so its runs score but do not count.
  function adopt(m, shared) {
    var d = Mi.mergeDesign(m, shared);
    var byId = {};
    shared.components.concat(shared.pipes).forEach(function (x) { byId[x.id] = x; });
    d.components.concat(d.pipes).forEach(function (x) {
      var s = byId[x.id];
      if (!x.locked || !s || !Array.isArray(x.editable)) return;
      x.params = Object.assign({}, x.params);
      x.editable.forEach(function (k) { if (s.params && s.params[k] !== undefined) x.params[k] = s.params[k]; });
    });
    if (!m.sandbox) { // missions take stock sizes only, for the player's parts and the fixed parts' settings
      Comp.snapDesign(d);
      d.components.forEach(function (x) { if (x.locked && x.editable) Comp.snapParams(x.type, x.params); });
      d.pipes.forEach(function (x) { if (x.locked && x.editable) Comp.snapParams('pipe', x.params, x.sizes); });
    }
    if (m.test) d.test = JSON.parse(JSON.stringify(m.test));
    d.assisted = 'shared';
    return d;
  }

  // The envelope a link or a file carries: which mission, and the design.
  function pack(missionId, design) {
    var d = JSON.parse(JSON.stringify(design));
    delete d.assisted; delete d.test;
    return { format: FORMAT, version: VERSION, mission: missionId, design: d };
  }
  function unpack(o) {
    if (!o || typeof o !== 'object' || o.format !== FORMAT) return null;
    var d = sanitize(o.design);
    if (!d) return null;
    return { mission: str(o.mission) || null, design: d };
  }

  function exportJson(missionId, design) { return JSON.stringify(pack(missionId, design), null, 2) + '\n'; }
  function importJson(text) {
    try { return unpack(JSON.parse(text)); } catch (e) { return null; }
  }

  function hashFor(missionId, design) {
    var h = '#mission=' + encodeURIComponent(missionId);
    if (design) h += '&design=' + toB64(JSON.stringify(pack(missionId, design)));
    return h;
  }
  // { mission, design } from a location hash; either may be null.
  function parseHash(hash) {
    var out = { mission: null, design: null };
    String(hash || '').replace(/^#/, '').split('&').forEach(function (kv) {
      var i = kv.indexOf('='); if (i < 0) return;
      var k = kv.slice(0, i), v = kv.slice(i + 1);
      if (k === 'mission') { try { out.mission = decodeURIComponent(v); } catch (e) { /* bad escape */ } }
      if (k === 'design') {
        try { var u = unpack(JSON.parse(fromB64(v))); if (u) out.design = u.design; } catch (e) { /* not a design */ }
      }
    });
    return out;
  }

  // A test's results as CSV: one row per sample. columns = [{ label, unit, values }].
  function csvCell(s) { s = String(s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function resultsCsv(times, columns) {
    var head = ['t (s)'].concat(columns.map(function (c) { return c.label + ' (' + c.unit + ')'; }));
    var rows = [head.map(csvCell).join(',')];
    for (var i = 0; i < times.length; i++) {
      rows.push([+times[i].toFixed(3)].concat(columns.map(function (c) {
        var v = c.values[i]; return typeof v === 'number' && isFinite(v) ? +v.toPrecision(6) : '';
      })).join(','));
    }
    return rows.join('\n') + '\n';
  }

  /* ---------------- progress codes ----------------
   * A short code a student copies on one device and types on another, like MF1-33210000000-4-2R:
   *   MF1          the format (one character); 1 fixes the mission order below
   *   33210000000  stars (0 to 3) per mission, in that order
   *   4            the last mission open: 0 for none, 1, 2, ... for each mission in that order, then the free build (base 36)
   *   2R           a two character check (base 36), so a mistyped or swapped character is refused
   * The order is frozen per format. A new mission goes at the end of a new list (MF2), and the old
   * lists stay here so older codes still open. Missions a code does not know keep their stars.
   */
  var PROGRESS_ORDER = {
    1: ['first-flow', 'steady-feed', 'topping-off', 'pressurant', 'fail-safe', 'long-haul', 'h2-fuel',
      'code-line', 'pneumatic-test', 'purge-cart', 'strength-test']
  };
  var PROGRESS_LATEST = 1, B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
  function lastList(v) { return PROGRESS_ORDER[v].concat(['sandbox']); }
  function progressCheck(body) {
    var h = 0;
    for (var i = 0; i < body.length; i++) h = (h * 31 + body.charCodeAt(i)) % 1296;
    return B36[Math.floor(h / 36)] + B36[h % 36];
  }
  function clampStars(v) { return typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(3, Math.floor(v))) : 0; }

  // progress: { missionId: stars }; last: the id of the mission last open (or null)
  function progressCode(progress, last) {
    var v = PROGRESS_LATEST, order = PROGRESS_ORDER[v];
    var stars = order.map(function (id) { return String(clampStars(progress && progress[id])); }).join('');
    var li = lastList(v).indexOf(last);
    var body = 'mf' + v + '-' + stars + '-' + B36[li + 1];
    return (body + '-' + progressCheck(body)).toUpperCase();
  }
  // { stars: { id: n }, last: id or null }, or null when the code is not a whole, correct one.
  // Case, spaces and missing dashes do not matter.
  function parseProgressCode(text) {
    var s = String(text == null ? '' : text).toLowerCase().replace(/[\s-]+/g, '');
    var m = /^mf([1-9a-z])([0-3]+)([0-9a-z])([0-9a-z]{2})$/.exec(s);
    if (!m || !PROGRESS_ORDER[m[1]]) return null;
    var order = PROGRESS_ORDER[m[1]], last = lastList(m[1]);
    if (m[2].length !== order.length) return null;
    var body = 'mf' + m[1] + '-' + m[2] + '-' + m[3];
    if (progressCheck(body) !== m[4]) return null;
    var li = B36.indexOf(m[3]);
    if (li > last.length) return null;
    var stars = {};
    order.forEach(function (id, i) { stars[id] = +m[2][i]; });
    return { stars: stars, last: li ? last[li - 1] : null };
  }
  // The stars to keep after taking in a code: the better of the two for every mission, so a code
  // never takes a star away. Returns { progress, gained } where gained counts the new stars.
  function mergeProgress(current, incoming) {
    var out = {}, gained = 0, k;
    for (k in current) if (Object.prototype.hasOwnProperty.call(current, k)) out[k] = current[k];
    for (k in incoming) {
      if (!Object.prototype.hasOwnProperty.call(incoming, k)) continue;
      var have = clampStars(out[k]), got = clampStars(incoming[k]);
      if (got > have) { out[k] = got; gained += got - have; }
    }
    return { progress: out, gained: gained };
  }

  var api = { sanitize: sanitize, adopt: adopt, exportJson: exportJson, importJson: importJson, hashFor: hashFor, parseHash: parseHash,
    resultsCsv: resultsCsv, toB64: toB64, fromB64: fromB64,
    progressCode: progressCode, parseProgressCode: parseProgressCode, mergeProgress: mergeProgress, PROGRESS_ORDER: PROGRESS_ORDER };
  if (isNode) module.exports = api;
  else root.GSShare = api;
})(this);
