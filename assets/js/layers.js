// @license magnet:?xt=urn:btih:0b31508aeb0634b347b8270c7bee4d411b5d4109&dn=agpl-3.0.txt AGPL-3.0-or-later
/* What we do, as a stack of layers: the activities on top, the products by
   industry below them, your data at the heart, and the tools at the bottom,
   moving along the front of their layer. Hovering or focusing anything lights
   what it works with and draws a vertical stream from each down (or, for
   the tools, up) to your data, through the planes between; dots ride the
   streams. The readout says what it is and where it leads. When the slide
   comes into view the deck's swarm forms the planes first (outline(), form()).

   Desktop (wider than 960 px): an isometric stack in a 1200 x 827 box, the
   chips placed by percentages. Narrower: the same layers, stacked flat.

   CarinoLayers.render(root, data) draws it (again, after a language switch):
     data.services  [{ id, name, sub, href, mark, caption, action }]
     data.families  [{ name, items: [{ id, name, href, mark, soon, caption, action }] }]
     data.tools     [{ id, name, href, mark, caption }]
     data.pairs     [['consult', 'topo'], ...]   what works with what
     data.noData    ids that do not touch your data (no stream to the heart)
     data.text      { idle, open, soon, pause, play }
     data.newTab    (href) => true for another site
   With reduced motion nothing moves until the visitor presses Play. */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var still = function () { return matchMedia('(prefers-reduced-motion: reduce)').matches; };
  var clamp = function (x, lo, hi) { return Math.min(hi, Math.max(lo, x)); };
  var smooth = function (v) { var t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var GOLD = '#eab308', HOT = '#fde047';

  // The stack: four planes, each a rhombus seen from above.
  var YS = [192, 340, 479, 620], RADIUS = 576, DEPTH = 181, M = DEPTH / RADIUS, H = 827;

  var S = null;            // everything about the drawing on the page
  var wired = false;

  function render(root, data) {
    var q = function (sel) { return root.querySelector(sel); };
    var keep = S ? { paused: S.paused, current: null } : { paused: still(), current: null };
    if (S && S.timer) cancelAnimationFrame(S.timer);
    S = {
      root: root, data: data, nodes: new Map(), info: new Map(), graph: new Map(),
      stage: q('.ww-stage'), planes: q('.ww-planes'), art: q('.ww-silicon'), links: q('.ww-links'),
      acts: q('.ww-acts'), products: q('.ww-products'), core: q('.ww-core'), toolsSec: q('.ww-tools'),
      alist: q('.ww-alist'), plist: q('.ww-plist'), row: q('.ww-gliders'),
      caption: q('.ww-caption'), action: q('.ww-action'), pause: q('.ww-pause'),
      toolIds: [], slots: [], deck: [], families: [],
      paused: keep.paused, current: null, timer: 0, lastTick: null, elapsed: 0, threads: [],
      compact: false, split: false, runWidth: 0, travelMs: 13800, clearTimer: 0
    };
    data.pairs.forEach(function (p) {
      [[p[0], p[1]], [p[1], p[0]]].forEach(function (uv) {
        if (!S.graph.has(uv[0])) S.graph.set(uv[0], []);
        S.graph.get(uv[0]).push(uv[1]);
      });
    });
    S.noData = new Set(data.noData);
    S.alist.replaceChildren(); S.plist.replaceChildren(); S.row.replaceChildren();

    // the activities, along the front of the top plane
    data.services.forEach(function (s, i) {
      var a = add(S.alist, s, 'activity'), n = data.services.length;
      var x = n > 1 ? -302 + i * 604 / (n - 1) : 0;
      place(a, x, 280 - Math.abs(x) * 0.295);
    });
    // the products, an industry to a section of the second plane's rim, each as wide as its products need
    // Each product takes room by the length of its name, so long ones never touch their neighbours.
    var room = function (it) { return 0.6 + it.name.length / 12; };
    var famRoom = function (f) { return f.items.reduce(function (t, it) { return t + room(it); }, 0.6); };
    var lo = -519, hi = 533, gap = 6, weight = data.families.reduce(function (t, f) { return t + famRoom(f); }, 0);
    var at = lo, span = hi - lo - gap * (data.families.length - 1);
    data.families.forEach(function (f, i) {
      var w = span * famRoom(f) / weight, edge = [at, at + w], mid = at + w / 2, unit = w / famRoom(f), cursor = edge[0] + unit * 0.3;
      at += w + gap;
      var zone = document.createElement('div'), name = document.createElement('h4');
      zone.className = 'ww-zone'; zone.setAttribute('role', 'group'); zone.setAttribute('aria-label', f.name);
      name.textContent = f.name;
      zone.append(name);
      S.plist.append(zone);
      f.items.forEach(function (it, j) {
        var a = add(zone, it, 'product'), x = cursor + unit * room(it) / 2;
        cursor += unit * room(it);
        place(a, x, 459 - Math.abs(x) * 0.314 + (Math.abs(x) > 420 ? 16 : 0));
      });
      place(name, mid, 534 - Math.abs(mid) * M);
      name.style.setProperty('--a', -Math.sign(mid) * Math.atan(M) + 'rad');
      S.families.push({ edge: edge, label: mid, space: f.name.length * 4.4 + 12 });
    });
    // the tools, waiting for a place on the track
    data.tools.forEach(function (t) { add(S.row, t, 'tool').hidden = true; S.toolIds.push(t.id); });
    for (var k = 0; k < 4; k++) S.slots.push({ index: k, id: null, phase: (k + 0.5) / 4 });
    S.slots.forEach(function (slot) { assign(slot, nextTool()); });

    if (!wired) wire();
    S.pause.textContent = S.paused ? data.text.play : data.text.pause;
    measureTrack();
    build();
    show(null);
  }

  /* ── the chips ── */
  function add(parent, it, kind) {
    var a = document.createElement('a');
    a.className = kind; a.dataset.id = it.id; a.dataset.name = it.name;
    if (!it.soon) { a.href = it.href; if (S.data.newTab(it.href)) { a.target = '_blank'; a.rel = 'noopener'; } }
    else { a.tabIndex = 0; a.classList.add('pending'); a.title = S.data.text.soon; }
    a.style.setProperty('--i', 'url("' + it.mark + '")');
    a.innerHTML = kind === 'tool' ? '<i></i>' + esc(it.name)
      : '<i></i>' + (kind === 'activity' ? '<div>' : '') + '<b>' + esc(it.name) + '</b><span>' + esc(it.sub || (it.soon ? S.data.text.soon : '')) + '</span>' + (kind === 'activity' ? '</div>' : '');
    parent.append(a);
    S.nodes.set(it.id, a); S.info.set(it.id, it);
    a.addEventListener('pointerenter', function (e) { clearTimeout(S.clearTimer); if (e.pointerType === 'mouse') show(it.id); });
    a.addEventListener('focus', function () { clearTimeout(S.clearTimer); show(it.id); });
    // a first tap on a touch screen explains; the second one follows the link
    a.addEventListener('pointerdown', function (e) { a.preview = e.pointerType !== 'mouse' && S.current !== it.id; });
    a.addEventListener('click', function (e) { if (a.preview) { e.preventDefault(); a.preview = false; show(it.id); } });
    a.addEventListener('pointerleave', function (e) {
      if (e.pointerType !== 'mouse') return;
      if (kind === 'tool' && S.current === it.id && !a.matches(':focus-visible')) show(null); else deferClear();
    });
    a.addEventListener('blur', deferClear);
    return a;
  }
  function place(a, x, y) { a.style.setProperty('--x', 50 + x / 12 + '%'); a.style.setProperty('--y', y / H * 100 + '%'); }

  /* ── the tools' track ── */
  function measureTrack() {
    S.compact = innerWidth <= 960;
    S.runWidth = S.compact ? S.row.clientWidth : 0;
    S.split = innerWidth <= 703;
    S.travelMs = S.compact ? clamp(S.runWidth * 19, 8500, 13800) : 13800;
  }
  function progress(slot) { return S.split ? (2 * slot.phase + (slot.index < 2 ? 0.875 : 0.125)) % 1 : slot.phase; }
  // Every name crosses the whole front of the bottom plane, turning at its nose.
  function trajectory(p, lower) {
    if (S.compact) {
      var x = (p - 0.5) * S.runWidth, edge = S.runWidth / 2, bend = Math.min(edge * 0.36, 68), d = Math.abs(x);
      var projected = d < bend ? (d * d / bend + bend) / 2 : d, slope = 28 / (S.runWidth * 0.54);
      return { x: x, y: (lower ? 74 : 22) + (edge - projected) * slope, angle: Math.atan(-slope * clamp(x / bend, -1, 1)) };
    }
    var X = (p - 0.5) * 1044, D = Math.abs(X), nose = 82, turn = 336, tip = 490;
    var proj = D < nose ? (D * D / nose + nose) / 2 : D, t = clamp((D - turn) / (tip - turn), 0, 1);
    var inset = D < turn ? proj : turn + (tip - turn) * (t - t * t / 2);
    return { x: X, y: 764 - inset * M, angle: Math.atan(-M * clamp(X / nose, -1, 1) * (1 - t)) };
  }
  function nextTool() {
    if (!S.deck.length) {
      S.deck = S.toolIds.slice();
      for (var j = S.deck.length - 1; j > 0; j--) { var n = Math.floor(Math.random() * (j + 1)), x = S.deck[j]; S.deck[j] = S.deck[n]; S.deck[n] = x; }
    }
    var i = S.deck.findIndex(function (k) { return !S.slots.some(function (s) { return s.id === k; }); });
    if (i < 0) { S.deck = []; return nextTool(); }
    return S.deck.splice(i, 1)[0];
  }
  function assign(slot, id) { if (slot.id) S.nodes.get(slot.id).hidden = true; slot.id = id; S.nodes.get(id).hidden = false; }
  function relatedTools() {
    return S.current ? [S.current].concat(S.graph.get(S.current) || []).filter(function (k) { return S.toolIds.indexOf(k) >= 0; }) : [];
  }
  function toolHeld() { return S.toolIds.indexOf(S.current) >= 0; }
  function paintTools() {
    var unit = S.compact ? 'px' : 'cqw', scale = S.compact ? 1 : 1 / 12, fade = S.split ? 0.21 : S.compact ? 0.125 : 0.133, lit = relatedTools();
    S.slots.forEach(function (slot) {
      var a = S.nodes.get(slot.id), p = progress(slot), on = lit.indexOf(slot.id) >= 0;
      var at = toolHeld() && on && !a.matches(':hover') ? clamp(p, S.split ? 0.21 : 0.112, S.split ? 0.79 : 0.888) : p;
      var pt = trajectory(at, S.split && slot.index >= 2), alpha = smooth(Math.min(at, 1 - at) / fade);
      slot.point = { x: pt.x, y: pt.y, angle: pt.angle, alpha: alpha };
      a.style.transform = 'translate3d(' + (pt.x * scale) + unit + ',' + (pt.y * scale) + unit + ',0) translate(-50%,-50%) rotate(' + pt.angle + 'rad)';
      a.style.opacity = alpha;
      a.style.pointerEvents = alpha > 0.77 ? 'auto' : 'none';
      a.style.zIndex = on ? '1' : '0';
    });
  }
  function frame(now) {
    S.timer = 0;
    if (S.paused || document.hidden || !S.root.isConnected) return;
    var dt = S.lastTick === null ? 0 : Math.min(now - S.lastTick, 500);
    S.lastTick = now; S.elapsed += dt;
    if (!toolHeld()) {
      var keep = relatedTools();
      S.slots.forEach(function (slot) {
        var before = progress(slot);
        slot.phase = (slot.phase + dt / (S.split ? 2 * S.travelMs : S.travelMs)) % 1;
        // a tool that belongs to what is lit keeps its place when it wraps
        if (progress(slot) < before && keep.indexOf(slot.id) < 0) assign(slot, nextTool());
      });
      paintTools();
    }
    updateThreads();
    S.timer = requestAnimationFrame(frame);
  }
  function syncTools() {
    if (S.timer) cancelAnimationFrame(S.timer);
    S.timer = 0; S.lastTick = null;
    paintTools();
    if (!S.paused && !document.hidden) S.timer = requestAnimationFrame(frame);
  }
  // Bring what is lit onto the track, swapping out whatever sits nearest the middle.
  function reveal(ids) {
    var needed = ids.filter(function (id) { return S.toolIds.indexOf(id) >= 0; });
    var spare = S.slots.filter(function (s) { return needed.indexOf(s.id) < 0; }).sort(function (a, b) { return Math.abs(progress(a) - 0.5) - Math.abs(progress(b) - 0.5); });
    var safe = S.split ? 0.2 : 0.12, inFrame = function (s) { return Math.abs(progress(s) - 0.5) <= 0.5 - safe; };
    needed.forEach(function (id) {
      var existing = S.slots.find(function (s) { return s.id === id; });
      if (existing) {
        if (inFrame(existing) || !spare.length || !inFrame(spare[0]) || S.nodes.get(id).matches(':hover,:focus')) return;
        var center = spare.shift(), x = existing.id; existing.id = center.id; center.id = x; spare.push(existing);
      } else if (spare.length) assign(spare.shift(), id);
    });
    syncTools();
  }

  /* ── the art ── */
  function el(root, tag, attrs) { var n = document.createElementNS(NS, tag); for (var k in attrs) n.setAttribute(k, attrs[k]); root.append(n); return n; }
  function path(g, d, stroke, fill, width, more) { var a = { d: d, stroke: stroke, fill: fill, 'stroke-width': width || 1 }; for (var k in more || {}) a[k] = more[k]; return el(g, 'path', a); }
  // The deck's kind of drawing: everything is made of chunky round dots on a grid.
  function dot(g, x, y, r, fill, opacity) { return el(g, 'circle', { cx: +x.toFixed(1), cy: +y.toFixed(1), r: r, fill: fill, opacity: opacity }); }
  // the rims' and the C's dots, as fractions of the drawing, for the deck's swarm to form before this takes over
  function mark(x, y) { if (S.outline) S.outline.push([x / S.vw, y / S.vh]); }
  // tone: [r, fill, opacity], or a function of the point giving one (so a row can fade with depth)
  function dotLine(g, a, b, step, tone, skipFirst) {
    var n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (var i = skipFirst ? 1 : 0; i <= n; i++) {
      var x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n, t = typeof tone === 'function' ? tone([x, y]) : tone;
      dot(g, x, y, t[0], t[1], t[2]);
    }
  }
  function dotRing(g, pts, step, tone) {
    pts.forEach(function (p, i) { dotLine(g, p, pts[(i + 1) % pts.length], step, tone, true); });
  }
  // A plane: a near-black face that hides what is behind it, its rim a row of dots that grow and brighten from
  // the back corner to the front one, its thickness a dimmer row under the front edges, tied at the corners.
  function surface(back, front, product) {
    var g = el(S.planes, 'g', {}), thick = product ? 26 : 12, step = S.compact ? 7 : 8.4;
    var low = function (p) { return [p[0], p[1] + thick]; };
    var ys = back.map(function (p) { return p[1]; }), top = Math.min.apply(null, ys), bottom = Math.max.apply(null, ys);
    var depth = function (p) { return smooth((p[1] - top) / (bottom - top)); };
    var rim = function (p) { var d = depth(p); mark(p[0], p[1]); return [1.3 + 1.1 * d, d > 0.5 ? GOLD : '#d4a32c', 0.42 + 0.56 * d]; };
    var face = 'M' + back.join('L') + 'Z', side = 'M' + front.join('L') + 'L' + front.slice().reverse().map(low).join('L') + 'Z';
    path(g, side, 'none', '#050504', 0);
    path(g, face, 'none', '#0c0c0b', 0);
    dotRing(g, back, step, rim);
    for (var i = 0; i < front.length - 1; i++) dotLine(g, low(front[i]), low(front[i + 1]), step, [1.6, '#a3812f', 0.55], true);
    front.forEach(function (p) { dotLine(g, p, low(p), thick / Math.max(1, Math.round(thick / 6)), [1.4, '#a3812f', 0.55], true); });
    return g;
  }
  // The industries are engraved along the products plane's thickness, a notch between them.
  function markZones(g) {
    var point = function (x, dy) { return [600 + x, 534 - Math.abs(x) * M + (dy || 0)]; };
    S.families.forEach(function (f) {
      var line = function (a, b) {
        if (b - a < 4) return;
        if (a < 0 && b > 0) { dotLine(g, point(a), point(0, -2), 6.5, [1.5, HOT, 0.9]); dotLine(g, point(0, -2), point(b), 6.5, [1.5, HOT, 0.9], true); }
        else dotLine(g, point(a), point(b), 6.5, [1.5, HOT, 0.9]);
      };
      line(f.edge[0], f.label - f.space); line(f.label + f.space, f.edge[1]);
      f.edge.forEach(function (x) { dotLine(g, point(x, -5), point(x, 5), 5, [1.5, HOT, 1]); });
    });
  }
  function diamond(i) {
    var y = YS[i], p = [[600, y - DEPTH], [600 + RADIUS, y], [600, y + DEPTH], [600 - RADIUS, y]];
    var g = surface(p, p.slice(1), i === 1);
    if (i === 1) markZones(g);
    if (i === 0) {
      // the golden C, lying on the top plane
      for (var j = 0; j < 6; j++) {
        var r = 38 + j * 4.6, n = Math.round(4.7 * r / 5.2);
        for (var k = 0; k <= n; k++) {
          var t = (45 + 270 * k / n) * Math.PI / 180;
          el(g, 'ellipse', { cx: 600 + r * Math.cos(t), cy: 84 + r * Math.sin(t) * 0.51, rx: 2, ry: 1.17, fill: j < 2 ? GOLD : HOT });
          mark(600 + r * Math.cos(t), 84 + r * Math.sin(t) * 0.51);
        }
      }
    }
  }
  function build() {
    if (!S) return;
    measureTrack();
    paintTools();
    var box = S.stage.getBoundingClientRect();
    S.planes.replaceChildren();
    S.outline = [];
    if (!S.compact) {
      S.vw = 1200; S.vh = H;
      S.art.setAttribute('viewBox', '0 0 1200 ' + H);
      for (var i = 3; i >= 0; i--) diamond(i);
    } else {
      var w = box.width;
      S.vw = w; S.vh = box.height;
      S.art.setAttribute('viewBox', '0 0 ' + w + ' ' + box.height);
      [S.acts, S.products, S.core, S.toolsSec].forEach(function (sec) {
        var r = sec.getBoundingClientRect(), y = r.y - box.y, b = r.bottom - box.y;
        var p = [[w * 0.5, y - 12], [w * 0.94, y + 14], [w * 0.99, b - 17], [w * 0.5, b + 11], [w * 0.01, b - 17], [w * 0.06, y + 14]];
        surface(p, p.slice(2, 5));
      });
    }
    draw();
  }

  /* ── the streams between what is lit ── */
  // Where a plane's front edge is, below x (x from the middle of the 1200 box).
  function front(k, x) { return YS[k] + (RADIUS - Math.abs(x)) * M + (k === 1 ? 26 : 12); }
  // A stream: one vertical row of beads from what is lit (from) to your data (to). Where it runs inside a
  // plane it is faint (seen through the plane); between the planes it shines; where it goes through a plane there is a
  // ring, and where it reaches your data a landing that pulses. Dots ride it, to your data and back.
  function stream(vias) {
    var g = el(S.links, 'g', {}), th = { g: g, vias: [], dots: [] };
    // The deck's kind of dots: chunky round ones on a grid, no outline. A round-capped stroke dashed almost to
    // nothing draws a row of them; bright between the planes, smaller and faint inside them.
    var dots = function (r, step, extra) { return Object.assign({ 'stroke-dasharray': '0.1 ' + step, 'stroke-linecap': 'round', 'stroke-width': 2 * r }, extra || {}); };
    th.under = path(g, 'M0,0', '#b8933f', 'none', 0, dots(1.5, 6, { opacity: 0.45 }));
    th.glow = path(g, 'M0,0', GOLD, 'none', 9, { opacity: 0.12, 'stroke-linecap': 'round' });
    th.casing = path(g, 'M0,0', 'none', 'none', 0);
    th.core = path(g, 'M0,0', HOT, 'none', 0, dots(2.2, 6.2));
    // a ring of dots where the stream goes through a plane
    var ring = function (root, rx, r, step, extra) { return el(root, 'ellipse', Object.assign({ rx: rx, ry: rx * M, fill: 'none', stroke: HOT }, dots(r, step, extra))); };
    for (var j = 0; j < vias; j++) th.vias.push(ring(g, 12, 1.8, 6.4, { opacity: 0.9 }));
    // the landing on your data: a dot at the centre, a ring of dots round it, and one that spreads out
    th.land = el(g, 'g', {});
    ring(th.land, 18, 1.9, 7.2, { stroke: '#e3b43a', opacity: 0.85 });
    el(th.land, 'circle', { r: 3, fill: HOT });
    if (!S.paused) {
      var pulse = ring(th.land, 6, 1.6, 5, {});
      [['rx', '6;30'], ['ry', 6 * M + ';' + 30 * M], ['opacity', '.95;0']].forEach(function (v) {
        el(pulse, 'animate', { attributeName: v[0], values: v[1], dur: '1.9s', repeatCount: 'indefinite' });
      });
    }
    // two dots to your data, one back; each a head and a short tail
    for (var c = 0; c < 3; c++) for (var k = 0; k < 3; k++) {
      th.dots.push(el(g, 'circle', { r: [3.4, 2.7, 2][k], fill: c < 2 ? (k ? GOLD : HOT) : '#fff2bc', opacity: 0 }));
    }
    S.threads.push(th);
    return th;
  }
  // geo: { x, from, to, hidden: [[y, y]], vias: [y] }, all in the drawing's units
  function paint(th, geo) {
    th.geo = geo;
    var lo = Math.min(geo.from, geo.to), hi = Math.max(geo.from, geo.to), cut = geo.hidden.slice().sort(function (a, b) { return a[0] - b[0]; });
    var seen = [], under = [], at = lo, line = function (a, b) { return 'M' + [geo.x, +a.toFixed(1)] + ' V' + (+b.toFixed(1)); };
    cut.forEach(function (h) {
      var a = Math.max(h[0], at), b = Math.min(h[1], hi);
      if (b <= a) return;
      if (a > at) seen.push(line(at, a));
      under.push(line(a, b)); at = b;
    });
    if (hi > at) seen.push(line(at, hi));
    var d = seen.join(' ') || 'M0,0';
    th.glow.setAttribute('d', d); th.casing.setAttribute('d', d); th.core.setAttribute('d', d);
    th.under.setAttribute('d', under.join(' ') || 'M0,0');
    th.vias.forEach(function (v, j) { v.setAttribute('cx', geo.x); v.setAttribute('cy', geo.vias[j]); });
    th.land.setAttribute('transform', 'translate(' + geo.x + ',' + geo.to + ')');
  }
  function inside(geo, y) { return geo.hidden.some(function (h) { return y > h[0] && y < h[1]; }); }
  // A tool's stream follows it along the track, straight up to your data.
  function connectTool(id, metrics) {
    var slot = S.slots.find(function (s) { return s.id === id; });
    if (!slot) return;
    var th = stream(0);
    th.slot = slot; th.metrics = metrics; th.height = S.nodes.get(id).offsetHeight / (2 * metrics.scale) + 2;
  }
  function toolGeo(th) {
    var p = th.slot.point, m = th.metrics, x = m.center + p.x, from = m.bar + p.y - th.height;
    if (S.compact) return { x: x, from: from, to: m.base, hidden: [], vias: [] };
    var to = p.y - (YS[3] - YS[2]);
    return { x: x, from: from, to: to, hidden: [[to, Math.min(from, front(2, p.x))]], vias: [] };
  }
  function updateThreads() {
    var speed = S.compact ? 0.06 : 0.085;
    S.threads.forEach(function (th) {
      if (th.slot) {
        var p = th.slot.point;
        if (!p) return;
        th.g.setAttribute('opacity', p.alpha);
        if (p.alpha < 0.004) return;
        var geo = toolGeo(th);
        th.g.style.display = Math.abs(geo.from - geo.to) < 4 ? 'none' : '';
        paint(th, geo);
      }
      var g = th.geo;
      if (!g) return;
      var length = Math.abs(g.to - g.from), dir = g.to > g.from ? 1 : -1;
      th.dots.forEach(function (dot, n) {
        var c = Math.floor(n / 3), k = n % 3;
        if (S.paused || length < 8) { dot.setAttribute('opacity', 0); return; }
        var t = ((S.elapsed * speed / length + [0, 0.5, 0.27][c]) % 1), back = c === 2;
        var y = back ? g.to - dir * (t * length - k * 6.2) : g.from + dir * (t * length - k * 6.2);
        var edge = smooth(Math.min(t, 1 - t) / 0.08);
        dot.setAttribute('cx', g.x); dot.setAttribute('cy', y);
        dot.setAttribute('opacity', (inside(g, y) ? 0.35 : 1) * edge * (1 - k * 0.25));
      });
    });
  }
  function draw() {
    S.threads = []; S.links.replaceChildren();
    var chosen = S.current ? [S.current].concat(S.graph.get(S.current) || []) : [];
    var visible = chosen.filter(function (k) { return S.nodes.has(k) && !S.noData.has(k) && !S.noData.has(S.current); });
    if (!visible.length) return;
    var rect = S.stage.getBoundingClientRect(), s = rect.width / 1200;
    if (S.compact) {
      S.links.setAttribute('viewBox', '0 0 ' + rect.width + ' ' + rect.height);
      var opts = { center: rect.width / 2, bar: S.row.getBoundingClientRect().top - rect.top, base: S.core.getBoundingClientRect().bottom - rect.top - 7, scale: 1 };
      visible.forEach(function (id) { if (S.toolIds.indexOf(id) >= 0) connectTool(id, opts); });
      updateThreads(); return;
    }
    S.links.setAttribute('viewBox', '0 0 1200 ' + H);
    var pos = function (e) { var r = e.getBoundingClientRect(); return { x: (r.x + r.width * 0.5 - rect.left) / s - 600, y: (r.y + r.height * 0.5 - rect.top) / s, h: r.height / s, w: r.width / s }; };
    // Each one straight down to your data, through every plane between.
    visible.forEach(function (id) {
      var a = S.nodes.get(id), r = pos(a);
      if (a.classList.contains('tool')) { connectTool(id, { center: 600, base: 0, bar: 0, scale: s }); return; }
      var layer = a.classList.contains('activity') ? 0 : 1, from = r.y + r.h / 2 + (a.classList.contains('pending') ? 13 : 0);
      var to = r.y + (YS[2] - YS[layer]), hidden = [], vias = [];
      if (to - from <= 4) return;
      for (var k = layer; k < 2; k++) {
        var surf = r.y + (YS[k] - YS[layer]);
        if (k > layer) vias.push(surf);
        hidden.push([Math.max(from, surf), Math.min(front(k, r.x), to)]);
      }
      paint(stream(vias.length), { x: 600 + r.x, from: from, to: to, hidden: hidden, vias: vias });
    });
    updateThreads();
  }

  /* ── what is lit ── */
  function show(id) {
    if (!S) return;
    S.current = id;
    var ids = id ? S.graph.get(id) || [] : [], el2 = id ? S.nodes.get(id) : null, it = id ? S.info.get(id) : null;
    if (id) reveal([id].concat(ids));
    S.nodes.forEach(function (a, k) { a.classList.toggle('origin', k === id); a.classList.toggle('related', ids.indexOf(k) >= 0); });
    S.caption.textContent = it ? it.caption || '' : S.data.text.idle;
    var act = S.action;
    if (!el2) { act.textContent = ''; act.removeAttribute('href'); }
    else if (el2.getAttribute('href')) {
      act.textContent = (it.action || S.data.text.open + ' ' + it.name) + (S.data.newTab(it.href) ? ' ↗' : ' →');
      act.href = it.href;
      if (S.data.newTab(it.href)) { act.target = '_blank'; act.rel = 'noopener'; } else { act.removeAttribute('target'); }
    } else { act.textContent = S.data.text.soon; act.removeAttribute('href'); }
    draw();
  }
  function deferClear() {
    clearTimeout(S.clearTimer);
    S.clearTimer = setTimeout(function () { if (!S.root.contains(document.activeElement) || !document.activeElement.matches('.ww a:focus-visible')) show(null); }, 850);
  }
  function wire() {
    wired = true;
    var root = S.root;
    S.pause.addEventListener('click', function () { S.paused = !S.paused; S.pause.textContent = S.paused ? S.data.text.play : S.data.text.pause; syncTools(); build(); });
    root.querySelector('.ww-readout').addEventListener('pointerenter', function () { clearTimeout(S.clearTimer); });
    root.querySelector('.ww-readout').addEventListener('pointerleave', deferClear);
    // Escape clears the light wherever focus is (hovering does not move it), and only when something is lit.
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S && S.current) show(null); });
    root.addEventListener('pointerdown', function (e) { if (!e.target.closest('a,button')) show(null); });
    document.addEventListener('visibilitychange', function () { if (S) syncTools(); });
    if ('ResizeObserver' in window) new ResizeObserver(function () { build(); }).observe(S.stage);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(build);
    // Only spend frames while the section is on screen.
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) {
      if (es[0].isIntersecting) syncTools(); else if (S.timer) { cancelAnimationFrame(S.timer); S.timer = 0; }
    }).observe(S.stage);
    syncTools();
  }

  // The deck's swarm forms the drawing when the slide comes into view: while it flies in, this drawing waits
  // unseen (.forming), then fades in as the swarm fades out. form() is called by the deck; it says how long.
  var formTimer = 0;
  function form(ms) {
    if (!S) return;
    clearTimeout(formTimer);
    S.root.classList.add('forming');
    formTimer = setTimeout(function () { S.root.classList.remove('forming'); }, ms);
  }
  window.CarinoLayers = { render: render, show: function (id) { show(id); }, outline: function () { return S ? S.outline : []; }, form: form };
})();
// @license-end
