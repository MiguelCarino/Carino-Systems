// @license magnet:?xt=urn:btih:0b31508aeb0634b347b8270c7bee4d411b5d4109&dn=agpl-3.0.txt AGPL-3.0-or-later
/* What we do, as a stack of layers: the activities on top, the products by
   industry below them, your data at the heart, and the tools at the bottom,
   moving along the front of their layer. Hovering or focusing anything lights
   what it works with and draws the streams between them; the readout says what
   it is and where it leads. Dots run between the layers.

   Desktop (wider than 960 px): an isometric stack in a 1200 x 895 box, the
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
  var YS = [192, 340, 479, 688], RADIUS = 576, DEPTH = 181, M = DEPTH / RADIUS;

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
  function place(a, x, y) { a.style.setProperty('--x', 50 + x / 12 + '%'); a.style.setProperty('--y', y / 8.95 + '%'); }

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
    return { x: X, y: 814 - inset * M, angle: Math.atan(-M * clamp(X / nose, -1, 1) * (1 - t)) };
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
  function poly(c, k) {
    k = k || 0.038;
    var blend = function (a, b) { return a.map(function (n, i) { return n * (1 - k) + b[i] * k; }); };
    return c.map(function (v, i) { var l = blend(v, c[(i + c.length - 1) % c.length]), r = blend(v, c[(i + 1) % c.length]); return (i ? 'L' : 'M') + l + 'Q' + v + ' ' + r; }).join('') + 'Z';
  }
  // A plane: its top face, and the thickness of its front edges.
  function surface(back, front, product) {
    var g = el(S.planes, 'g', {}), top = poly(back), right = front[0], tip = front[1], left = front[2], k = 0.038;
    var lerp = function (a, b, t) { return a.map(function (n, i) { return n + (b[i] - n) * t; }); };
    var low = function (p) { return [p[0], p[1] + (product ? 26 : 12)]; };
    var cap = function (a, b) { return lerp(a, lerp(tip, b, 0.5), k * 0.5); };
    var pts = [cap(right, back.length === 4 ? back[0] : back[1]), lerp(right, tip, k * 0.5), lerp(right, tip, k), lerp(tip, right, k), tip, lerp(tip, left, k), lerp(left, tip, k), lerp(left, tip, k * 0.5), cap(left, back.length === 4 ? back[0] : back[5])];
    var rim = function (p) { return p[0] + 'Q' + p[1] + ' ' + p[2] + 'L' + p[3] + 'Q' + p[4] + ' ' + p[5] + 'L' + p[6] + 'Q' + p[7] + ' ' + p[8]; };
    var side = 'M' + rim(pts) + 'L' + rim(pts.slice().reverse().map(low)) + 'Z';
    path(g, side, 'none', '#000', 1, { filter: 'url(#wwGlow)', transform: 'translate(0,10)' });
    path(g, side, '#615b4f', product ? '#252220' : 'url(#wwEdge)', 1);
    path(g, top, 'url(#wwRim)', 'url(#wwSurface)', 1.15);
    return g;
  }
  // The industries are engraved along the products plane's rim, with a notch between them.
  function markZones(g) {
    var point = function (x, dy) { return [600 + x, 534 - Math.abs(x) * M + (dy || 0)]; };
    S.families.forEach(function (f) {
      var line = function (a, b) { if (b - a < 4) return; var mid = a < 0 && b > 0 ? ' L' + point(0, -2) : ''; path(g, 'M' + point(a) + mid + ' L' + point(b), '#a68a49', 'none', 1.1); };
      line(f.edge[0], f.label - f.space); line(f.label + f.space, f.edge[1]);
      f.edge.forEach(function (x) { path(g, 'M' + point(x, -3) + 'L' + point(x, 3), '#dcba60', 'none', 1.4); });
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
        }
      }
    }
  }
  // A column of dots between two planes, with three brighter ones travelling it.
  function particles(root, x, top, bottom, offset, hot) {
    var dist = bottom - top;
    if (dist < 6) return;
    var spacing = hot ? 9 : 10, count = Math.max(1, Math.round(dist / spacing)), step = dist / count;
    for (var j = 0; j < count; j++) el(root, 'circle', { cx: x, cy: top + (j + 0.5) * step, r: hot ? 1.45 : 1.15, fill: GOLD, opacity: hot ? 0.72 : 0.47 });
    if (S.paused) return;
    var delay = (offset * 0.371) % 1, duration = 1.65 + dist / 125, down = offset % 2 === 0;
    for (j = 0; j < 3; j++) {
      var n = el(root, 'circle', { cx: x, cy: down ? top : bottom, r: [2.35, 1.75, 1.25][j], fill: j ? GOLD : HOT, opacity: 0 });
      var props = { dur: duration + 's', begin: -(duration * delay - j * 0.075 + duration) + 's', repeatCount: 'indefinite' };
      el(n, 'animate', Object.assign({ attributeName: 'cy', from: down ? top : bottom, to: down ? bottom : top }, props));
      el(n, 'animate', Object.assign({ attributeName: 'opacity', values: '0;1;1;0', keyTimes: '0;.12;.88;1' }, props));
    }
  }
  function gaps(i) {
    var g = el(S.planes, 'g', { class: 'ww-gap', 'data-gap': i });
    [-1, 1].forEach(function (side) {
      for (var j = 0; j < 5; j++) {
        var x = 450 + j * 21, dy = (RADIUS - x) * M;
        particles(g, 600 + x * side, YS[i] + dy + (i === 1 ? 29 : 14), YS[i + 1] - dy - 3, i * 5 + j + (side > 0 ? 1 : 0));
      }
    });
  }
  function build() {
    if (!S) return;
    measureTrack();
    paintTools();
    var box = S.stage.getBoundingClientRect();
    S.planes.replaceChildren();
    if (!S.compact) {
      S.art.setAttribute('viewBox', '0 0 1200 895');
      for (var i = 3; i >= 0; i--) { diamond(i); if (i > 0) gaps(i - 1); }
    } else {
      var w = box.width, last = 0;
      S.art.setAttribute('viewBox', '0 0 ' + w + ' ' + box.height);
      [S.acts, S.products, S.core, S.toolsSec].forEach(function (sec, i) {
        var r = sec.getBoundingClientRect(), y = r.y - box.y, b = r.bottom - box.y;
        var p = [[w * 0.5, y - 12], [w * 0.94, y + 14], [w * 0.99, b - 17], [w * 0.5, b + 11], [w * 0.01, b - 17], [w * 0.06, y + 14]];
        surface(p, p.slice(2, 5));
        if (i) {
          var g = el(S.planes, 'g', { class: 'ww-gap', 'data-gap': i - 1 });
          [0.11, 0.15, 0.85, 0.89].forEach(function (x) { particles(g, x * w, last + 4, y + 7, Math.round(x * 100) + i + (x === 0.15 || x === 0.89 ? 1 : 0)); });
        }
        last = b;
      });
    }
    draw();
  }

  /* ── the streams between what is lit ── */
  function trace(d) {
    var dotted = { 'stroke-dasharray': '0.1 6', 'stroke-linecap': 'round' };
    path(S.links, d, '#563000', 'none', 3.25, Object.assign({ opacity: 0.55 }, dotted));
    path(S.links, d, HOT, 'none', 1.95, dotted);
    if (S.paused) return;
    [0, 1].forEach(function (dir) {
      for (var j = 0; j < 3; j++) {
        var dot = el(S.links, 'circle', { r: 3.1 - 0.6 * j, stroke: '#6b4204', 'stroke-width': 1, opacity: 1 - j * 0.2, fill: dir ? '#fff2bc' : GOLD });
        var mo = el(dot, 'animateMotion', { path: d, dur: '2.8s', repeatCount: 'indefinite', keyPoints: dir ? '1;0' : '0;1', keyTimes: '0;1', calcMode: 'linear', begin: 'indefinite' });
        if (mo.beginElementAt) mo.beginElementAt(-0.65 + j * 0.065);
      }
    });
  }
  // A tool's stream follows it along the track; both sides blend through the turn.
  function connectTool(id, metrics) {
    var slot = S.slots.find(function (s) { return s.id === id; });
    if (!slot) return;
    var height = S.nodes.get(id).offsetHeight / (2 * metrics.scale) + 2;
    [-1, 1].forEach(function (sign) {
      var g = el(S.links, 'g', { opacity: 0 }), dots = [];
      var stroke = path(g, 'M0,0', HOT, 'none', S.compact ? 1.6 : 2.15, { 'stroke-dasharray': S.compact ? '0.1 4.4' : '0.1 6', 'stroke-linecap': 'round' });
      for (var j = 0; j < 6; j++) {
        var k = j % 3;
        dots.push(el(g, 'circle', { r: (S.compact ? 0.78 : 1) * (3.25 - 0.66 * k), fill: j < 3 ? '#fff5bb' : GOLD, stroke: '#84500b', 'stroke-width': 0.7, opacity: 1 - 0.21 * k }));
      }
      S.threads.push({ slot: slot, sign: sign, g: g, stroke: stroke, dots: dots, center: metrics.center, base: metrics.base, bar: metrics.bar, height: height });
    });
  }
  function updateThreads() {
    S.threads.forEach(function (th) {
      var p = th.slot.point;
      if (!p) return;
      var weight = smooth(0.5 + th.sign * p.x / (S.compact ? 75 : 160)), opacity = weight * p.alpha;
      th.g.setAttribute('opacity', opacity);
      if (opacity < 0.004) return;
      var ex = th.center + p.x + Math.sin(p.angle) * th.height, ey = th.bar + p.y - Math.cos(p.angle) * th.height, distance = Math.abs(p.x), d;
      if (S.compact) {
        var start = th.center + th.sign * 48, lane = th.center + th.sign * Math.max(45, distance);
        d = 'M' + [start, th.base] + ' C' + [start, th.base + 31, lane, th.bar - 42, lane, th.bar - 4] + ' Q' + [lane, th.bar + 8, ex, ey];
      } else {
        var sx = th.center + th.sign * 137, ln = th.center + th.sign * Math.max(110, distance), shoulder = 658 - distance * M;
        var bend = 758 + (shoulder - 758) * smooth((distance - 84) / 104);
        d = 'M' + [sx, 590] + ' C' + [sx, 610, ln, shoulder - 46, ln, shoulder] + ' C' + [ln, bend, ln, Math.min(ey - 8, bend + 12), ex, ey];
      }
      th.stroke.setAttribute('d', d);
      var length = th.stroke.getTotalLength();
      for (var j = 0; j < 6; j++) {
        var t = ((S.elapsed / 2550 + 0.23 - (j % 3) * 0.023) % 1), pt = th.stroke.getPointAtLength((j < 3 ? t : 1 - t) * length);
        th.dots[j].setAttribute('cx', pt.x); th.dots[j].setAttribute('cy', pt.y);
      }
    });
  }
  function draw() {
    S.threads = []; S.links.replaceChildren();
    var chosen = S.current ? [S.current].concat(S.graph.get(S.current) || []) : [];
    var visible = chosen.filter(function (k) { return S.nodes.has(k) && !S.noData.has(k) && !S.noData.has(S.current); });
    var types = visible.map(function (id) { return S.nodes.get(id).classList; });
    S.root.querySelectorAll('.ww-gap').forEach(function (g) {
      var i = +g.dataset.gap;
      var related = types.some(function (c) { return i === 0 ? c.contains('activity') : i === 1 ? !c.contains('tool') : c.contains('tool'); });
      g.style.opacity = !S.current || related ? 1 : 0.13;
    });
    if (!visible.length) return;
    var rect = S.stage.getBoundingClientRect(), s = rect.width / 1200;
    if (S.compact) {
      S.links.setAttribute('viewBox', '0 0 ' + rect.width + ' ' + rect.height);
      var opts = { center: rect.width / 2, bar: S.row.getBoundingClientRect().top - rect.top, base: S.core.getBoundingClientRect().bottom - rect.top - 7, scale: 1 };
      visible.forEach(function (id) { if (S.toolIds.indexOf(id) >= 0) connectTool(id, opts); });
      updateThreads(); return;
    }
    S.links.setAttribute('viewBox', '0 0 1200 895');
    var pos = function (e) { var r = e.getBoundingClientRect(); return { x: (r.x + r.width * 0.5 - rect.left) / s - 600, y: (r.y + r.height * 0.5 - rect.top) / s, h: r.height / s, w: r.width / s }; };
    var prods = Array.prototype.map.call(S.plist.querySelectorAll('.product'), pos);
    var lanes = prods.slice(1).map(function (p, i) { return (prods[i].x + prods[i].w / 2 + p.x - p.w / 2) / 2; });
    visible.forEach(function (id) {
      var a = S.nodes.get(id), r = pos(a), side = r.x > 0 ? 1 : -1;
      if (a.classList.contains('tool')) { connectTool(id, { center: 600, base: 0, bar: 0, scale: s }); return; }
      var act = a.classList.contains('activity'), targetY = r.y + r.h / 2 + (a.classList.contains('pending') ? 13 : 0);
      var x = act && lanes.length ? lanes.slice().sort(function (p, q) { return Math.abs(p - r.x) - Math.abs(q - r.x); })[0] : r.x;
      if (Math.abs(x) < 42) x = side * 53;
      var y0 = 544 - Math.abs(x) * M, d = 'M' + [600 + side * 145, 579] + ' Q' + [600 + x, y0 + 40, 600 + x, y0];
      if (act) d += ' V' + (380 - Math.abs(x) * M);
      trace(d + ' L' + [600 + r.x, targetY]);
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

  window.CarinoLayers = { render: render, show: function (id) { show(id); } };
})();
// @license-end
