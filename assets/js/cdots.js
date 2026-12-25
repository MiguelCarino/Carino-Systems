// @license magnet:?xt=urn:btih:0b31508aeb0634b347b8270c7bee4d411b5d4109&dn=agpl-3.0.txt AGPL-3.0-or-later
/* The golden C, in dots: twenty-two ways to animate the mark, drawn on one
   canvas. Six are the mark's own; the others are themed (health, imaging,
   eye care, infrastructure, space, networking, graphics, bits, information,
   multimedia), each naming its theme in `industry`.

   CDots.mount(canvas, { style }) draws one; .set(style) switches. Every style
   draws the same C (the mark's ring, open on the right, from 38° to 322°) in
   Carino gold, in both themes, as the marks do. With reduced motion each one
   draws a single still frame. The loop stops while the canvas is off screen
   or the tab is hidden. */
(function () {
  'use strict';
  var GOLD = [234, 179, 8], HOT = [253, 224, 71];
  var A0 = 38 * Math.PI / 180, A1 = 322 * Math.PI / 180;           // the arc, open on the right
  var R_IN = 0.70, R_OUT = 1.18;                                   // the ring's inner and outer edge
  var TAU = Math.PI * 2;
  var rnd = function (a, b) { return a + Math.random() * (b - a); };
  var ease = function (t) { return 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3); };
  var inC = function (x, y) {
    var r = Math.hypot(x, y), a = Math.atan2(-y, x); if (a < 0) a += TAU;
    return r >= R_IN && r <= R_OUT && a >= A0 && a <= A1;
  };
  function dot(cx, x, y, r, c, a) {
    cx.globalAlpha = a; cx.fillStyle = 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
    cx.beginPath(); cx.arc(x, y, Math.max(0.3, r), 0, TAU); cx.fill();
  }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }

  // Points filling the ring: rings of dots, evenly spaced along each.
  function ringPoints(rows, gap) {
    var P = [];
    for (var i = 0; i < rows; i++) {
      var r = R_IN + (R_OUT - R_IN) * (i + 0.5) / rows, n = Math.floor((A1 - A0) * r / gap);
      for (var j = 0; j <= n; j++) P.push({ r: r, a: A0 + (A1 - A0) * j / n, row: i });
    }
    return P;
  }

  var STYLES = {
    // 1 — a tube bent into the C, turning slowly in 3D.
    tube: {
      label: 'Tube',
      init: function () {
        var P = [];
        for (var i = 0; i <= 64; i++) {
          var th = A0 + i * (A1 - A0) / 64;
          for (var j = 0; j < 16; j++) {
            var ph = j / 16 * TAU, r = 0.94 + 0.3 * Math.cos(ph);
            P.push([r * Math.cos(th), r * Math.sin(th), 0.3 * Math.sin(ph)]);
          }
        }
        return { P: P };
      },
      draw: function (cx, s, t, S) {
        var a = Math.sin(t / 5200) * 0.55 - 0.3, b = Math.cos(t / 7100) * 0.22 + 0.2;
        var ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        var pts = S.P.map(function (p) {
          var x1 = p[0] * ca + p[2] * sa, z1 = -p[0] * sa + p[2] * ca;
          return [x1, -(p[1] * cb - z1 * sb), p[1] * sb + z1 * cb];
        }).sort(function (p, q) { return p[2] - q[2]; });
        pts.forEach(function (p) {
          var k = 1 / (1 - p[2] * 0.18), d = (p[2] + 1.3) / 2.6;
          dot(cx, s.ox + p[0] * s.u * k, s.oy + p[1] * s.u * k, (1 + 2.2 * d) * s.px, GOLD, 0.25 + 0.75 * d);
        });
      }
    },
    // 2 — a cloud of dots that gathers into the C, breathes, and scatters again.
    assemble: {
      label: 'Gather',
      init: function () {
        var P = [], a, r;
        while (P.length < 760) {
          var x = rnd(-R_OUT, R_OUT), y = rnd(-R_OUT, R_OUT);
          if (!inC(x, y)) continue;
          a = rnd(0, TAU); r = 1.27 * Math.sqrt(Math.random());      // scattered in a disc inside the canvas, or its edge would cut the cloud
          P.push({ x: x, y: y, sx: r * Math.cos(a), sy: r * Math.sin(a), d: Math.random(), tw: rnd(0, TAU) });
        }
        return { P: P };
      },
      draw: function (cx, s, t, S) {
        var cyc = 9000, k = (t % cyc) / cyc;                       // gather 0–.25, hold .25–.85, scatter .85–1
        S.P.forEach(function (p) {
          var g = k < 0.85 ? ease((k - p.d * 0.12) / 0.16) : 1 - ease((k - 0.85 - p.d * 0.05) / 0.1);
          var br = 1 + 0.025 * Math.sin(t / 900);
          var x = (p.sx + (p.x * br - p.sx) * g), y = (p.sy + (p.y * br - p.sy) * g);
          var tw = 0.7 + 0.3 * Math.sin(t / 400 + p.tw);
          dot(cx, s.ox + x * s.u, s.oy + y * s.u, (1.1 + 1.3 * g) * s.px, GOLD, (0.25 + 0.75 * g) * tw);
        });
      }
    },
    // 3 — rings of dots that run along the C, each at its own speed and way.
    rings: {
      label: 'Rings',
      init: function () { return {}; },
      draw: function (cx, s, t) {
        var rows = 7;
        for (var i = 0; i < rows; i++) {
          var r = R_IN + (R_OUT - R_IN) * i / (rows - 1), gap = 0.085, n = Math.floor((A1 - A0) * r / gap);
          var off = ((t / 1000) * (0.12 + 0.05 * i) * (i % 2 ? 1 : -1)) % 1;
          for (var j = 0; j < n; j++) {
            var f = ((j / n + off) % 1 + 1) % 1, a = A0 + (A1 - A0) * f;
            var edge = Math.min(f, 1 - f) * 12;                  // dots fade at the C's two ends
            dot(cx, s.ox + r * Math.cos(a) * s.u, s.oy - r * Math.sin(a) * s.u, (1.4 + 0.5 * (i % 3)) * s.px, GOLD, Math.min(1, edge) * (0.45 + 0.08 * i));
          }
        }
      }
    },
    // 4 — the fleet's pulse: the C at rest, dim, and a gold light running along it.
    pulse: {
      label: 'Pulse',
      init: function () { return { P: ringPoints(6, 0.075) }; },
      draw: function (cx, s, t, S) {
        var head = ((t % 2400) / 2400) * 1.2 - 0.05;              // where the light is along the arc, 0–1
        S.P.forEach(function (p) {
          var f = (p.a - A0) / (A1 - A0), d = head - f;
          var glow = d >= 0 ? Math.exp(-d * 9) : Math.exp(d * 40);
          dot(cx, s.ox + p.r * Math.cos(p.a) * s.u, s.oy - p.r * Math.sin(p.a) * s.u, (1.3 + 1.8 * glow) * s.px, mix(GOLD, HOT, glow), 0.3 + 0.7 * glow);
        });
      }
    },
    // 5 — a halftone: a square grid of dots cut to the C, a wave running across it.
    halftone: {
      label: 'Halftone',
      init: function () {
        var P = [], g = 0.075;
        for (var x = -R_OUT; x <= R_OUT; x += g) for (var y = -R_OUT; y <= R_OUT; y += g) if (inC(x, y)) P.push([x, y]);
        return { P: P };
      },
      draw: function (cx, s, t, S) {
        S.P.forEach(function (p) {
          var w = 0.5 + 0.5 * Math.sin((p[0] * 2.2 + p[1] * 1.4) * 2.4 - t / 520);
          dot(cx, s.ox + p[0] * s.u, s.oy + p[1] * s.u, (0.6 + 2.6 * w) * s.px, mix(GOLD, HOT, w * 0.5), 0.35 + 0.65 * w);
        });
      }
    },
    // 6 — a stream: dots flow through the C from one end to the other, like data.
    flow: {
      label: 'Flow',
      init: function () {
        var P = [];
        for (var i = 0; i < 520; i++) P.push({ f: Math.random(), r: rnd(R_IN, R_OUT), v: rnd(0.05, 0.13), z: Math.random() });
        return { P: P };
      },
      draw: function (cx, s, t, S, dt) {
        S.P.forEach(function (p) {
          p.f += p.v * dt / 1000; if (p.f > 1) { p.f -= 1; p.r = rnd(R_IN, R_OUT); }
          var a = A0 + (A1 - A0) * p.f, edge = Math.min(1, Math.min(p.f, 1 - p.f) * 10);
          var wob = 0.02 * Math.sin(t / 300 + p.z * 20);
          dot(cx, s.ox + (p.r + wob) * Math.cos(a) * s.u, s.oy - (p.r + wob) * Math.sin(a) * s.u, (0.8 + 1.8 * p.z) * s.px, mix(GOLD, HOT, p.z * 0.6), edge * (0.3 + 0.7 * p.z));
        });
      }
    },
    /* The industries' Cs: one each for health, imaging, eye care and the network. */
    // 7 — Health: a heart monitor's trace, drawn along the C as the sweep passes and fading behind it.
    heartbeat: {
      label: 'Heartbeat', industry: 'health',
      init: function () { return { P: ringPoints(3, 0.12) }; },
      draw: function (cx, s, t, S) {
        var g = function (p, c, w, h) { return h * Math.exp(-Math.pow((p - c) / w, 2)); };
        var ecg = function (p) { return g(p, 0.15, 0.035, 0.12) + g(p, 0.31, 0.012, -0.2) + g(p, 0.34, 0.012, 1) + g(p, 0.37, 0.012, -0.38) + g(p, 0.6, 0.05, 0.28); };
        S.P.forEach(function (p) { dot(cx, s.ox + p.r * Math.cos(p.a) * s.u, s.oy - p.r * Math.sin(p.a) * s.u, 1.1 * s.px, GOLD, 0.16); });
        var head = ((t % 2800) / 2800) * 1.25 - 0.1, mid = (R_IN + R_OUT) / 2, n = 320;
        for (var i = 0; i <= n; i++) {
          var f = i / n, behind = head - f;
          if (behind < 0) continue;
          var glow = Math.exp(-behind * 4.5), a = A0 + (A1 - A0) * f, r = mid + 0.24 * ecg((f * 3.2) % 1);
          dot(cx, s.ox + r * Math.cos(a) * s.u, s.oy - r * Math.sin(a) * s.u, (1.2 + 1.6 * glow) * s.px, mix(GOLD, HOT, glow), 0.15 + 0.85 * glow);
        }
      }
    },
    // 8 — Imaging: a scan line sweeps the C, the dots it has passed lit like a slice.
    scan: {
      label: 'Scan', industry: 'imaging',
      init: function () {
        var P = [], g = 0.07;
        for (var x = -R_OUT; x <= R_OUT; x += g) for (var y = -R_OUT; y <= R_OUT; y += g) if (inC(x, y)) P.push([x, y, Math.random()]);
        return { P: P };
      },
      draw: function (cx, s, t, S) {
        var span = 2 * R_OUT + 0.6, yl = -R_OUT - 0.3 + span * ((t % 3400) / 3400);
        S.P.forEach(function (p) {
          var d = yl - p[1], lit = d >= 0 ? Math.max(0.22 + 0.2 * p[2], Math.exp(-d * 3.5)) : 0.18;
          dot(cx, s.ox + p[0] * s.u, s.oy + p[1] * s.u, (0.7 + 2 * lit) * s.px, mix(GOLD, HOT, Math.exp(-Math.abs(d) * 12)), lit);
        });
        for (var x = -R_OUT - 0.1; x <= R_OUT + 0.1; x += 0.035) dot(cx, s.ox + x * s.u, s.oy + yl * s.u, 1 * s.px, HOT, 0.55);
      }
    },
    // 9 — Eye care: the C as an iris, its fibres running out from a pupil that widens and narrows.
    iris: {
      label: 'Iris', industry: 'eye care',
      init: function () {
        var P = [], k = 0;
        for (var a = A0; a <= A1; a += 0.05, k++) for (var j = 0; j < 9; j++) P.push({ a: a + rnd(-0.012, 0.012), q: j / 8, h: (k * 7919 % 13) / 13 });
        return { P: P };
      },
      draw: function (cx, s, t, S) {
        var dil = 0.5 + 0.5 * Math.sin(t / 1700), ri = R_IN * (0.62 + 0.38 * dil);
        S.P.forEach(function (p) {
          var r = ri + p.q * (R_OUT - ri), ring = Math.exp(-Math.pow((p.q - 0.35) / 0.12, 2));
          dot(cx, s.ox + r * Math.cos(p.a) * s.u, s.oy - r * Math.sin(p.a) * s.u, (0.9 + 1.2 * ring + 0.5 * p.h) * s.px, mix(GOLD, HOT, ring), 0.3 + 0.45 * p.h + 0.25 * ring);
        });
        for (var i = 0; i < 7; i++) dot(cx, s.ox + (-0.3 + 0.03 * Math.cos(i)) * s.u, s.oy + (-0.32 + 0.03 * Math.sin(i)) * s.u, 2 * s.px, HOT, 0.75);   // the glint
      }
    },
    // 10 — Infrastructure: a network along the C, its nodes linked and packets moving between them.
    network: {
      label: 'Network', industry: 'infrastructure',
      init: function () {
        var N = [], L = [], mid = (R_IN + R_OUT) / 2;
        for (var i = 0; i < 14; i++) { var a = A0 + (A1 - A0) * i / 13, r = mid + (i % 2 ? 0.15 : -0.15); N.push([r * Math.cos(a), -r * Math.sin(a)]); }
        for (i = 0; i < 14; i++) { if (i + 1 < 14) L.push([i, i + 1, Math.random()]); if (i + 2 < 14) L.push([i, i + 2, Math.random()]); }
        return { N: N, L: L };
      },
      draw: function (cx, s, t, S) {
        S.L.forEach(function (l) {
          var A = S.N[l[0]], B = S.N[l[1]], len = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.max(3, Math.round(len / 0.045));
          for (var i = 1; i < n; i++) dot(cx, s.ox + (A[0] + (B[0] - A[0]) * i / n) * s.u, s.oy + (A[1] + (B[1] - A[1]) * i / n) * s.u, 0.9 * s.px, GOLD, 0.3);
          var k = (t / 1300 + l[2]) % 1;
          dot(cx, s.ox + (A[0] + (B[0] - A[0]) * k) * s.u, s.oy + (A[1] + (B[1] - A[1]) * k) * s.u, 2.4 * s.px, HOT, 0.95);
        });
        S.N.forEach(function (p, i) {
          var b = 0.5 + 0.5 * Math.sin(t / 500 + i);
          for (var j = 0; j < 10; j++) dot(cx, s.ox + (p[0] + 0.05 * Math.cos(j / 10 * TAU)) * s.u, s.oy + (p[1] + 0.05 * Math.sin(j / 10 * TAU)) * s.u, 1.3 * s.px, GOLD, 0.6 + 0.4 * b);
          dot(cx, s.ox + p[0] * s.u, s.oy + p[1] * s.u, (2 + 1.2 * b) * s.px, HOT, 0.9);
        });
      }
    },
    // 11 — Health: a double helix wound along the C, its rungs turning.
    dna: {
      label: 'DNA', industry: 'health',
      init: function () { return {}; },
      draw: function (cx, s, t) {
        var mid = (R_IN + R_OUT) / 2, n = 130;
        for (var i = 0; i <= n; i++) {
          var f = i / n, a = A0 + (A1 - A0) * f, ph = f * TAU * 5 + t / 650, sn = Math.sin(ph), z = Math.cos(ph);
          var edge = Math.min(1, Math.min(f, 1 - f) * 14), ca = Math.cos(a), sa = Math.sin(a);
          [[mid + 0.19 * sn, z], [mid - 0.19 * sn, -z]].forEach(function (q) {
            var d = (q[1] + 1) / 2;
            dot(cx, s.ox + q[0] * ca * s.u, s.oy - q[0] * sa * s.u, (1 + 1.8 * d) * s.px, mix(GOLD, HOT, d * 0.7), edge * (0.3 + 0.7 * d));
          });
          if (i % 4 === 0) for (var k = 1; k < 6; k++) {
            var r = mid - 0.19 * sn + 0.38 * sn * k / 6;
            dot(cx, s.ox + r * ca * s.u, s.oy - r * sa * s.u, 0.9 * s.px, GOLD, edge * 0.35);
          }
        }
      }
    },
    // 12 — Health: cells filling the C, each membrane breathing round its nucleus.
    cells: {
      label: 'Cells', industry: 'health',
      init: function () {
        var C = [], tries = 0;
        while (C.length < 40 && tries++ < 8000) {
          var x = rnd(-R_OUT, R_OUT), y = rnd(-R_OUT, R_OUT), r = rnd(0.06, 0.11);
          if (!inC(x, y) || Math.hypot(x, y) - r < R_IN - 0.02 || Math.hypot(x, y) + r > R_OUT + 0.04) continue;
          if (C.some(function (c) { return Math.hypot(c.x - x, c.y - y) < c.r + r + 0.015; })) continue;
          C.push({ x: x, y: y, r: r, ph: rnd(0, TAU) });
        }
        return { C: C };
      },
      draw: function (cx, s, t, S) {
        S.C.forEach(function (c) {
          var b = 1 + 0.08 * Math.sin(t / 700 + c.ph), x = c.x + 0.008 * Math.sin(t / 1900 + c.ph), y = c.y + 0.008 * Math.cos(t / 2300 + c.ph);
          for (var i = 0; i < 16; i++) { var a = i / 16 * TAU + t / 4000; dot(cx, s.ox + (x + c.r * b * Math.cos(a)) * s.u, s.oy + (y + c.r * b * Math.sin(a)) * s.u, 1.1 * s.px, GOLD, 0.75); }
          for (i = 0; i < 5; i++) { a = i / 5 * TAU + c.ph; dot(cx, s.ox + (x + 0.022 * Math.cos(a)) * s.u, s.oy + (y + 0.022 * Math.sin(a)) * s.u, 1.6 * s.px, HOT, 0.6 + 0.4 * (b - 0.92) / 0.16); }
        });
      }
    },
    // 13 — Space: the C as a set of orbits, planets travelling them round a small sun, stars about.
    orbit: {
      label: 'Orbit', industry: 'space',
      init: function () {
        var St = [], O = [];
        for (var i = 0; i < 90; i++) St.push([rnd(-1.35, 1.35), rnd(-1.35, 1.35), rnd(0, TAU)]);
        for (i = 0; i < 5; i++) O.push({ r: R_IN + (R_OUT - R_IN) * i / 4, p: Math.random(), v: 0.05 + 0.03 * (4 - i) + rnd(0, 0.02), z: 2.4 + 1.8 * Math.random() });
        return { St: St, O: O };
      },
      draw: function (cx, s, t, S) {
        S.St.forEach(function (q) { dot(cx, s.ox + q[0] * s.u, s.oy + q[1] * s.u, 0.7 * s.px, HOT, 0.12 + 0.18 * (0.5 + 0.5 * Math.sin(t / 600 + q[2]))); });
        S.O.forEach(function (o) {
          var n = Math.floor((A1 - A0) * o.r / 0.05);
          for (var j = 0; j <= n; j++) { var a = A0 + (A1 - A0) * j / n; dot(cx, s.ox + o.r * Math.cos(a) * s.u, s.oy - o.r * Math.sin(a) * s.u, 1.25 * s.px, GOLD, 0.55); }
          var f = (o.p + t * o.v / 1000) % 1, a2 = A0 + (A1 - A0) * f, e = Math.min(1, Math.min(f, 1 - f) * 10);
          var px = s.ox + o.r * Math.cos(a2) * s.u, py = s.oy - o.r * Math.sin(a2) * s.u;
          for (var k = 0; k < 8; k++) dot(cx, px + Math.cos(k / 8 * TAU) * o.z * 1.3 * s.px, py + Math.sin(k / 8 * TAU) * o.z * 1.3 * s.px, 1.2 * s.px, HOT, e * 0.9);
          dot(cx, px, py, o.z * s.px, HOT, e);
        });
        var b = 0.5 + 0.5 * Math.sin(t / 800);
        for (var i = 0; i < 10; i++) dot(cx, s.ox + 0.09 * Math.cos(i / 10 * TAU) * s.u, s.oy + 0.09 * Math.sin(i / 10 * TAU) * s.u, 1.3 * s.px, HOT, 0.5 + 0.4 * b);
        dot(cx, s.ox, s.oy, (3 + b) * s.px, HOT, 0.9);
      }
    },
    // 14 — Space: a spiral galaxy turning slowly, its stars bright where they fall in the C.
    galaxy: {
      label: 'Galaxy', industry: 'space',
      init: function () {
        var P = [];
        for (var i = 0; i < 1500; i++) { var k = i % 3, rr = Math.pow(Math.random(), 0.7) * 1.3; P.push({ rr: rr, th: k * TAU / 3 + rr * 3.4 + rnd(-0.3, 0.3), z: Math.random() }); }
        return { P: P };
      },
      draw: function (cx, s, t, S) {
        var rot = t / 9000;
        S.P.forEach(function (p) {
          var x = p.rr * Math.cos(p.th + rot), y = p.rr * Math.sin(p.th + rot), on = inC(x, y);
          dot(cx, s.ox + x * s.u, s.oy + y * s.u, (0.6 + 1.6 * p.z * (on ? 1 : 0.4)) * s.px, mix(GOLD, HOT, p.z), on ? 0.35 + 0.65 * p.z : 0.07);
        });
      }
    },
    // 15 — Networking: a signal's waves spreading out through the C from its middle.
    signal: {
      label: 'Signal', industry: 'networking',
      init: function () { return { P: ringPoints(2, 0.1) }; },
      draw: function (cx, s, t, S) {
        S.P.forEach(function (p) { dot(cx, s.ox + p.r * Math.cos(p.a) * s.u, s.oy - p.r * Math.sin(p.a) * s.u, 0.9 * s.px, GOLD, 0.15); });
        for (var k = 0; k < 5; k++) {
          var ph = ((t / 2200 + k / 5) % 1), r = 0.2 + 1.15 * ph, inBand = r >= R_IN && r <= R_OUT;
          var n = Math.floor((A1 - A0) * r / 0.055), al = Math.sin(Math.PI * ph) * (inBand ? 1 : 0.45);
          for (var j = 0; j <= n; j++) { var a = A0 + (A1 - A0) * j / n; dot(cx, s.ox + r * Math.cos(a) * s.u, s.oy - r * Math.sin(a) * s.u, (inBand ? 1.9 : 1.1) * s.px, mix(GOLD, HOT, inBand ? 0.8 : 0), al); }
        }
        dot(cx, s.ox, s.oy, 3.2 * s.px, HOT, 0.9);
      }
    },
    // 16 — Networking: strands of fibre along the C, pulses of light running down them with trails.
    fiber: {
      label: 'Fiber', industry: 'networking',
      init: function () {
        var R = [];
        for (var i = 0; i < 9; i++) { var q = []; for (var k = 0; k < 3; k++) q.push({ o: Math.random(), v: rnd(0.18, 0.32) }); R.push({ r: R_IN + (R_OUT - R_IN) * i / 8, q: q }); }
        return { R: R };
      },
      draw: function (cx, s, t, S) {
        S.R.forEach(function (row) {
          var n = Math.floor((A1 - A0) * row.r / 0.06);
          for (var j = 0; j <= n; j++) { var a = A0 + (A1 - A0) * j / n; dot(cx, s.ox + row.r * Math.cos(a) * s.u, s.oy - row.r * Math.sin(a) * s.u, 0.8 * s.px, GOLD, 0.14); }
          row.q.forEach(function (q) {
            var head = (q.o + t * q.v / 1000) % 1;
            for (var k = 0; k < 16; k++) {
              var f = head - k * 0.008; if (f < 0) break;
              var a2 = A0 + (A1 - A0) * f, w = 1 - k / 16;
              dot(cx, s.ox + row.r * Math.cos(a2) * s.u, s.oy - row.r * Math.sin(a2) * s.u, (0.8 + 1.6 * w) * s.px, mix(GOLD, HOT, w), w);
            }
          });
        });
      }
    },
    // 17 — Graphics: the C in square pixels, shaded in four steps that move across it.
    pixels: {
      label: 'Pixels', industry: 'graphics',
      init: function () {
        var P = [], g = 0.095;
        for (var x = -R_OUT; x <= R_OUT; x += g) for (var y = -R_OUT; y <= R_OUT; y += g) if (inC(x, y)) P.push([x, y, Math.random()]);
        return { P: P, g: g };
      },
      draw: function (cx, s, t, S) {
        var size = S.g * s.u * 0.84, k = ((t + 1200) % 7000) / 7000;    // starts drawn; then clears and builds again
        S.P.forEach(function (p) {
          var shown = k < 0.85 ? ease((k - p[2] * 0.07) / 0.05) : 1 - ease((k - 0.85 - p[2] * 0.1) / 0.05);
          if (shown <= 0.01) return;
          var lv = Math.floor(4 * (0.5 + 0.49 * Math.sin(p[0] * 3 + p[1] * 2 - t / 700))) / 3;
          var c = mix(GOLD, HOT, lv);
          cx.globalAlpha = shown * (0.35 + 0.65 * lv); cx.fillStyle = 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
          cx.fillRect(s.ox + p[0] * s.u - size / 2, s.oy + p[1] * s.u - size / 2, size * shown, size * shown);
        });
      }
    },
    // 18 — Graphics: the C as a vector path, drawn by a pen, its anchors and handles showing.
    vector: {
      label: 'Vector', industry: 'graphics',
      init: function () { return {}; },
      draw: function (cx, s, t) {
        var k = Math.min(1, ((t + 1200) % 5200) / 3600), segs = 4, d = (A1 - A0) / segs, P = function (r, a) { return [s.ox + r * Math.cos(a) * s.u, s.oy - r * Math.sin(a) * s.u]; };
        [R_IN, R_OUT].forEach(function (r) {
          var n = Math.floor((A1 - A0) * r / 0.03);
          for (var j = 0; j <= n * k; j++) { var q = P(r, A0 + (A1 - A0) * j / n); dot(cx, q[0], q[1], 1.8 * s.px, GOLD, 1); }
          var h = 4 / 3 * Math.tan(d / 4) * r;
          for (var i = 0; i <= segs; i++) {
            if (i / segs > k + 0.001) break;
            var a = A0 + d * i, A = P(r, a), tx = -Math.sin(a), ty = -Math.cos(a);
            [-1, 1].forEach(function (sg) {
              var H = [A[0] + sg * tx * h * s.u, A[1] + sg * ty * h * s.u];
              for (var m = 1; m < 8; m++) dot(cx, A[0] + (H[0] - A[0]) * m / 8, A[1] + (H[1] - A[1]) * m / 8, 0.7 * s.px, GOLD, 0.5);
              dot(cx, H[0], H[1], 2.2 * s.px, HOT, 0.9);
            });
            cx.globalAlpha = 1; cx.strokeStyle = 'rgb(253,224,71)'; cx.lineWidth = 1.2 * s.px;
            cx.strokeRect(A[0] - 4 * s.px, A[1] - 4 * s.px, 8 * s.px, 8 * s.px);
          }
        });
        [A0, A1].forEach(function (a) { var p = P(R_IN, a), q = P(R_OUT, a); if (a === A1 && k < 1) return; for (var m = 0; m <= 8; m++) dot(cx, p[0] + (q[0] - p[0]) * m / 8, p[1] + (q[1] - p[1]) * m / 8, 1.2 * s.px, GOLD, 0.9); });
        if (k < 1) { var pen = P((R_IN + R_OUT) / 2, A0 + (A1 - A0) * k); dot(cx, pen[0], pen[1], 4 * s.px, HOT, 1); }
      }
    },
    // 19 — Bits: the C written in ones and zeros, each flipping at its own pace.
    binary: {
      label: 'Binary', industry: 'bits',
      init: function () {
        var P = [], g = 0.105;
        for (var x = -R_OUT; x <= R_OUT; x += g) for (var y = -R_OUT; y <= R_OUT; y += g) if (inC(x, y)) P.push([x, y, rnd(350, 1500), Math.random()]);
        return { P: P, g: g };
      },
      draw: function (cx, s, t, S) {
        cx.font = '600 ' + Math.max(7, Math.round(S.g * s.u * 0.95)) + 'px ui-monospace, "IBM Plex Mono", monospace';
        cx.textAlign = 'center'; cx.textBaseline = 'middle';
        S.P.forEach(function (p) {
          var q = t / p[2] + p[3] * 10, bit = Math.floor(q) % 2, fresh = 1 - (q % 1);
          var c = mix(GOLD, HOT, fresh * fresh);
          cx.globalAlpha = 0.3 + 0.7 * fresh * fresh; cx.fillStyle = 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
          cx.fillText(bit ? '1' : '0', s.ox + p[0] * s.u, s.oy + p[1] * s.u);
        });
      }
    },
    // 20 — Information: a code of square modules cut to the C, three finder marks, re-encoding in waves.
    code: {
      label: 'Code', industry: 'information',
      init: function () {
        var P = [], g = 0.085, F = [[-0.86, 0], [0.62, -0.68], [0.62, 0.68]];
        for (var x = -R_OUT; x <= R_OUT; x += g) for (var y = -R_OUT; y <= R_OUT; y += g) {
          if (!inC(x, y) || F.some(function (f) { return Math.abs(x - f[0]) < 0.2 && Math.abs(y - f[1]) < 0.2; })) continue;
          P.push([x, y, Math.random()]);
        }
        return { P: P, g: g, F: F };
      },
      draw: function (cx, s, t, S) {
        var m = S.g * s.u * 0.86, fill = function (x, y, w, a, c) { cx.globalAlpha = a; cx.fillStyle = c; cx.fillRect(x, y, w, w); };
        S.P.forEach(function (p) {
          var wave = Math.floor(t / 900 - (p[0] + 1.2) * 1.6), on = ((p[2] * 997 + wave * 0.618) % 1) > 0.5;
          if (on) fill(s.ox + p[0] * s.u - m / 2, s.oy + p[1] * s.u - m / 2, m, 0.85, 'rgb(234,179,8)');
        });
        S.F.forEach(function (f) {
          var x = s.ox + f[0] * s.u, y = s.oy + f[1] * s.u, u = S.g * s.u;
          fill(x - 3.5 * u, y - 3.5 * u, 7 * u, 1, 'rgb(234,179,8)');
          cx.clearRect(x - 2.5 * u, y - 2.5 * u, 5 * u, 5 * u);
          fill(x - 1.5 * u, y - 1.5 * u, 3 * u, 1, 'rgb(253,224,71)');
        });
      }
    },
    // 21 — Multimedia: an equaliser, bars of dots rising and falling along the C, peaks held.
    equalizer: {
      label: 'Equalizer', industry: 'multimedia',
      init: function () { var B = []; for (var i = 0; i < 34; i++) B.push({ peak: 0, f1: rnd(220, 420), f2: rnd(500, 900), ph: rnd(0, TAU) }); return { B: B }; },
      draw: function (cx, s, t, S) {
        S.B.forEach(function (b, i) {
          var a = A0 + (A1 - A0) * (i + 0.5) / S.B.length;
          var h = Math.min(1, 0.15 + 0.55 * Math.abs(Math.sin(t / b.f1 + b.ph)) + 0.3 * Math.abs(Math.sin(t / b.f2 + i)));
          b.peak = Math.max(h, b.peak - 0.006);
          var steps = 9, ca = Math.cos(a), sa = Math.sin(a);
          for (var k = 0; k < steps; k++) {
            var f = k / (steps - 1), r = R_IN + (R_OUT - R_IN) * f;
            if (f <= h) dot(cx, s.ox + r * ca * s.u, s.oy - r * sa * s.u, 1.9 * s.px, mix(GOLD, HOT, f), 0.45 + 0.55 * f);
            else dot(cx, s.ox + r * ca * s.u, s.oy - r * sa * s.u, 1.1 * s.px, GOLD, 0.1);
          }
          var rp = R_IN + (R_OUT - R_IN) * b.peak;
          dot(cx, s.ox + rp * ca * s.u, s.oy - rp * sa * s.u, 2.2 * s.px, HOT, 0.95);
        });
      }
    },
    // 22 — Multimedia: sound waves running along the C, three voices over one another.
    wave: {
      label: 'Wave', industry: 'multimedia',
      init: function () { return {}; },
      draw: function (cx, s, t) {
        var mid = (R_IN + R_OUT) / 2, n = 300;
        [[0.2, 26, 61, 250, 170, 1, 1.5], [0.14, 18, 47, -330, 210, 0.6, 1.2], [0.09, 40, 83, 190, -140, 0.35, 1]].forEach(function (v) {
          for (var i = 0; i <= n; i++) {
            var f = i / n, a = A0 + (A1 - A0) * f, env = Math.sin(Math.PI * f);
            var r = mid + v[0] * env * (0.65 * Math.sin(f * v[1] - t / v[3]) + 0.35 * Math.sin(f * v[2] + t / v[4]));
            dot(cx, s.ox + r * Math.cos(a) * s.u, s.oy - r * Math.sin(a) * s.u, v[6] * s.px, mix(GOLD, HOT, v[5]), v[5]);
          }
        });
      }
    }
  };

  function mount(canvas, opt) {
    var cx = canvas.getContext('2d');
    var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var style = STYLES[opt && opt.style] ? opt.style : 'tube', state = STYLES[style].init();
    var t0 = performance.now(), last = t0, raf = 0, seen = true;
    function size() {
      var w = canvas.clientWidth, h = canvas.clientHeight, d = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(w * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
      cx.setTransform(d, 0, 0, d, 0, 0);
      return { w: w, h: h, ox: w / 2 + w * 0.03, oy: h / 2, u: w * 0.36, px: w / 460 };
    }
    function frame(now) {
      raf = 0;
      var s = size(), t = still ? 4200 : now - t0, dt = Math.min(64, now - last); last = now;
      cx.clearRect(0, 0, s.w, s.h);
      STYLES[style].draw(cx, s, t, state, still ? 0 : dt);
      cx.globalAlpha = 1;
      if (!still && seen && !document.hidden) raf = requestAnimationFrame(frame);
    }
    function go() { if (!raf) raf = requestAnimationFrame(frame); }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { seen = es[0].isIntersecting; if (seen) go(); }).observe(canvas);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) go(); });
    window.addEventListener('resize', go);
    go();
    return {
      set: function (name) { if (!STYLES[name]) return; style = name; state = STYLES[name].init(); t0 = performance.now(); go(); },
      get style() { return style; }
    };
  }
  window.CDots = { mount: mount, styles: Object.keys(STYLES).map(function (k) { return { id: k, label: STYLES[k].label, industry: STYLES[k].industry || '' }; }) };
})();
// @license-end
