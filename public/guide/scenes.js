/* ==========================================================================
   Master Camera — Guide motion graphics
   A web version of the app's cartoon kit (ProTourKit / GuideScenes / IntroScenes
   in the iOS project): same colours, same boards, same bounce timing.
   Everything is drawn as SVG and moved with SVG attributes, so it passes the
   site's strict CSP (no inline styles). Each scene is a function of p (0..1
   through its loop), so any frame can be drawn on demand:
     GuideScenes.draw(0.5)   -> freeze every scene at 50%
   ========================================================================== */
(function () {
  var NS = 'http://www.w3.org/2000/svg';
  var C = {
    ink: '#1A1D20', ground: '#E8EBF0', muted: '#4E545C', coral: '#FC5E56', charcoal: '#2A2829',
    steel: '#2F5F8A', steelLight: '#6A9BC7', green: '#3B7A4F', brick: '#A4462F',
    ochre: '#B07A1E', ochreLight: '#D9A441', success: '#30D158', doodle: '#B8BEC8', white: '#FFFFFF'
  };
  var STILL = 0.86;                       // the "finished" frame, used when motion is off
  var uid = 0;
  var ups = null;                         // updaters of the scene being built

  /* ---------- Timing (ported from ProTourKit.swift) ----------------------- */
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function smooth(x) { return x * x * (3 - 2 * x); }
  function backOut(x) { var c = 2.2; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); }
  function beat(p, start, len) {
    if (p >= 0.96) return { v: 0, o: 0 };
    if (p >= 0.88) { var k = 1 - (p - 0.88) / 0.08; return { v: k, o: k }; }
    if (p <= start) return { v: 0, o: 0 };
    var x = Math.min(1, (p - start) / (len || 0.08));
    return { v: backOut(x), o: Math.min(1, x * 2.5) };
  }
  function ramp(p, a, b) {
    if (p >= 0.96) return 0;
    if (p >= 0.88) return 1 - (p - 0.88) / 0.08;
    return p <= a ? 0 : smooth(clamp((p - a) / (b - a)));
  }
  function track(p, keys) {
    if (p <= keys[0][0]) return keys[0][1];
    for (var i = 1; i < keys.length; i++) {
      if (p <= keys[i][0]) {
        var a = keys[i - 1], b = keys[i];
        return a[1] + (b[1] - a[1]) * smooth((p - a[0]) / Math.max(b[0] - a[0], 0.0001));
      }
    }
    return keys[keys.length - 1][1];
  }
  function flashAt(p, times) {
    if (p >= 0.88) return 0;
    return Math.max.apply(null, times.map(function (t) { return Math.max(0, 1 - Math.abs(p - t) / 0.02); }));
  }
  function flight(p, start, len) {
    len = len || 0.14;
    if (p <= start || p >= 0.88) return { k: 0, o: 0 };
    var after = p - (start + len);
    return { k: smooth(Math.min(1, (p - start) / len)), o: after <= 0 ? 1 : Math.max(0, 1 - after / 0.03) };
  }
  function typed(s, p, from, len) { return s.slice(0, Math.floor(s.length * ramp(p, from, from + len) + 0.001)); }
  function press(p, t) { return 1 - 0.18 * Math.max(0, 1 - Math.abs(p - t) / 0.025); }
  function pressAll(p, ts) { return Math.min.apply(null, ts.map(function (t) { return press(p, t); })); }
  function gone(p, t) {
    if (p >= 0.96 || p < t) return 1;
    if (p >= 0.92) return (p - 0.92) / 0.04;
    return Math.max(0, 1 - (p - t) / 0.03);
  }
  function on(fn) { ups.push(fn); }

  /* ---------- Drawing ------------------------------------------------------ */
  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function r2(n) { return Math.round(n * 100) / 100; }

  // A movable group w x h placed at x, y. Moves are around its own centre.
  function node(parent, x, y, w, h) {
    var g = el('g', {}, parent);
    var n = {
      g: g, w: w, h: h,
      set: function (m) {
        var s = m.s === undefined ? 1 : Math.max(0.001, m.s);
        g.setAttribute('transform', 'translate(' + r2(x + (m.x || 0) + w / 2) + ' ' + r2(y + (m.y || 0) + h / 2) + ') rotate(' +
          r2((m.r || 0)) + ') scale(' + r2(s) + ') translate(' + (-w / 2) + ' ' + (-h / 2) + ')');
        if (m.o !== undefined) g.setAttribute('opacity', r2(clamp(m.o)));
        return n;
      },
      pop: function (t, o) {
        o = o || {};
        var twist = o.twist === undefined ? -10 : o.twist, tilt = o.tilt || 0;
        on(function (p) { var b = beat(p, t); n.set({ s: 0.3 + 0.7 * b.v, r: tilt + twist * (1 - b.v), o: b.o }); });
        return n;
      },
      rise: function (t, by) {
        on(function (p) { var b = beat(p, t); n.set({ y: (by || 28) * (1 - b.v), s: 0.85 + 0.15 * b.v, o: b.o }); });
        return n;
      },
      drop: function (t, by) {
        on(function (p) { var b = beat(p, t); n.set({ y: -(by || 44) * (1 - b.v), r: -5 * (1 - b.v), o: b.o }); });
        return n;
      },
      press: function (ts) { on(function (p) { n.set({ s: pressAll(p, ts) }); }); return n; }
    };
    return n.set({});
  }
  function rect(parent, x, y, w, h, r, fill, line) {
    var i = line ? line / 2 : 0, a = { x: x + i, y: y + i, width: w - 2 * i, height: h - 2 * i, rx: Math.max(0, r - i), fill: fill };
    if (line) { a.stroke = C.ink; a['stroke-width'] = line; }
    return el('rect', a, parent);
  }
  function circle(parent, cx, cy, r, fill, line, stroke) {
    var a = { cx: cx, cy: cy, r: line ? r - line / 2 : r, fill: fill };
    if (line) { a.stroke = stroke || C.ink; a['stroke-width'] = line; }
    return el('circle', a, parent);
  }
  function path(parent, d, o) {
    return el('path', Object.assign({ d: d, fill: 'none', stroke: C.ink, 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, o || {}), parent);
  }
  function text(parent, x, y, s, size, o) {
    o = o || {};
    var t = el('text', { x: x, y: y, 'font-size': size, 'font-weight': o.w || 700, fill: o.fill || C.ink }, parent);
    if (o.mid) t.setAttribute('text-anchor', 'middle');
    if (o.track) t.setAttribute('letter-spacing', o.track);
    t.textContent = s;
    return t;
  }
  function say(t, s) { if (t.textContent !== s) t.textContent = s; }

  var ctx = document.createElement('canvas').getContext('2d');
  function textWidth(s, size) {
    ctx.font = '800 ' + size + 'px Inter, sans-serif';
    return ctx.measureText(s).width;
  }

  // The cartoon card: fill, thick ink outline, solid offset shadow.
  function card(parent, x, y, w, h, o) {
    o = o || {};
    var r = o.r === undefined ? 14 : o.r, line = o.line || 2.5, sh = o.shadow === undefined ? 3 : o.shadow;
    var n = node(parent, x, y, w, h);
    if (sh) rect(n.g, sh, sh, w, h, r, C.ink);
    n.bg = rect(n.g, 0, 0, w, h, r, o.fill || C.white, line);
    return n;
  }
  // A clipped area (camera view, picture). Border is drawn on top of whatever goes in `.in`.
  function windowed(parent, x, y, w, h, o) {
    var n = card(parent, x, y, w, h, o), id = 'gs' + (++uid), r = (o && o.r) || 14;
    var cp = el('clipPath', { id: id }, n.g);
    rect(cp, 0, 0, w, h, r, '#000');
    n.in = el('g', { 'clip-path': 'url(#' + id + ')' }, n.g);
    rect(n.g, 0, 0, w, h, r, 'none', (o && o.line) || 2.5);
    return n;
  }
  function flash(win, times) {
    var f = rect(win.in, 0, 0, win.w, win.h, 0, C.white);
    on(function (p) { f.setAttribute('opacity', r2(0.95 * flashAt(p, times))); });
  }
  function sticker(parent, x, y, s, fill, size, o) {
    o = o || {};
    var w = Math.ceil(textWidth(s, size)) + 24, h = Math.round(size * 1.25) + 10;
    var n = card(parent, x, y, w, h, { r: Math.min(15, h / 2), line: 2.5, fill: fill });
    n.label = text(n.g, w / 2, h / 2 + size * 0.35, s, size, { w: 800, mid: 1, fill: o.fill });
    return n;
  }

  /* ---------- Job-site pictures (SitePicture.swift) ------------------------ */
  function pic(parent, kind, x, y, w, h) {
    var s = el('svg', { x: x, y: y, width: w, height: h, viewBox: '0 0 40 40', preserveAspectRatio: 'xMidYMid slice' }, parent);
    var k = Math.max(w, h) / 40, lw = Math.min(1.5, 4 / k), L = { 'stroke-width': lw };   // big pictures keep a fine outline
    function b(x, y, w, h, f, st) { el('rect', { x: x, y: y, width: w, height: h, fill: f, stroke: st ? C.ink : 'none', 'stroke-width': lw, 'stroke-linejoin': 'round' }, s); }
    if (kind === 'cabinet') {
      b(-20, -20, 80, 80, '#FFE3A3'); b(7, 11, 26, 25, C.ochreLight, 1); b(4, 7, 32, 5, '#fff', 1);
      path(s, 'M20 12V36', L); circle(s, 17, 22, 1.5, C.ink); circle(s, 23, 22, 1.5, C.ink);
    } else if (kind === 'damp' || kind === 'clean' || kind === 'bare') {
      b(-20, -20, 80, 80, '#F4EFE6'); b(-20, 33, 80, 27, '#fff'); path(s, 'M-20 33H60', L);
      if (kind === 'damp') {
        path(s, 'M9 13C12 7 20 6 24 10C29 9 33 13 31 18C34 22 30 27 25 25C22 29 15 28 14 24C9 24 6 18 9 13Z', { 'stroke-width': lw, fill: '#A9C1D6' });
        path(s, 'M16 26V30M25 25V28', L);
      } else if (kind === 'clean') path(s, 'M10 21L20 11M17 24L29 12', { stroke: C.doodle, 'stroke-width': lw });   // freshly painted
    } else if (kind === 'sink') {
      b(-20, -20, 80, 80, '#BFE3FF'); path(s, 'M5 14H35L31 23H9Z', { 'stroke-width': lw, fill: '#fff' });
      path(s, 'M20 14V8H25', { 'stroke-width': lw * 1.33 }); path(s, 'M18 23V29A4 4 0 0 0 26 29V27H34', { 'stroke-width': lw * 1.6 });
    } else if (kind === 'tiles') {
      b(-20, -20, 80, 80, '#fff');
      [[0, 0], [27, 0], [13, 13], [0, 27], [27, 27]].forEach(function (q) { b(q[0], q[1], 13.5, 13.5, '#D8F3DC'); });
      path(s, 'M-20 13H60M-20 27H60M13 -20V60M27 -20V60', L); path(s, 'M15 15L19 20L17 23L23 25', L);
    } else if (kind === 'doc') {
      b(-20, -20, 80, 80, '#fff'); b(7, 5, 26, 31, '#fff', 1);
      path(s, 'M11 18H29M11 23H25M11 28H27', { stroke: C.doodle, 'stroke-width': lw * 1.33 });
    }
    return s;
  }
  function tile(parent, kind, x, y, w, h, o) {
    o = Object.assign({ r: 9, line: 2.5, shadow: 0 }, o || {});
    var n = windowed(parent, x, y, w, h, o);
    pic(n.in, kind, 0, 0, w, h);
    return n;
  }

  /* ---------- Icons (24-unit grid) ----------------------------------------- */
  var ICON = {
    camera: ['M14.5 5h-5L7.5 8H4a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-3.500z', 'M12 10.200a3.300 3.300 0 1 0 0 6.600a3.300 3.300 0 1 0 0-6.600'],
    folder: ['F', 'M2.500 6.500a2 2 0 0 1 2-2h4.600l2.400 2.800h8a2 2 0 0 1 2 2v8.200a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2z'],
    gallery: ['M3.500 5.500a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z', 'M20.500 15l-4-4L6 20.500', 'M8.500 8.500h.01'],
    search: ['M10.500 4a6.500 6.500 0 1 0 0 13a6.500 6.500 0 1 0 0-13', 'M20 20l-4.500-4.500'],
    mic: ['M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z', 'M5.500 11.500a6.500 6.500 0 0 0 13 0', 'M12 18v3'],
    tag: ['M3.500 4.500v7l9 9 8-8-9-9h-7z', 'M8 8.500h.01'],
    keyboard: ['M2.500 7.500a2 2 0 0 1 2-2h15a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2z', 'M6.500 9.500h.01M10.200 9.500h.01M13.900 9.500h.01M17.500 9.500h.01M8 14.500h8'],
    pencil: ['M4 20l1-4.500L16.500 4 20 7.500 8.500 19z', 'M14 6.500L17.500 10'],
    plus: ['M12 5v14M5 12h14'],
    check: ['M5 12.500l4.500 4.500L19 7'],
    sliders: ['M4 7h9M18 7h2M4 17h3M12 17h8', 'M15.500 4.700a2.300 2.300 0 1 0 0 4.600a2.300 2.300 0 1 0 0-4.600', 'M9.500 14.700a2.300 2.300 0 1 0 0 4.600a2.300 2.300 0 1 0 0-4.600'],
    video: ['M2.500 8a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2z', 'M15.500 11l6-3.500v9l-6-3.500z'],
    split: ['M3 6.500a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M12 4.500v15'],
    crop: ['M7 2.500V17h14.500M2.500 7H17v14.500'],
    smile: ['M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18', 'M8.500 14.500q3.500 3 7 0M9 9.500h.01M15 9.500h.01'],
    type: ['M5 6.500V5h14v1.500M12 5v14M9 19h6'],
    mosaic: ['M4 4h16v16H4zM4 9.300h16M4 14.600h16M9.300 4v16M14.600 4v16'],
    lock: ['M5.500 11h13v9.500h-13z', 'M8 11V8a4 4 0 0 1 8 0v3'],
    share: ['M12 15V3.500M7.500 8L12 3.500 16.500 8', 'M5 12v8.500h14V12'],
    grid: ['M3 9h18M3 15h18M9 3v18M15 3v18'],
    chevron: ['M6 9l6 6 6-6']
  };
  function icon(parent, name, x, y, size, color, w) {
    var g = el('g', { transform: 'translate(' + x + ' ' + y + ') scale(' + size / 24 + ')' }, parent), solid = false;
    ICON[name].forEach(function (d) {
      if (d === 'F') { solid = true; return; }
      path(g, d, { stroke: color, 'stroke-width': w || 2.400, fill: solid ? color : 'none' });
    });
    return g;
  }
  function roundIcon(parent, name, x, y, size, fill) {
    var n = node(parent, x, y, size, size);
    n.bg = circle(n.g, size / 2, size / 2, size / 2, fill || C.charcoal, 2.5);
    icon(n.g, name, size * 0.26, size * 0.26, size * 0.48, C.white, 2.6);
    return n;
  }
  function folder(parent, x, y, size, fill) {
    var n = card(parent, x, y, size, size, { r: size * 0.29, shadow: 0, fill: fill || C.steel });
    icon(n.g, 'folder', size * 0.24, size * 0.24, size * 0.52, C.white);
    return n;
  }
  function shutter(parent, x, y, size) {
    var n = node(parent, x, y, size, size);
    circle(n.g, size / 2, size / 2, size / 2, C.white, size * 0.087, C.coral);
    return n;
  }
  function tick(parent, x, y, size, fill) {
    var n = node(parent, x, y, size, size);
    circle(n.g, size / 2, size / 2, size / 2, fill || C.success, 2.5);
    icon(n.g, 'check', size * 0.22, size * 0.22, size * 0.56, C.ink, 3.4);
    return n;
  }
  function sparkle(parent, x, y, size, fill) {
    var n = node(parent, x, y, size, size), w = size / 2, k = w * 0.32;
    path(n.g, 'M' + [[w, 0], [w + k, w - k], [size, w], [w + k, w + k], [w, size], [w - k, w + k], [0, w], [w - k, w - k]].join('L') + 'Z', { fill: fill || C.ochreLight, 'stroke-width': 1.6 });
    return n;
  }
  function squiggle(parent, x, y) {
    path(parent, 'M' + x + ' ' + y + 'q5.500 -9 11 0q5.500 9 11 0q5.500 -9 11 0q5.500 9 11 0', { stroke: C.doodle, 'stroke-width': 3 });
  }
  function ring(parent, x, y, w, h, t) {
    var n = node(parent, x, y, w, h);
    el('rect', { x: 1.5, y: 1.5, width: w - 3, height: h - 3, rx: h / 2, fill: 'none', stroke: C.coral, 'stroke-width': 3 }, n.g);
    on(function (p) { var k = p < t ? -1 : (p - t) / 0.1; n.set({ s: k < 0 ? 0.9 : 0.9 + 0.45 * Math.min(1, k), o: k < 0 || k > 1 ? 0 : 1 - k }); });
  }
  function fly(n, dx, dy, t, len) {
    on(function (p) { var f = flight(p, t, len); n.set({ x: dx * (1 - f.k), y: dy * (1 - f.k), s: 0.6 + 0.4 * Math.min(1, f.k * 3), o: f.o }); });
    return n;
  }
  function show(e, fn) { on(function (p) { e.setAttribute('opacity', r2(clamp(fn(p)))); }); }
  // Draws a line on, like a pen.
  function pen(parent, d, t, len, o) {
    var e = path(parent, d, Object.assign({ pathLength: 1, 'stroke-dasharray': '1 1.100' }, o));
    on(function (p) { var k = ramp(p, t, t + len); e.setAttribute('stroke-dashoffset', r2(1 - (p >= 0.88 ? 1 : k))); e.setAttribute('opacity', r2(p >= 0.88 ? k : k > 0 ? 1 : 0)); });
    return e;
  }

  /* ==========================================================================
     Scenes
     ========================================================================== */
  var S = {};
  function small(build, h) { return { w: 302, h: h || 150, period: 6, build: build }; }
  function big(build) { return { w: 390, h: 400, period: 7, build: build }; }

  /* ---------- Opening four (IntroScenes.swift) ------------------------------ */
  S['intro-stacks'] = big(function (g) {
    var shots = [0.10, 0.34, 0.58];
    squiggle(g, 330, 372);
    var cam = windowed(g, 20, 50, 142, 270, { r: 28, line: 3.5, shadow: 5, fill: C.charcoal });
    el('rect', { x: 17.5, y: 45.5, width: 107, height: 137, rx: 9, fill: 'none', stroke: 'rgba(255,255,255,.7)', 'stroke-width': 3, 'stroke-dasharray': '6 4' }, cam.in);
    shutter(cam.in, 48, 206, 46).press(shots);
    flash(cam, shots);
    rect(cam.in, 54, 9, 34, 7, 3.5, C.ink);
    [['Smith Kitchen', C.steel, 40, 'cabinet'], ['Oak St Roof', C.green, 150, 'tiles'], ['Unit 4 Bath', C.brick, 260, 'sink']].forEach(function (s, i) {
      var c = card(g, 186, s[2], 186, 84, { r: 20, line: 3, shadow: 4 });
      folder(c.g, 12, 25, 34, s[1]);
      text(c.g, 56, 40, s[0], 16, { w: 800 });
      text(c.g, 56, 58, 'Stack', 13, { fill: C.muted });
      fly(tile(g, s[3], 324, s[2] + 22, 40, 40, { r: 8, line: 2 }), -224, 170 - s[2], shots[i]);
      sticker(g, 326, s[2] - 12, '+1', C.success, 14).pop(shots[i] + 0.15);
    });
    var w = sticker(g, 20, 356, '✓ Camera roll stays clear', C.success, 15); w.pop(0.74);
  });

  S['intro-proof'] = big(function (g) {
    squiggle(g, 330, 372);
    var ph = windowed(g, 30, 24, 330, 250, { r: 22, line: 3.5, shadow: 5 });
    pic(ph.in, 'damp', 0, 0, 330, 250);
    flash(ph, [0.10]);
    var st = node(ph.in, 14, 152, 176, 72);
    rect(st.g, 0, 0, 176, 72, 10, 'rgba(26,29,32,.88)');
    st.rise(0.22, 20);
    ['21 Dec 2026 · 9:41 am', '12 Oak St, Leeds', 'Job #2041 · Kitchen'].forEach(function (s, i) {
      var n = node(st.g, 12, 8 + i * 19, 150, 19);
      text(n.g, 0, 14, s, 13.5, { fill: C.white });
      on(function (p) { var b = beat(p, 0.24 + 0.08 * i); n.set({ x: -26 * (1 - b.v), o: b.o }); });
    });
    sticker(g, 30, 308, 'Location', C.steel, 15, { fill: C.white }).pop(0.54);
    sticker(g, 146, 308, 'Level 0°', C.green, 15, { fill: C.white }).pop(0.62);
    sticker(g, 262, 308, 'Facing N', C.ochreLight, 15).pop(0.70);
    sparkle(g, 350, 10, 24, C.coral).pop(0.76);
  });

  S['intro-search'] = big(function (g) {
    var box = card(g, 24, 18, 342, 54, { r: 27, line: 3, shadow: 4 });
    icon(box.g, 'search', 16, 16, 22, C.ink, 2.8);
    var q = text(box.g, 48, 34, '', 19, { w: 800 }), cur = rect(box.g, 48, 16, 2, 22, 1, C.coral);
    on(function (p) { var s = typed('invoice', p, 0.06, 0.12); say(q, s); cur.setAttribute('x', 50 + (s ? textWidth(s, 19) : 0)); });
    ['cabinet', 'damp', 'doc', 'sink', 'tiles', 'clean'].forEach(function (k, i) {
      var x = 24 + (i % 3) * 116, y = 98 + Math.floor(i / 3) * 108;
      var t = tile(g, k, x, y, 110, 98, { r: 12, line: 3 });
      if (k === 'doc') {
        var hi = node(t.in, 24, 13, 62, 18); rect(hi.g, 0, 0, 62, 18, 5, 'rgba(217,164,65,.6)'); hi.pop(0.30);
        text(t.in, 55, 26, 'INVOICE', 11.5, { w: 800, mid: 1 });
        var r = node(g, x - 6, y - 6, 122, 110);
        el('rect', { x: 2, y: 2, width: 118, height: 106, rx: 15, fill: 'none', stroke: C.coral, 'stroke-width': 4 }, r.g);
        r.pop(0.30);
      } else show(t.g, function (p) { return 1 - 0.75 * ramp(p, 0.26, 0.32); });
    });
    sticker(g, 24, 332, '1 match · Smith Kitchen', C.white, 16).rise(0.44);
    sparkle(g, 290, 326, 24).pop(0.46);
  });

  function pane(g, kind, label, fill, x) {
    var t = tile(g, kind, x, 10, 150, 96, { r: 10 });
    var w = textWidth(label, 13) + 16;
    rect(t.g, 7, 7, w, 21, 8, fill, 2); text(t.g, 7 + w / 2, 22, label, 13, { w: 800, mid: 1 });
  }
  function ghost(parent, x, y, w, h, tilt, from, to) {
    var n = node(parent, x, y, w, h);
    pic(n.g, 'bare', 0, 0, w, h).setAttribute('overflow', 'visible');
    on(function (p) { var k = 1 - track(p, [[from, 0], [to, 1]]); n.set({ r: tilt * k, x: w * 0.13 * k, y: -h * 0.08 * k }); });
    var o = el('g', { opacity: 0.45 }, parent);
    pic(o, 'damp', x, y, w, h);
    return o;
  }
  S['intro-replicate'] = big(function (g) {
    squiggle(g, 24, 76); squiggle(g, 322, 150);
    var ph = windowed(g, 95, 6, 200, 300, { r: 30, line: 3.5, shadow: 5, fill: C.charcoal });
    var view = el('svg', { x: 14, y: 60, width: 172, height: 170 }, ph.in);
    ghost(view, 0, 0, 172, 170, 7, 0.06, 0.38);
    var bar = rect(ph.in, 14, 25, 172, 27, 13.5, C.coral, 2), msg = text(ph.in, 100, 43, '', 13, { w: 800, mid: 1 });
    on(function (p) { var m = p >= 0.38 && p < 0.96; bar.setAttribute('fill', m ? C.success : C.coral); say(msg, m ? '✓ Lined up' : 'Turn a little left'); });
    shutter(ph.in, 78, 244, 44).press([0.46]);
    flash(ph, [0.46]);
    rect(ph.in, 82, 9, 36, 7, 3.5, C.ink);
    var c = card(g, 28, 250, 330, 116, { r: 20, line: 3, shadow: 4 });
    pane(c.g, 'damp', 'Before', C.white, 10); pane(c.g, 'clean', 'After', C.success, 170);
    c.pop(0.56);
    sparkle(g, 344, 234, 24).pop(0.60);
  });

  /* ---------- Basics -------------------------------------------------------- */
  // Capture, then the context island pops up on the spot, then the stack, then search.
  S.loop = { w: 302, h: 200, period: 8, build: function (g) {
    var st = [['camera', 'Capture', C.coral], ['pencil', 'Context', C.green], ['folder', 'Stack', C.steel], ['search', 'Find', C.ochreLight]];
    var at = [0.08, 0.24, 0.60, 0.74];
    path(g, 'M44 44H258', { stroke: C.doodle, 'stroke-width': 3, 'stroke-dasharray': '2 8' });
    st.forEach(function (s, i) {
      var c = card(g, 13 + i * 71, 62, 62, 66, { r: 16 });
      var b = card(c.g, 15, 9, 32, 32, { r: 10, shadow: 0, fill: s[2] });
      icon(b.g, s[0], 7, 7, 18, C.white, 2.8);
      text(c.g, 31, 57, s[1], 12, { w: 800, mid: 1 });
      on(function (p) { var k = Math.max(0, 1 - Math.abs(p - at[i] - 0.02) / 0.05); c.set({ y: 6 * k, s: 1 - 0.06 * k }); });
    });
    // The island, tied to the Context step
    var isl = node(g, 26, 136, 250, 54);
    var body = card(isl.g, 0, 8, 250, 44, { r: 16, line: 3, fill: C.charcoal });
    path(isl.g, 'M80 10L89 0L98 10Z', { fill: C.charcoal, stroke: C.charcoal });
    text(body.g, 14, 27, 'Add it now', 13, { w: 800, fill: C.white });
    [['keyboard', C.steelLight, 0.34], ['mic', C.coral, 0.40], ['pencil', C.ochreLight, 0.46], ['tag', C.success, 0.52]].forEach(function (b, i) {
      var c = node(body.g, 98 + i * 37, 7, 30, 30);
      var hot = circle(c.g, 15, 15, 15, b[1]); icon(c.g, b[0], 6, 6, 18, C.white, 2.4);
      show(hot, function (p) { return ramp(p, b[2] - 0.02, b[2] + 0.01); });
      c.press([b[2]]);
    });
    isl.rise(0.27, 18);
    // A photo and a video make the trip together
    function x(p) { return track(p, [[0.12, 0], [0.24, 71], [0.56, 71], [0.64, 142], [0.68, 142], [0.78, 213], [1, 213]]); }
    function ride(n, t, turn) {
      on(function (p) { var v = x(p), b = beat(p, t); n.set({ x: v, y: 4 - Math.abs(Math.sin(Math.PI * (v / 71))) * 12, r: turn, s: 0.3 + 0.7 * b.v, o: b.o }); });
      return n;
    }
    var clip = ride(tile(g, 'cabinet', 43, 14, 30, 30, { r: 7, line: 2.5 }), 0.05, 6);
    circle(clip.g, 15, 15, 9, C.coral, 2); path(clip.g, 'M12.500 11L19 15L12.500 19Z', { fill: C.white, stroke: C.white, 'stroke-width': 1 });
    var ph = ride(tile(g, 'sink', 15, 14, 30, 30, { r: 7, line: 2.5 }), 0.02, -6);
    [[ph, C.ochreLight, 0.46], [clip, C.success, 0.52]].forEach(function (q) {
      var d = node(q[0].g, 21, -5, 13, 13); circle(d.g, 6.5, 6.5, 6.5, q[1], 2); d.pop(q[2] + 0.01);
    });
    tick(g, 272, 2, 22).pop(0.80);
  } };

  S.tabbar = small(function (g) {
    function at(p) { return track(p, [[0.28, 0], [0.34, 1], [0.60, 1], [0.66, 2], [0.93, 2], [0.99, 0]]); }
    function only(i) { return function (p) { return 1 - Math.min(1, Math.abs(at(p) - i) * 2); }; }
    var a = el('g', {}, g), b = el('g', {}, g), c = el('g', {}, g);
    show(a, only(0)); show(b, only(1)); show(c, only(2));
    var v = windowed(a, 86, 8, 130, 76, { fill: C.charcoal });
    pic(v.in, 'cabinet', 0, 0, 130, 76); flash(v, [0.14]);
    shutter(a, 232, 28, 36).press([0.14]);
    ['cabinet', 'damp', 'sink', 'tiles', 'clean'].forEach(function (k, i) { tile(b, k, 18 + i * 54, 20, 48, 52); });
    var box = card(c, 31, 10, 240, 34, { r: 17 });
    icon(box.g, 'search', 11, 9, 16, C.ink, 3);
    var q = text(box.g, 34, 22.500, '', 14, { w: 800 }); on(function (p) { say(q, typed('leak', p, 0.68, 0.08)); });
    tile(c, 'sink', 106, 52, 40, 32); tile(c, 'damp', 156, 52, 40, 32);
    var bar = card(g, 41, 96, 220, 46, { r: 23 });
    var hl = rect(bar.g, 5, 5, 70, 36, 18, C.coral, 2);
    on(function (p) { hl.setAttribute('x', r2(6 + 70 * at(p))); });
    [['camera', 'Camera'], ['gallery', 'Gallery'], ['search', 'Search']].forEach(function (t, i) {
      icon(bar.g, t[0], 31.500 + 70 * i, 8, 16, C.ink, 2.6); text(bar.g, 40 + 70 * i, 35, t[1], 11, { w: 800, mid: 1 });
    });
  });

  /* ---------- Camera -------------------------------------------------------- */
  // Tap the stack name at the top, choose a stack, then shoot straight into it.
  S.quick = { w: 302, h: 220, period: 9, build: function (g) {
    var shots = [0.52, 0.61, 0.70], kinds = ['cabinet', 'sink', 'tiles'], tapPill = 0.10, tapRow = 0.30, shut = 0.35;
    function picked(p) { return p >= tapRow && p < 0.96; }
    var v = windowed(g, 14, 8, 164, 200, { r: 22, line: 3, shadow: 4, fill: C.charcoal });
    var pics = kinds.map(function (k) { return pic(v.in, k, 0, 40, 164, 108); });
    pics.forEach(function (e, i) { show(e, function (p) { var n = p > 0.95 ? 0 : Math.min(2, shots.filter(function (t) { return p >= t + 0.03; }).length); return n === i ? 1 : 0; }); });
    var fl = rect(v.in, 0, 40, 164, 108, 0, C.white); show(fl, function (p) { return 0.95 * flashAt(p, shots); });
    shutter(v.in, 64, 155, 36).press(shots);

    // The stack picker at the top of the camera screen
    var pill = node(v.in, 20, 8, 124, 25), pb = rect(pill.g, 0, 0, 124, 25, 12.5, C.muted);
    pb.setAttribute('stroke', C.white); pb.setAttribute('stroke-width', 1.5);
    icon(pill.g, 'folder', 7, 6, 13, C.white);
    var name = text(pill.g, 63.5, 16.5, '', 10.5, { w: 800, mid: 1, fill: C.white });
    icon(pill.g, 'chevron', 107, 7.5, 11, C.white, 3.2);
    on(function (p) {
      var k = picked(p) && p >= shut;
      say(name, k ? 'Smith Kitchen' : 'General'); pb.setAttribute('fill', k ? C.steel : C.muted);
      pill.set({ s: press(p, tapPill) + 0.10 * Math.max(0, 1 - Math.abs(p - shut - 0.03) / 0.04) });
    });
    ring(v.in, 14, 4, 136, 33, tapPill);

    // The Select Stack sheet
    var sheet = node(v.in, 0, 62, 164, 150);
    rect(sheet.g, 0, 0, 164, 160, 16, C.white, 2.5);
    text(sheet.g, 82, 21, 'Select Stack', 12, { w: 800, mid: 1 });
    [['General', C.muted], ['Smith Kitchen', C.steel], ['Oak St Roof', C.green]].forEach(function (r, i) {
      var row = node(sheet.g, 8, 30 + i * 34, 148, 30), bg = rect(row.g, 0, 0, 148, 30, 9, C.ground);
      folder(row.g, 5, 4, 22, r[1]);
      text(row.g, 34, 19.5, r[0], 12, { w: 800 });
      var ck = icon(row.g, 'check', 126, 7, 16, C.coral, 3.6);
      if (i < 2) show(ck, function (p) { return (i === 1) === picked(p) ? 1 : 0; }); else ck.setAttribute('opacity', 0);
      if (i === 1) { row.press([tapRow]); on(function (p) { bg.setAttribute('fill', picked(p) ? '#FFD9D6' : C.ground); }); }
    });
    on(function (p) { var k = track(p, [[0.12, 0], [0.18, 1], [shut, 1], [shut + 0.06, 0]]); sheet.set({ y: 146 * (1 - k), o: k > 0 ? 1 : 0 }); });

    // A fingertip shows where to tap
    var tip = node(g, 0, 0, 26, 26); circle(tip.g, 13, 13, 13, 'rgba(252,94,86,.55)', 2.5, C.white);
    on(function (p) {
      var tx = track(p, [[0.03, 120], [0.09, 83], [0.20, 83], [0.28, 112], [0.40, 112], [0.50, 83]]);
      var ty = track(p, [[0.03, 60], [0.09, 16], [0.20, 16], [0.28, 136], [0.40, 136], [0.50, 168]]);
      tip.set({ x: tx, y: ty, s: 1 - 1.4 * (1 - pressAll(p, [tapPill, tapRow].concat(shots))), o: p < 0.03 ? p / 0.03 : p > 0.74 ? 1 - (p - 0.74) / 0.04 : 1 });
    });

    // Right side: what to do now, and the stack filling up
    var one = sticker(g, 190, 14, 'Pick a stack', C.ochreLight, 12), two = sticker(g, 190, 14, 'Now shoot', C.success, 12);
    show(one.g, function (p) { return p < 0.42 || p > 0.97 ? 1 : 0; }); show(two.g, function (p) { return p >= 0.42 && p <= 0.97 ? 1 : 0; });
    var job = card(g, 190, 138, 100, 68, { r: 16 });
    folder(job.g, 9, 9, 28, C.steel);
    var count = text(job.g, 45, 28, '', 12, { w: 800 }); text(job.g, 10, 56, 'Smith Kitchen', 11.5, { w: 800 });
    job.rise(shut + 0.03);
    on(function (p) { var n = p > 0.86 ? 3 : shots.filter(function (t) { return p >= t + 0.09; }).length; say(count, n + ' saved'); });
    kinds.forEach(function (k, i) {
      var t = tile(g, k, 196 + i * 16, 58 + i * 8, 54, 54), s = shots[i] + 0.02;
      on(function (p) {
        var f = p >= 0.88 ? 1 : smooth(clamp((p - s) / 0.08)), o = p >= 0.96 || p < s ? 0 : p >= 0.88 ? 1 - (p - 0.88) / 0.08 : 1;
        t.set({ x: -130 * (1 - f), y: 10 * (1 - f), s: 0.7 + 0.3 * f, r: (i * 7 - 7) * f, o: o });
      });
    });
  } };

  // The bar that pops up above the shutter after each shot.
  S.context = small(function (g) {
    var ph = tile(g, 'sink', 22, 10, 92, 66, { r: 10 });
    pen(ph.g, 'M58 26C76 24 84 40 74 50C62 60 40 56 40 42C40 30 50 24 64 27', 0.66, 0.10, { stroke: C.coral, 'stroke-width': 4 });
    flash(ph, [0.05]);
    var n = card(g, 130, 20, 148, 36, { r: 14 });
    var t = text(n.g, 74, 23, '', 14, { w: 800, mid: 1 });
    n.pop(0.32); on(function (p) { say(t, p > 0.86 ? '“Leak under sink”' : typed('“Leak under sink”', p, 0.34, 0.12)); });
    var bar = card(g, 22, 86, 256, 52, { r: 18, line: 3, fill: C.charcoal, shadow: 4 });
    tile(bar.g, 'sink', 9, 8, 36, 36, { r: 8, line: 2 });
    [['keyboard', C.steelLight, null], ['mic', C.coral, 0.30], ['pencil', C.ochreLight, 0.62], ['tag', C.success, 0.50]].forEach(function (b, i) {
      var c = node(bar.g, 58 + i * 48, 8, 36, 36);
      var hot = circle(c.g, 18, 18, 18, b[1]); icon(c.g, b[0], 8, 8, 20, C.white, 2.300);
      show(hot, function (p) { return b[2] ? Math.max(0, 1 - Math.abs(p - b[2] - 0.04) / 0.07) : 0; });
      if (b[2]) c.press([b[2]]);
    });
    bar.rise(0.16);
    sticker(g, 84, 52, 'Leak', C.green, 13, { fill: C.white }).pop(0.54, { tilt: -6 });
  });

  S.video = small(function (g) {
    var v = windowed(g, 16, 14, 150, 120, { r: 16, fill: C.charcoal });
    var pan = node(v.in, 0, 0, 190, 120); pic(pan.g, 'sink', 0, 0, 190, 120);
    on(function (p) { pan.set({ x: -36 * track(p, [[0.24, 0], [0.70, 1], [0.90, 1], [0.97, 0]]) }); });
    var rec = node(v.in, 10, 10, 72, 22); rect(rec.g, 0, 0, 72, 22, 11, 'rgba(26,29,32,.85)');
    var d = circle(rec.g, 12, 11, 4.500, C.coral), time = text(rec.g, 22, 15.500, '', 12, { fill: C.white, w: 800 });
    on(function (p) {
      rec.set({ o: p > 0.22 && p < 0.92 ? 1 : 0 });
      d.setAttribute('opacity', p < 0.68 && Math.floor(p * 24) % 2 ? 0.25 : 1);
      say(time, '00:0' + Math.max(0, Math.min(8, Math.floor((p - 0.24) / 0.055))));
    });
    var b = roundIcon(g, 'video', 186, 56, 36); b.press([0.08]); ring(g, 182, 52, 44, 44, 0.08);
    on(function (p) { b.bg.setAttribute('fill', p > 0.09 && p < 0.94 ? C.coral : C.charcoal); });
    var sh = node(g, 234, 48, 52, 52); circle(sh.g, 26, 26, 26, C.white, 4); var core = rect(sh.g, 11, 11, 30, 30, 15, C.white);
    on(function (p) {
      var red = p > 0.10 && p < 0.94, going = p > 0.22 && p < 0.70, s = going ? 20 : 34;
      core.setAttribute('fill', red ? C.coral : C.white);
      core.setAttribute('x', 26 - s / 2); core.setAttribute('y', 26 - s / 2); core.setAttribute('width', s); core.setAttribute('height', s); core.setAttribute('rx', going ? 5 : s / 2);
      sh.set({ s: pressAll(p, [0.22, 0.70]) });
    });
    sticker(g, 200, 112, 'Saved', C.success, 13).pop(0.74);
    text(g, 236, 34, 'Tap to stop', 12, { w: 800, mid: 1, fill: C.muted }); show(g.lastChild, function (p) { return p > 0.28 && p < 0.70 ? 1 : 0; });
  });

  S.tray = small(function (g) {
    var v = windowed(g, 16, 14, 120, 120, { fill: C.charcoal, shadow: 0 });
    pic(v.in, 'cabinet', 0, 0, 120, 120);
    var gr = node(v.in, 0, 0, 120, 120); path(gr.g, 'M40 0V120M80 0V120M0 40H120M0 80H120', { stroke: C.white }); gr.pop(0.48, { twist: 0 });
    var lv = node(v.in, 10, 57, 100, 5); rect(lv.g, 0, 0, 100, 5, 2.5, C.success, 1);
    on(function (p) { var b = beat(p, 0.58); lv.set({ r: -12 * (1 - b.v), o: b.o }); });
    roundIcon(g, 'sliders', 250, 12, 38).press([0.10]); ring(g, 246, 8, 46, 46, 0.09);
    var t = card(g, 146, 62, 146, 60, { r: 14 }); t.drop(0.16);
    [['Grid', C.white], ['Guides', C.success], ['QR', C.ochreLight], ['Scan', C.steelLight]].forEach(function (c, i) {
      var n = node(t.g, 6 + i * 34, 8, 32, 44); rect(n.g, 2, 0, 28, 28, 8, c[1], 2.5); text(n.g, 16, 42, c[0], 10.500, { w: 800, mid: 1 }); n.pop(0.22 + 0.05 * i);
      if (i === 0) icon(n.g, 'grid', 8, 6, 16, C.ink, 2); else if (i === 1) path(n.g, 'M8 14H24M16 10V18'); else if (i === 2) path(n.g, 'M9 7h5v5h-5zM18 7h5v5h-5zM9 16h5v5h-5zM18 16h1M23 21h-1M22 16h1M18 21h1'); else path(n.g, 'M9 12V7H14M18 7H23V12M23 16V21H18M14 21H9V16');
    });
  });

  S.scan = small(function (g) {
    var v = windowed(g, 16, 14, 150, 120, { r: 16, fill: C.charcoal });
    rect(v.in, 0, 0, 150, 120, 0, '#C99A5B'); path(v.in, 'M0 30H150M0 66H150M0 100H150', { stroke: '#A97C42' });
    function page(p, x, y) { rect(p, x, y, 62, 84, 3, C.white, 2); text(p, x + 9, y + 18, 'INVOICE', 10, { w: 800 }); path(p, 'M' + (x + 9) + ' ' + (y + 30) + 'h42m-42 11h32m-32 11h42m-42 11h26', { stroke: C.doodle, 'stroke-width': 3 }); }
    var d = node(v.in, 44, 18, 62, 84); page(d.g, 0, 0); d.set({ r: -9 });
    var box = node(v.in, 38, 12, 74, 96), out = path(box.g, 'M0 16V4Q0 0 4 0H16M58 0H70Q74 0 74 4V16M74 80V92Q74 96 70 96H58M16 96H4Q0 96 0 92V80', { 'stroke-width': 4 });
    on(function (p) { var k = track(p, [[0.06, 0], [0.30, 1]]); box.set({ s: 1.35 - 0.35 * k, r: -9 * k, o: p > 0.92 ? 0 : 1 }); out.setAttribute('stroke', k > 0.98 ? C.success : C.white); });
    flash(v, [0.44]);
    var f = node(g, 206, 24, 62, 84); rect(f.g, 4, 4, 62, 84, 3, C.ink); page(f.g, 0, 0);
    on(function (p) { var b = beat(p, 0.48, 0.12); f.set({ x: -130 * (1 - b.v), r: -9 * (1 - b.v), o: b.o }); });
    tick(g, 252, 92, 30).pop(0.62);
    var s = sticker(g, 40, 106, 'Auto Capture', C.success, 12); s.pop(0.34);
  });

  S.watermark = small(function (g) {
    var c = card(g, 12, 12, 168, 56); folder(c.g, 10, 11, 34);
    text(c.g, 53, 26, 'Smith Kitchen', 14.500, { w: 800 }); text(c.g, 53, 43, 'Stack · 3 photos', 12, { fill: C.muted });
    var sw = card(g, 192, 12, 98, 40, { r: 12 }); text(sw.g, 10, 25, 'Logo', 13, { w: 800 });
    var tr = rect(sw.g, 50, 9, 38, 22, 11, C.doodle, 2), kn = circle(sw.g, 61, 20, 8, C.white, 2);
    on(function (p) { var k = track(p, [[0.10, 0], [0.14, 1], [0.88, 1], [0.96, 0]]); tr.setAttribute('fill', k > 0.5 ? C.success : C.doodle); kn.setAttribute('cx', 61 + 16 * k); });
    ring(g, 230, 8, 62, 48, 0.09);
    function logo(x, y, s, t) { var n = card(g, x, y, s, s, { r: s / 4, line: 2, shadow: 0, fill: C.coral }); text(n.g, s / 2, s * 0.7, 'A', s * 0.58, { w: 800, mid: 1, fill: C.white }); n.pop(t); }
    ['cabinet', 'sink', 'tiles'].forEach(function (k, i) {
      var x = 12 + i * 60, s = 0.32 + 0.09 * i;
      tile(g, k, x, 82, 54, 58, { r: 8 });
      logo(x + 30, 114, 20, s);
      var st = node(g, x + 4, 127, 24, 7); rect(st.g, 0, 0, 24, 7, 3.5, C.ink); on(function (p) { var b = beat(p, s + 0.02); st.set({ x: -16 * (1 - b.v), o: b.o }); });
    });
    sticker(g, 190, 96, 'Every photo', C.success, 13).pop(0.64, { tilt: -4 });
    sparkle(g, 272, 72, 18).pop(0.66);
  });

  /* ---------- Gallery ------------------------------------------------------- */
  S.tabs = small(function (g) {
    var k = function (p) { return track(p, [[0.24, 0], [0.32, 1], [0.88, 1], [0.96, 0]]); };
    var sw = card(g, 56, 10, 190, 40, { r: 20 }), hl = rect(sw.g, 5, 5, 90, 30, 15, C.coral, 2);
    on(function (p) { hl.setAttribute('x', r2(6 + 90 * k(p))); });
    text(sw.g, 50, 25, 'All', 15, { w: 800, mid: 1 }); text(sw.g, 140, 25, 'Stacks', 15, { w: 800, mid: 1 });
    ['cabinet', 'damp', 'sink', 'tiles', 'clean', 'doc'].forEach(function (d, i) {
      var t = tile(g, d, 14 + i * 47, 76, 40, 40, { r: 7, line: 2 }); on(function (p) { var a = 1 - k(p); t.set({ s: 0.4 + 0.6 * a, o: a }); });
    });
    [['Kitchen', C.steel], ['Roof', C.green], ['Bath', C.brick]].forEach(function (s, i) {
      var c = card(g, 14 + i * 94, 68, 84, 68); folder(c.g, 27, 9, 30, s[1]); text(c.g, 42, 57, s[0], 14, { w: 800, mid: 1 }); c.pop(0.36 + 0.06 * i);
    });
  });

  S.newstack = small(function (g) {
    roundIcon(g, 'plus', 250, 10, 38, C.coral).press([0.10]); ring(g, 246, 6, 46, 46, 0.09);
    var c = card(g, 30, 42, 206, 72, { r: 20, line: 3, shadow: 4 }); folder(c.g, 13, 13, 46, C.green);
    var t = text(c.g, 71, 36, '', 18, { w: 800 }); on(function (p) { say(t, p > 0.87 ? 'Oak St Roof' : typed('Oak St Roof', p, 0.28, 0.18)); });
    text(c.g, 71, 54, 'New stack', 12, { fill: C.muted }); c.pop(0.18);
    tick(g, 220, 94, 32).pop(0.58);
  });

  S.multi = small(function (g) {
    var ks = ['cabinet', 'sink', 'tiles', 'damp', 'doc', 'clean'];
    ks.forEach(function (k, i) {
      var x = 16 + (i % 3) * 56, y = 12 + Math.floor(i / 3) * 66;
      var t = tile(g, k, x, y, 50, 56);
      if (i < 3) {
        tick(t.g, 28, 4, 18, C.coral).pop(0.12 + i * 0.08);
        fly(tile(g, k, 226, 40, 34, 34, { r: 7, line: 2 }), x - 218, y - 29, 0.50 + i * 0.05);
      }
    });
    var f = node(g, 0, 0, 26, 26); circle(f.g, 13, 13, 12, 'rgba(252,94,86,.35)', 2.5, C.coral);
    on(function (p) { f.set({ x: track(p, [[0.06, 26], [0.12, 28], [0.32, 140]]), y: 30, o: p > 0.03 && p < 0.36 ? 1 : 0 }); });
    var d = node(g, 208, 26, 72, 72); folder(d.g, 5, 5, 62); on(function (p) { d.set({ s: 1 + 0.1 * Math.max(0, 1 - Math.abs(p - 0.70) / 0.08) }); });
    text(g, 244, 112, 'Smith Kitchen', 12.500, { w: 800, mid: 1 });
    sticker(g, 208, 6, '3 moved', C.success, 13).pop(0.72, { tilt: 4 });
  });

  /* ---------- Enrich -------------------------------------------------------- */
  S.markup = small(function (g) {
    var v = tile(g, 'damp', 16, 12, 172, 124, { r: 14 });
    pen(v.g, 'M84 14C130 8 152 38 134 66C112 94 52 88 46 56C42 30 66 16 96 18', 0.10, 0.20, { stroke: C.coral, 'stroke-width': 5 });
    pen(v.g, 'M22 108L50 82M50 82L36 84M50 82L48 96', 0.34, 0.10, { stroke: C.coral, 'stroke-width': 5 });
    var s = sticker(g, 84, 98, 'FAILED', C.brick, 15, { fill: C.white }); s.pop(0.58, { tilt: -8, twist: -20 });
    ['pencil', 'crop', 'smile', 'type', 'mosaic', 'sliders'].forEach(function (k, i) {
      var c = card(g, 206 + (i % 2) * 42, 14 + Math.floor(i / 2) * 42, 34, 34, { r: 10, shadow: 2 }); icon(c.g, k, 8, 8, 18, C.ink, 2.300);
      on(function (p) { var hot = (i === 0 && p > 0.06 && p < 0.48) || (i === 2 && p > 0.52 && p < 0.92); c.bg.setAttribute('fill', hot ? C.coral : C.white); });
    });
  });

  S.dictate = small(function (g) {
    var m = roundIcon(g, 'mic', 22, 24, 60, C.coral); m.press([0.06]); ring(g, 16, 18, 72, 72, 0.06);
    for (var i = 0; i < 5; i++) (function (i) {
      var b = rect(g, 29 + i * 10, 98, 6, 6, 3, C.coral);
      on(function (p) { var live = p > 0.08 && p < 0.60, h = live ? 8 + 20 * Math.abs(Math.sin(p * 46 + i * 1.300)) : 6; b.setAttribute('height', r2(h)); b.setAttribute('y', r2(114 - h / 2)); b.setAttribute('fill', live ? C.coral : C.doodle); });
    })(i);
    var c = card(g, 106, 20, 178, 84, { r: 18, line: 3, shadow: 4 });
    text(c.g, 14, 24, 'Note', 12, { fill: C.muted, w: 800 });
    var a = text(c.g, 14, 46, '', 15.500, { w: 800 }), b = text(c.g, 14, 67, '', 15.500, { w: 800 });
    on(function (p) { var end = p > 0.86 && p < 0.96; say(a, end ? 'Damp patch on the' : typed('Damp patch on the', p, 0.12, 0.22)); say(b, end ? 'north wall' : typed('north wall', p, 0.36, 0.16)); });
    sticker(g, 120, 112, 'Damp', C.steel, 13, { fill: C.white }).pop(0.66, { tilt: -4 });
    sticker(g, 194, 112, 'Follow up', C.ochreLight, 13).pop(0.72, { tilt: 3 });
  });

  /* ---------- Custom fields -------------------------------------------------- */
  S.fields = small(function (g) {
    function row(y, label, req) {
      var n = node(g, 16, y, 186, 30); n.bg = rect(n.g, 0, 0, 186, 30, 9, C.white, 2.5);
      text(n.g, 11, 20, label, 13, { w: 800 }); if (req) text(n.g, 11 + textWidth(label, 13) + 2, 20, '*', 14, { w: 800, fill: C.coral });
      n.val = text(n.g, 82, 20, '', 14); return n;
    }
    var a = row(10, 'Job #'), b = row(46, 'Room'), c = row(82, 'Status', 1);
    var warn = text(g, 18, 130, '“Status” is required', 12.500, { w: 800, fill: C.brick });
    var save = card(g, 218, 80, 70, 34, { r: 12 }), st = text(save.g, 35, 22, 'Save', 14, { w: 800, mid: 1 });
    on(function (p) {
      say(a.val, typed('2041', p, 0.14, 0.08)); say(b.val, typed('Kitchen', p, 0.30, 0.08));
      var blocked = p >= 0.46 && p < 0.66, saved = p >= 0.72 && p < 0.96;
      say(c.val, p >= 0.66 && p < 0.96 ? 'Done' : '');
      c.set({ x: p >= 0.46 && p < 0.54 ? Math.sin((p - 0.46) * 180) * 6 * (1 - (p - 0.46) / 0.08) : 0 });
      c.bg.setAttribute('stroke', blocked ? C.coral : C.ink); warn.setAttribute('opacity', blocked ? 1 : 0);
      say(st, saved ? '✓ Saved' : 'Save'); save.bg.setAttribute('fill', saved ? C.success : C.white); save.set({ s: pressAll(p, [0.46, 0.71]) });
    });
    sparkle(g, 270, 56, 20).pop(0.76);
  });

  /* ---------- Search --------------------------------------------------------- */
  S.search = small(function (g) {
    var box = card(g, 16, 8, 270, 36, { r: 18 }); icon(box.g, 'search', 12, 9, 18, C.ink, 3);
    var q = text(box.g, 38, 23.500, '', 15, { w: 800 }); on(function (p) { say(q, typed('leak', p, 0.05, 0.10)); });
    [['Stack', 66], ['Tags', 58], ['Date', 58]].reduce(function (x, c, i) {
      var n = node(g, x, 54, c[1], 24); n.bg = rect(n.g, 0, 0, c[1], 24, 12, C.white, 2); text(n.g, 11, 16, c[0], 11, { w: 800 }); icon(n.g, 'chevron', c[1] - 20, 7, 11, C.ink, 3.500);
      if (i === 1) { n.press([0.42]); on(function (p) { n.bg.setAttribute('fill', p > 0.43 && p < 0.95 ? C.coral : C.white); }); ring(g, x - 4, 50, c[1] + 8, 32, 0.42); }
      return x + c[1] + 8;
    }, 16);
    ['sink', 'cabinet', 'damp', 'tiles'].forEach(function (k, i) {
      var x = 16 + i * 69, t = tile(g, k, x, 88, 60, 52);
      if (i % 2) show(t.g, function (p) { return 1 - 0.75 * ramp(p, 0.18, 0.24); });
      if (i === 2) show(t.g, function (p) { return 1 - 0.75 * ramp(p, 0.48, 0.54); });
      if (i === 0) { var r = node(g, x - 5, 83, 70, 62); el('rect', { x: 2, y: 2, width: 66, height: 58, rx: 13, fill: 'none', stroke: C.coral, 'stroke-width': 3.500 }, r.g); r.pop(0.52); }
    });
    var s = sticker(g, 220, 50, '2 found', C.success, 12); s.pop(0.24); on(function (p) { say(s.label, p < 0.5 ? '2 found' : '1 found'); });
  });

  /* ---------- Share ---------------------------------------------------------- */
  S.zip = small(function (g) {
    ['cabinet', 'sink', 'tiles'].forEach(function (k, i) {
      tile(g, k, 16, 10 + i * 45, 42, 40, { r: 8 });
      fly(tile(g, k, 118, 52, 36, 36, { r: 8, line: 2 }), -100, -40 + i * 45, 0.08 + i * 0.08);
    });
    var z = card(g, 96, 24, 80, 96, { r: 14, line: 3, shadow: 4, fill: C.ochreLight });
    path(z.g, 'M40 4V56', { 'stroke-width': 9, stroke: C.ink, 'stroke-linecap': 'butt' }); path(z.g, 'M40 6V54', { 'stroke-width': 5, stroke: C.white, 'stroke-dasharray': '4 4', 'stroke-linecap': 'butt' });
    var pull = node(z.g, 32, 50, 16, 18); rect(pull.g, 0, 0, 16, 18, 4, C.white, 2.5);
    on(function (p) { pull.set({ y: -44 * track(p, [[0.36, 0], [0.48, 1], [0.90, 1], [0.97, 0]]) }); z.set({ s: 1 + 0.07 * Math.max(0, 1 - Math.abs(p - 0.40) / 0.12) }); });
    text(z.g, 40, 87, '.zip', 17, { w: 800, mid: 1 });
    path(g, 'M190 72H208M202 66L208 72L202 78', { 'stroke-width': 3 }); show(g.lastChild, function (p) { return beat(p, 0.52).o; });
    var s = card(g, 220, 42, 62, 58, { r: 16, fill: C.coral }); icon(s.g, 'share', 17, 14, 28, C.white, 2.600); s.pop(0.56);
    sticker(g, 212, 112, 'Shared', C.success, 13).pop(0.70, { tilt: -4 });
  });

  S.map = small(function (g) {
    var m = windowed(g, 14, 10, 270, 126, { r: 16, fill: '#DDEBDD' });
    rect(m.in, 178, -10, 60, 70, 10, '#CFE0F3'); rect(m.in, 24, 74, 58, 40, 8, '#C9E4CD');
    path(m.in, 'M-10 58H290M104 -10V140M-10 118L170 -10M196 58V140', { stroke: C.white, 'stroke-width': 11 });
    [[62, 28, C.steel, 0.10], [96, 40, C.steel, 0.17], [150, 26, C.green, 0.28], [208, 66, C.brick, 0.38], [232, 84, C.brick, 0.45]].forEach(function (q) {
      var n = node(m.in, q[0], q[1] - 12, 26, 34); path(n.g, 'M13 32C5 22 2 18 2 12A11 11 0 0 1 24 12C24 18 21 22 13 32Z', { fill: q[2], 'stroke-width': 2.5 }); circle(n.g, 13, 12.500, 4, C.white); n.drop(q[3], 60);
    });
    var s = card(g, 26, 92, 142, 36, { r: 12 }); folder(s.g, 7, 6, 24); text(s.g, 38, 23, 'Smith Kitchen', 13.500, { w: 800 }); s.rise(0.58);
    sticker(g, 146, 80, '2', C.coral, 12, { fill: C.white }).pop(0.66);
  });

  /* ---------- Compare & Replicate -------------------------------------------- */
  S.compare = small(function (g) {
    var pick = node(g, 17, 14, 268, 114);
    ['damp', 'cabinet', 'tiles', 'clean'].forEach(function (k, i) { var t = tile(pick.g, k, i * 70, 4, 58, 58); if (i === 0 || i === 3) tick(t.g, 42, -6, 22, C.coral).pop(i ? 0.16 : 0.08); });
    var b = card(pick.g, 75, 78, 118, 34, { r: 17, fill: C.coral }); icon(b.g, 'split', 14, 9, 16, C.white, 2.800); text(b.g, 69, 22, 'Compare', 15, { w: 800, mid: 1, fill: C.white }); b.press([0.32]);
    on(function (p) { var k = gone(p, 0.40); pick.set({ s: 0.9 + 0.1 * k, o: k }); });
    ring(g, 88, 87, 126, 44, 0.30);
    var c = windowed(g, 27, 14, 246, 114, { r: 12, shadow: 4 });
    [['damp', 'Before', '3 Dec', C.white], ['clean', 'After', '21 Dec', C.success]].forEach(function (q, i) {
      var x = i * 124; pic(c.in, q[0], x, 0, 122, 86); rect(c.in, x, 86, 124, 30, 0, q[3]); text(c.in, x + 18, 104, q[1], 13, { w: 800 }); text(c.in, x + 70, 104, q[2], 11, { fill: C.ink });
    });
    path(c.in, 'M0 86H246M123 0V114', { 'stroke-width': 2.5 }); c.pop(0.44, { twist: -4 });
    sticker(g, 226, 2, 'Saved', C.ochreLight, 13).pop(0.66, { tilt: 6 });
    sparkle(g, 12, 4, 18, C.coral).pop(0.70);
  });

  S.replicate = small(function (g) {
    var v = windowed(g, 16, 12, 130, 126, { fill: C.charcoal, shadow: 0 }), o = ghost(v.in, 0, 0, 130, 126, 6, 0.08, 0.50);
    on(function (p) { o.setAttribute('opacity', r2(0.45 * track(p, [[0, 0], [0.10, 1], [0.88, 1], [0.96, 0]]))); });
    flash(v, [0.60]);
    [['Direction', 0.20], ['Level', 0.34], ['Position', 0.48]].forEach(function (q, i) {
      var n = node(g, 164, 14 + i * 41, 122, 32); rect(n.g, 0, 0, 122, 32, 16, C.coral, 2.5);
      var ok = node(n.g, 0, 0, 122, 32); rect(ok.g, 0, 0, 122, 32, 16, C.success, 2.5); on(function (p) { var b = beat(p, q[1], 0.05); ok.set({ s: 0.2 + 0.8 * Math.min(1, b.v), o: b.o }); });
      var t = text(n.g, 61, 21, '', 14, { w: 800, mid: 1 }); on(function (p) { say(t, (beat(p, q[1], 0.05).o > 0.5 ? '✓ ' : '') + q[0]); });
    });
    sticker(g, 36, 112, 'Matched!', C.success, 14).pop(0.64, { tilt: -5 });
  });

  /* ---------- Settings, Premium, Privacy -------------------------------------- */
  S.filename = small(function (g) {
    tile(g, 'cabinet', 14, 14, 56, 56);
    var parts = [['Stack', C.steelLight, 'Smith-Kitchen'], ['Date', C.ochreLight, '_21-Dec'], ['Number', C.success, '_001']];
    parts.reduce(function (x, q, i) { var s = sticker(g, x, 28, q[0], q[1], 14); s.drop(0.10 + i * 0.14); return x + s.w + 7; }, 80);
    var c = card(g, 14, 90, 272, 42, { r: 14 }), t = text(c.g, 136, 27, '', 15.500, { w: 800, mid: 1 });
    on(function (p) { var s = ''; parts.forEach(function (q, i) { if (p > 0.96 ? false : p > 0.18 + i * 0.14) s += q[2]; }); say(t, (s || 'IMG_4821') + '.jpg'); c.set({ s: 1 + 0.03 * Math.max.apply(null, [0.18, 0.32, 0.46].map(function (k) { return Math.max(0, 1 - Math.abs(p - k) / 0.04); })) }); });
    tick(g, 266, 76, 28).pop(0.58);
  });

  S.privacy = small(function (g) {
    var ph = windowed(g, 40, 8, 84, 132, { r: 18, line: 3, shadow: 4 });
    rect(ph.in, 30, 8, 24, 5, 2.5, C.ink);
    ['cabinet', 'damp', 'sink', 'tiles', 'clean', 'doc'].forEach(function (k, i) { tile(ph.g, k, 11 + (i % 2) * 33, 22 + Math.floor(i / 2) * 34, 29, 29, { r: 6, line: 2 }).pop(0.04 + i * 0.04); });
    var cl = node(g, 186, 22, 92, 60); path(cl.g, 'M22 54A17 17 0 0 1 20 21A24 24 0 0 1 66 17A19 19 0 0 1 72 54Z', { fill: C.white, 'stroke-width': 3 });
    on(function (p) { cl.set({ x: Math.sin(p * Math.PI * 2) * 4 }); });
    pen(cl.g, 'M16 62L78 6', 0.40, 0.08, { stroke: C.coral, 'stroke-width': 6 });
    var l = card(g, 104, 88, 42, 42, { r: 13, fill: C.coral }); icon(l.g, 'lock', 10, 9, 22, C.white, 2.600); l.pop(0.52);
    sticker(g, 158, 98, 'Stays on phone', C.success, 13).pop(0.66);
  });

  /* ==========================================================================
     Running them: only what's on screen moves
     ========================================================================== */
  var list = [], raf = 0;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function draw(s, p) { for (var i = 0; i < s.ups.length; i++) s.ups[i](p); }
  function mount(host, name) {
    var def = S[name];
    if (!def) return;
    var old = host.__scene;
    if (old) list.splice(list.indexOf(old), 1);
    ups = [];
    var svg = el('svg', { viewBox: '0 0 ' + def.w + ' ' + def.h, 'aria-hidden': 'true', focusable: 'false' });
    def.build(svg);
    var s = { host: host, ups: ups, period: def.period * 1000, start: performance.now(), seen: old ? old.seen : false };
    ups = null;
    host.textContent = '';
    host.appendChild(svg);
    host.__scene = s;
    list.push(s);
    draw(s, STILL);
    kick();
  }
  function frame(now) {
    raf = 0;
    if (still) return;
    var any = false;
    list.forEach(function (s) { if (s.seen) { any = true; draw(s, (Math.max(0, now - s.start) % s.period) / s.period); } });
    if (any) raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf && !still) raf = requestAnimationFrame(frame); }

  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      var s = e.target.__scene;
      if (!s) return;
      if (e.isIntersecting && !s.seen) s.start = performance.now();
      s.seen = e.isIntersecting;
    });
    kick();
  }, { threshold: 0.2 }) : null;

  function start() {
    document.querySelectorAll('[data-scene]').forEach(function (h) {
      mount(h, h.getAttribute('data-scene'));
      if (io) io.observe(h); else h.__scene.seen = true;
    });
    kick();
  }

  window.GuideScenes = {
    names: Object.keys(S),
    show: mount,
    draw: function (p) { still = true; list.forEach(function (s) { draw(s, p); }); },
    isPaused: function () { return still; },
    setPaused: function (v) {
      still = v;
      list.forEach(function (s) { s.start = performance.now(); if (v) draw(s, STILL); });
      kick();
    }
  };

  start();
})();
