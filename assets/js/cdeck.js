// @license magnet:?xt=urn:btih:0b31508aeb0634b347b8270c7bee4d411b5d4109&dn=agpl-3.0.txt AGPL-3.0-or-later
/* The deck's dots: one swarm of golden dots that leads the visitor down the
   page. It starts as the hero's C and, on each slide, re-forms into that
   slide's picture: files on a device, a network behind one gate, open code,
   a model at home, the Products levels with dots going up, down and out.
   The Why slide names its principle in data-scene, which the page changes.

   Each slide says what it wants with data-dots="<scene>"; a scene drawn in a
   box marks that box with .sl-stage (480 × 300 units, fitted and centred).
   The Why slide can also draw its principle "the usual way" (usualWay(true)):
   the same dots, the way most software does it; the page times the two. Dots follow their box as it scrolls, so the picture travels with
   its slide. With reduced motion the dots jump and the flows stand still.

   CDeck.mount(canvas, { t }) starts it, t translating the labels; it
   returns { usualWay, refresh }. */
(function () {
  'use strict';
  var N = 560, TAU = Math.PI * 2;
  var COL = { g: [234, 179, 8], h: [253, 224, 71], r: [239, 68, 68], d: [120, 98, 30], m: [70, 70, 70], w: [232, 232, 232] };
  var still = function () { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; };
  var rnd = function (a, b) { return a + Math.random() * (b - a); };
  var t = function (s) { return s; };                              // the page's translator, given to mount()
  // The Products slide draws its levels where there is room for them (the page hides them on phones).
  var ringsOn = function (slide) { var r = slide.querySelector('.rings'); return !!(r && r.offsetWidth && r.dataset.geom); };
  var isUsual = function () { return document.documentElement.classList.contains('usual-way'); };

  /* ── shapes, in stage units ── */
  function line(x1, y1, x2, y2, step) {
    var n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / step)), P = [];
    for (var i = 0; i <= n; i++) P.push([x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n]);
    return P;
  }
  function rectO(x, y, w, h, step) {
    return [].concat(line(x, y, x + w, y, step), line(x + w, y, x + w, y + h, step).slice(1),
      line(x + w, y + h, x, y + h, step).slice(1), line(x, y + h, x, y, step).slice(1, -1));
  }
  function rectF(x, y, w, h, step) {
    var P = [];
    for (var a = x; a <= x + w + 0.01; a += step) for (var b = y; b <= y + h + 0.01; b += step) P.push([a, b]);
    return P;
  }
  function disc(cx, cy, r, step) {
    var P = [];
    for (var a = -r; a <= r; a += step) for (var b = -r; b <= r; b += step) if (a * a + b * b <= r * r) P.push([cx + a, cy + b]);
    return P;
  }
  function arc(cx, cy, r, a0, a1, step) {
    var n = Math.max(2, Math.round(Math.abs(a1 - a0) * Math.PI / 180 * r / step)), P = [];
    for (var i = 0; i <= n; i++) { var a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; P.push([cx + r * Math.cos(a), cy - r * Math.sin(a)]); }
    return P;
  }
  // The mark: a ring open on the right (38° to 322° on the logo), in rows.
  function cRing(cx, cy, R, a0, a1, rows, step) {
    var P = [];
    for (var i = 0; i < rows; i++) P = P.concat(arc(cx, cy, R * (0.6 + 0.4 * i / (rows - 1)), a0, a1, step));
    return P;
  }
  // Paths a flowing dot rides along, t from 0 to 1.
  var seg = function (x1, y1, x2, y2) { return function (t) { return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]; }; };
  var bez = function (a, b, c, d) {
    return function (t) {
      var u = 1 - t;
      return [u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
        u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]];
    };
  };
  var loop = function (cx, cy, r) { return function (t) { return [cx + r * Math.cos(t * TAU), cy + r * Math.sin(t * TAU)]; }; };

  /* ── scenes: { dots: [[u, v, colour, size?]], flows: [[path, count, speed, colour]], labels: [[text, u, v, colour]] } ── */
  var BOTS = [[50, 52], [118, 34], [186, 66], [300, 40], [372, 62], [432, 36], [250, 84]];
  var NODES = [70, 140, 210, 270, 340, 410];
  var APPS = [44, 120, 196, 272];
  function pts(list, c, s) { return list.map(function (p) { return [p[0], p[1], c, s]; }); }

  var SCENES = {
    files: function (usual) {
      // The device sits in the middle, and moves aside for the server.
      var o = usual ? 0 : 120, d = pts(rectO(20 + o, 50, 200, 200, 10), 'd'), f = [], L = [[t('Your device'), 120 + o, 36, 'm']], fl = [];
      [50, 98, 146].forEach(function (x, i) {
        f = f.concat(usual ? pts(rectO(x, 95, 34, 44, 6), 'g') : pts(rectF(x + o, 95, 34, 44, 6), 'g'));
        if (usual) {
          f = f.concat(pts(rectF(300 + i * 44, 150, 28, 36, 6), 'r'));
          fl.push([bez([x + 17, 95], [x + 40, -10], [300 + i * 44 - 30, 20], [314 + i * 44, 150]), 14, 0.32, 'r']);
        }
      });
      if (usual) { d = d.concat(pts(rectO(280, 50, 180, 200, 10), 'm')); L.push([t('Someone else’s server'), 370, 36, 'r']); }
      else { d = d.concat(pts(arc(235, 205, 18, 0, 360, 6), 'g')); fl.push([loop(235, 205, 18), 8, 0.25, 'h']); L.push([t('Processed here'), 235, 242, 'g']); }
      return { dots: d.concat(f), flows: fl, labels: L };
    },

    intranet: function (usual) {
      var d = pts(rectO(20, 185, 440, 95, 10), 'd'), fl = [];
      NODES.forEach(function (x) { d = d.concat(pts(disc(x, 228, 10, 5), 'g')); });
      BOTS.forEach(function (b) { d = d.concat(pts(disc(b[0], usual ? b[1] + 40 : b[1], 4, 4), 'r', 1.2)); });
      if (usual) NODES.forEach(function (x, i) { var b = BOTS[i]; fl.push([seg(b[0], b[1] + 40, x, 216), 8, 0.45, 'r']); });
      else {
        d = d.concat(pts(line(30, 165, 450, 165, 6), 'g'), pts(rectF(228, 152, 24, 22, 5), 'h'));
        NODES.forEach(function (x) { fl.push([seg(x, 216, 240, 178), 5, 0.3, 'g']); });
        fl.push([seg(240, 152, 240, 92), 6, 0.3, 'h']);
      }
      return { dots: d, flows: fl, labels: [[t('Internet'), 240, 18, 'm'], [t('Your network'), 240, 296, 'm']].concat(usual ? [] : [[t('One gate'), 300, 152, 'g']]) };
    },

    source: function (usual) {
      if (usual) {
        return { dots: pts(rectF(140, 50, 200, 170, 10), 'm').concat(pts(arc(240, 128, 16, 0, 180, 5), 'g'), pts(rectO(222, 128, 36, 28, 5), 'g')),
          flows: [], labels: [[t('Closed code'), 240, 36, 'm'], [t('Only the vendor can fix it'), 240, 252, 'r']] };
      }
      var d = pts(rectO(140, 50, 200, 170, 9), 'd');
      [[165, 80, 265], [165, 102, 300], [185, 124, 270], [185, 146, 295], [165, 168, 230], [165, 190, 275]]
        .forEach(function (l) { d = d.concat(pts(line(l[0], l[1], l[2], l[1], 7), 'g')); });
      return { dots: d, flows: [[seg(140, 100, 40, 100), 6, 0.35, 'h'], [seg(340, 100, 440, 100), 6, 0.35, 'h'], [seg(240, 220, 240, 282), 5, 0.35, 'h']],
        labels: [[t('Read it'), 70, 88, 'g'], [t('Change it'), 410, 88, 'g'], [t('Keep it'), 290, 276, 'g']] };
    },

    ai: function (usual) {
      var d = pts(rectO(20, 110, 330, 170, 10), 'd'), fl = [], L = [[t('Your network'), 185, 98, 'm']];
      APPS.forEach(function (x) { d = d.concat(pts(rectO(x, 135, 56, 34, 6), 'g')); });
      if (usual) {
        d = d.concat(pts(rectO(370, 20, 100, 70, 8), 'r'));
        APPS.forEach(function (x) { fl.push([bez([x + 28, 135], [x + 28, 60], [330, 55], [370, 55]), 10, 0.4, 'r']); });
        L.push([t('AI service'), 420, 108, 'r']);
      } else {
        d = d.concat(pts(disc(185, 228, 18, 5), 'h'));
        fl.push([seg(148, 169, 180, 210), 6, 0.3, 'g']);
        L.push([t('On your own computer'), 185, 266, 'g']);
      }
      return { dots: d, flows: fl, labels: L };
    },

    // The C, small and open wide, a few dots leaving through the gap.
    door: function () {
      var fl = [];
      for (var i = 0; i < 4; i++) fl.push([bez([250, 150], [330, 150 + (i - 1.5) * 10], [400, 150 + (i - 1.5) * 40], [480, 150 + (i - 1.5) * 60]), 4, 0.22, 'h']);
      return { dots: pts(cRing(200, 150, 128, 72, 288, 3, 20), 'g', 1.3), flows: fl, labels: [] };
    },
  };

  function mount(canvas, opts) {
    if (opts && opts.t) t = opts.t;
    var cx = canvas.getContext('2d'), W = 0, H = 0, DPR = 1, active = null, key = '', t0 = performance.now();
    var P = [];
    for (var i = 0; i < N; i++) P.push({ x: rnd(0, innerWidth), y: rnd(0, innerHeight), c: COL.g.slice(), a: 0, s: 1, k: rnd(0.07, 0.13), T: null });
    var labels = [], labelA = 0, floater = null;   // floater: the page's DATA, floating with its circle

    function size() {
      DPR = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
      canvas.width = W * DPR; canvas.height = H * DPR; cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    // Where a box's units land on the screen this frame.
    function fit(el) {
      var r = el.getBoundingClientRect(), s = Math.min(r.width / 480, r.height / 300);
      return { x: r.left + (r.width - 480 * s) / 2, y: r.top + (r.height - 300 * s) / 2, s: s };
    }

    // Every dot gets a place in the new scene; spare dots fade out on a shape.
    function assign(targets) {
      for (var i = targets.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), x = targets[i]; targets[i] = targets[j]; targets[j] = x; }
      P.forEach(function (p, i) {
        var T = targets[i];
        p.T = T || (targets.length ? Object.assign({}, targets[i % targets.length], { a: 0 }) : { el: null, u: p.x, v: p.y, a: 0, c: COL.g, s: 1 });
      });
    }

    function build(slide) {
      var scene = slide.dataset.scene || slide.dataset.dots, T = [];
      labels = [];
      if (floater) floater.style.transform = '';
      floater = null;
      if (scene === 'hero') {
        var hc = document.getElementById('cdots');
        // The hero's own canvas draws the C there; these dots wait on it, unseen.
        cRing(0.5, 0.5, 0.42, 38, 322, 5, 0.02).forEach(function (p) { T.push({ el: hc, norm: true, u: p[0], v: p[1], c: COL.g, a: 0, s: 1 }); });
      } else if (scene === 'products' && ringsOn(slide)) {
        // The levels: the products' dotted gold line and the tools' white dashed one (the activities' solid
        // line is the page's SVG); your data below them, a circle of dots; streams of dots rising from it to
        // every level and coming back down; dots running along the levels, and leaving by the open side.
        var box = slide.querySelector('.rings'), G = JSON.parse(box.dataset.geom);
        var X0 = G.x[0], X1 = G.x[1], Y = G.y, R = G.data[0], CX = (X0 + X1) / 2, at = function (x, y) { return [x / G.w, y / G.h]; };
        floater = box.querySelector('.rings-core');
        var nd = Math.round((X1 - X0) / 13);
        for (var i = 0; i <= nd; i++) { var q = at(X0 + (X1 - X0) * i / nd, Y[1]); T.push({ el: box, norm: true, u: q[0], v: q[1], c: COL.g, a: 1, s: 1.5 }); }
        for (var x = X0; x + 16 <= X1; x += 27) for (var d = 0; d <= 16; d += 2.5) { var q = at(x + d, Y[2]); T.push({ el: box, norm: true, u: q[0], v: q[1], c: COL.w, a: 0.9, s: 0.75 }); }
        // Your data: three rings of dots turning, the middle one the other way, floating together.
        [[R, 7.5, 1, COL.h, 1, 0.012], [R - 10, 8, -1, COL.g, 0.9, 0.016], [R - 20, 11, 1, COL.d, 0.8, 0.006]].forEach(function (c) {
          var r = c[0], dir = c[2], n = Math.round(TAU * r / c[1]);
          var ring = function (k) { var a = TAU * k * dir; return at(CX + r * Math.cos(a), Y[3] - r * Math.sin(a)); };
          for (var i = 0; i < n; i++) T.push({ el: box, norm: true, path: ring, t0: i / n, sp: c[5], c: c[3], a: c[4], s: 0.85, f: 6 });
        });
        // A stream: a short trail of dots, brightest at its head.
        var trail = function (path, t0, sp, len) {
          for (var m = 0; m < len; m++) T.push({ el: box, norm: true, path: path, t0: (t0 - m * 0.014 + 2) % 1, sp: sp, c: COL.h, a: 1 - m * 0.75 / len, s: 1.35 - m * 0.7 / len });
        };
        // From the top of the circle, curving out to a level: to the tools' line, and between the industries
        // up through the products to the activities. Every other one runs down, back into your data.
        var rim = function (deg) { var q = deg * Math.PI / 180; return [CX + R * Math.cos(q), Y[3] - R * Math.sin(q)]; };
        var gap = function (i) { return X0 + (X1 - X0) * i / 3; };
        var streams = [
          [150, X0 + 40, Y[2]], [120, gap(1), Y[0]], [100, CX - 80, Y[2]], [80, CX + 80, Y[2]], [60, gap(2), Y[0]], [30, X1 - 40, Y[2]]
        ];
        streams.forEach(function (st, j) {
          var a = rim(st[0]), tx = st[1], ty = st[2], mid = Math.max(ty, Y[2]);
          var curve = bez(a, [a[0], a[1] - 70], [tx, mid + 70], [tx, mid]), share = (mid - ty) / ((a[1] - mid) * 1.3 + (mid - ty) || 1);
          var go = function (k) {
            var p = k < 1 - share ? curve(k / (1 - share)) : [tx, mid - (mid - ty) * (k - (1 - share)) / share];
            return at(p[0], p[1]);
          };
          var path = j % 2 ? function (k) { return go(1 - k); } : go;
          for (var i = 0; i < 2; i++) trail(path, i / 2 + j * 0.13, ty === Y[0] ? 0.075 : 0.11, 5);
        });
        // Dots running along each level, the way out.
        [Y[0], Y[1], Y[2]].forEach(function (y, j) {
          var along = function (k) { return at(X0 + (X1 - X0) * k, y); };
          for (var i = 0; i < 3; i++) trail(along, i / 3 + j * 0.17, 0.045 - j * 0.006, 3);
        });
        var out = function (k) { return at(X1 + 16 + 70 * k, G.h * 0.53); };
        for (var i = 0; i < 8; i++) T.push({ el: box, norm: true, path: out, t0: i / 8, sp: 0.3, c: COL.h, a: 1, s: 1.3 });
      } else if (scene === 'products') {
        // On phones, the list: a ring of dots round each product's mark.
        slide.querySelectorAll('.core-row .sw-glyph').forEach(function (g) {
          for (var i = 0; i < 22; i++) {
            var a = i / 22 * TAU;
            T.push({ el: g, norm: true, u: 0.5 + 0.78 * Math.cos(a), v: 0.5 + 0.78 * Math.sin(a), c: COL.g, a: 0.85, s: 0.75 });
          }
        });
        // and the C as a door, beside "Free to leave".
        var door = slide.querySelector('.sl-stage');
        if (door) {
          var D = SCENES.door();
          D.dots.forEach(function (p) { T.push({ el: door, u: p[0], v: p[1], c: COL[p[2]], a: 1, s: p[3] || 1 }); });
          D.flows.forEach(function (f) { for (var i = 0; i < f[1]; i++) T.push({ el: door, path: f[0], t0: i / f[1], sp: f[2], c: COL[f[3]], a: 1, s: 1.1 }); });
        }
      } else if (SCENES[scene]) {
        var stage = slide.querySelector('.sl-stage'), S = SCENES[scene](isUsual() && slide.dataset.dots === 'why');
        S.dots.forEach(function (p) { T.push({ el: stage, u: p[0], v: p[1], c: COL[p[2]], a: 1, s: p[3] || 1 }); });
        (S.flows || []).forEach(function (f) {
          for (var i = 0; i < f[1]; i++) T.push({ el: stage, path: f[0], t0: i / f[1], sp: f[2], c: COL[f[3]], a: 1, s: 1.25 });
        });
        labels = (S.labels || []).map(function (l) { return { el: stage, text: l[0], u: l[1], v: l[2], c: COL[l[3]] }; });
        labelA = 0;
      }
      assign(T);
      canvas.classList.toggle('on', scene !== 'hero' && scene !== 'none');
    }

    function pick() {
      var mid = (H + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 60)) / 2, best = null;
      document.querySelectorAll('.slide[data-dots]').forEach(function (s) {
        var r = s.getBoundingClientRect(); if (r.top <= mid && r.bottom > mid) best = s;
      });
      return best;
    }
    function refresh(force) {
      var s = pick(); if (!s) return;
      var k = s.id + ':' + (s.dataset.scene || '') + (isUsual() ? ':u' : ':c'), moved = s !== active;
      if (k === key && !force) return;
      if (moved && active) active.classList.remove('lit');
      active = s; key = k; s.classList.add('lit'); build(s);
      // Only a new slide is news: a redraw of the same one (a principle, the usual way) is not.
      if (moved) document.dispatchEvent(new CustomEvent('carino:slide', { detail: s.id }));
    }

    function frame(now) {
      var t = (now - t0) / 1000, jump = still(), boxes = new Map();
      cx.clearRect(0, 0, W, H);
      P.forEach(function (p) {
        var T = p.T, x, y, s = 1;
        if (!T) return;
        if (T.el) {
          var b = boxes.get(T.el);
          if (!b) {
            if (T.norm || T.px) { var r = T.el.getBoundingClientRect(); b = { x: r.left, y: r.top, w: r.width, h: r.height, s: 1 }; }
            else b = fit(T.el);
            boxes.set(T.el, b);
          }
          var u = T.u, v = T.v;
          if (T.path) { var q = T.path(jump ? T.t0 : (T.t0 + t * T.sp) % 1); u = q[0]; v = q[1]; }
          // f: it floats, up and down with the data circle on the page (same period as its CSS, 6 s)
          if (T.f && !jump) v += Math.sin(t * TAU / 6) * T.f / 660;
          if (T.norm) { x = b.x + u * b.w; y = b.y + v * b.h; }
          else if (T.px) { x = b.x + u; y = b.y + v; }
          else { x = b.x + u * b.s; y = b.y + v * b.s; s = b.s; }
        } else { x = T.u; y = T.v; }
        var k = jump ? 1 : p.k;
        p.x += (x - p.x) * k; p.y += (y - p.y) * k; p.a += (T.a - p.a) * k;
        for (var c = 0; c < 3; c++) p.c[c] += (T.c[c] - p.c[c]) * k;
        p.s += ((T.s || 1) * Math.max(1.1, Math.min(2.4, 1.9 * s)) - p.s) * k;
        if (p.a < 0.02) return;
        cx.globalAlpha = p.a; cx.fillStyle = 'rgb(' + (p.c[0] | 0) + ',' + (p.c[1] | 0) + ',' + (p.c[2] | 0) + ')';
        cx.beginPath(); cx.arc(p.x, p.y, p.s, 0, TAU); cx.fill();
      });
      // The page's DATA floats with its circle of dots.
      if (floater) { var fb = floater.parentNode.getBoundingClientRect(); floater.style.transform = jump ? '' : 'translateY(' + (Math.sin(t * TAU / 6) * 6 / 660 * fb.height).toFixed(2) + 'px)'; }
      // The labels come in once the dots have mostly arrived.
      labelA = Math.min(1, labelA + (jump ? 1 : 0.03));
      labels.forEach(function (l) {
        var b = boxes.get(l.el) || fit(l.el);
        cx.globalAlpha = Math.max(0, labelA * 1.4 - 0.4); cx.fillStyle = 'rgb(' + l.c.join(',') + ')';
        cx.font = '600 ' + Math.max(9, Math.round(10.5 * b.s)) + 'px "IBM Plex Mono", ui-monospace, monospace';
        cx.textAlign = 'center'; cx.fillText(l.text.toUpperCase().split('').join(String.fromCharCode(8202)), b.x + l.u * b.s, b.y + l.v * b.s);
      });
      cx.globalAlpha = 1;
      requestAnimationFrame(frame);
    }

    // Which way the Why slide draws its principle: the usual one, or Carino's.
    // The page's class is the one record of it, so a way set before the dots started still counts.
    function usualWay(on) { document.documentElement.classList.toggle('usual-way', on); refresh(); }

    var queued = false;
    addEventListener('scroll', function () { if (!queued) { queued = true; requestAnimationFrame(function () { queued = false; refresh(); }); } }, { passive: true });
    addEventListener('resize', function () { size(); refresh(true); });
    size(); refresh(true); requestAnimationFrame(frame);
    return { usualWay: usualWay, refresh: refresh };
  }

  window.CDeck = { mount: mount };
})();
// @license-end
