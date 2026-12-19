'use strict';
// The picture wall, drawn on the GPU. Every picture is a bendable sheet; a mode ("stack", "row", "grid", "ring") says
// where each one belongs, and changing mode flies them from wherever they are to their new places.
const Gallery = (() => {
  const VS = `#version 300 es
  in vec2 p; uniform vec2 res, size; uniform vec3 pos; uniform float ry, bend, persp, oy; out vec2 uv;
  void main() {
    float u = p.x * size.x, a = u * bend;
    float lx = abs(bend) < 1e-6 ? u : sin(a) / bend, lz = abs(bend) < 1e-6 ? 0. : (1. - cos(a)) / bend;
    float y = p.y * size.y;
    float x = lx * cos(ry) - lz * sin(ry) + pos.x, z = lx * sin(ry) + lz * cos(ry) + pos.z;
    float w = (persp - z) / persp;
    gl_Position = vec4(x / res.x * 2., (-(pos.y + y) / res.y * 2.) + oy * w, 0., w);
    uv = p + .5;
  }`;
  const FS = `#version 300 es
  precision highp float; in vec2 uv; uniform sampler2D tex; uniform vec2 size; uniform float flip, alpha, ready, time, round_, dark; out vec4 c;
  void main() {
    vec2 t = uv; if (flip > .5) t.x = 1. - t.x;
    vec3 col = texture(tex, t).rgb;
    float shine = smoothstep(.22, 0., abs(fract(time * .7) * 1.8 - .4 - uv.x + uv.y * .12));
    vec3 bone = mix(vec3(.925), vec3(.97), shine); bone = mix(bone, vec3(.14) + shine * .05, dark);
    col = mix(bone, col, ready);
    vec2 q = abs(uv - .5) * size - size * .5 + round_; float e = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - round_;
    float a = alpha * (1. - smoothstep(-.8, .8, e)); c = vec4(col * a, a);
  }`;
  const DUST_VS = `#version 300 es
  in vec3 tg; in vec4 sd; uniform vec2 res; uniform float persp, oy, H, y0, z0, ph, prog, time, ry, rx, burst, show, pulse, dpr, pull, hover; uniform vec2 mouse; out float v;
  void main() {
    float k = smoothstep(sd.x, sd.x + .05, prog * 1.05), e = k * k * (3. - 2. * k);
    float rad = H * (.62 + 1.75 * sd.y * sd.y) * (1. + (1. - show) * 1.6), ang = sd.z * 6.2832 + ph * 1.7 / (.45 + sd.y * 1.6) + e * 3.;
    vec3 disc = vec3(cos(ang) * rad, (sd.w - .5) * H * .2 * (1. - sd.y * .6) + sin(ang * 3. + sd.w * 6.) * H * .022, sin(ang) * rad);
    disc.y += disc.z * .3 - disc.x * .1;
    vec3 b = tg * H + H * .0035 * vec3(sin(time * 2.1 + sd.w * 50.), cos(time * 1.7 + sd.z * 50.), 0.);
    float d = length(b.xy) / H, w0 = (d - pulse * 1.15) * 7., hit = exp(-w0 * w0) * exp(-pulse * 1.5); b += normalize(b + .001) * hit * H * .16;
    b = vec3(b.x * cos(ry) + b.z * sin(ry), b.y, -b.x * sin(ry) + b.z * cos(ry)); b = vec3(b.x, b.y * cos(rx) - b.z * sin(rx), b.y * sin(rx) + b.z * cos(rx));
    vec3 q = mix(disc, b, e); q.y -= sin(e * 3.1416) * H * .3 * (sd.w - .25);
    float tw = pull * 5. * (1. - length(q.xz) / (H * 3.)); q.xz = vec2(q.x * cos(tw) - q.z * sin(tw), q.x * sin(tw) + q.z * cos(tw)); q *= 1. - .965 * pull;
    q *= 1. + burst * (1. + 6. * sd.y); q.x += burst * H * .5 * sin(sd.z * 40.); q.y += y0; q.z += z0;
    float w = (persp - q.z) / persp;
    vec2 away = q.xy / w - mouse; float r = length(away) / (H * .2); q.xy += away / (r * H * .2 + .5) * exp(-r * r) * H * .13 * hover * (1. - pull) * w;   // the points part around the pointer
    gl_Position = vec4(q.x / res.x * 2., -q.y / res.y * 2. + oy * w, 0., w);
    gl_PointSize = dpr * clamp((.9 + 1.5 * sd.w * sd.w) * mix(1.05, 1.55, e) / max(w, .2), .8, 6.);
    // light: the near side is brighter, and a bright band climbs through the finished part
    float near = clamp(b.z / H * 1.1 + .5, 0., 1.), band = (tg.y + .62 - fract(time * .34) * 1.5) * 9.; band = exp(-band * band) * e;
    gl_PointSize = min(gl_PointSize * (1. + band * .7 + hit * .5), 9. * dpr);
    v = show * (1. - burst) * mix(1., (.34 + .8 * near) + band * .8 + hit * .6, e) * mix(.28 + .5 * sd.w, .75 + .25 * sd.z, e);
  }`;
  const DUST_FS = `#version 300 es
  precision mediump float; in float v; out vec4 c; void main() { float r = length(gl_PointCoord - .5); float a = v * smoothstep(.5, .3, r); c = vec4(a); }`;
  const cv = document.getElementById('gl'), gl = cv.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
  const G = { items: [], mode: 'stack', pos: 2, goal: 2, speed: 0, dust: { on: false, p: 0, ph: 0, energy: 0, show: 0, burst: 0, going: false, pulse: -9, lx: 0, ly: 0 }, front: -1, box: null, onIndex: null, show: null, spin: 0, spinV: .35, zoom: 1, zoomTo: 1, panX: 0, panY: 0, chosen: () => true };
  let upload = Promise.resolve(), prog, U = {}, count = 0, raf = 0, last = 0, dirty = true, changed = 0, still = 0, ptr = { x: 0, y: 0, on: 0, want: 0 }, drag = null, index = 2;
  const KEYS = ['x', 'y', 'z', 'w', 'ry', 'bend', 'a'];

  function init() {
    if (!gl) return;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
    for (const n of ['res', 'size', 'pos', 'ry', 'bend', 'persp', 'oy', 'tex', 'flip', 'alpha', 'ready', 'time', 'round_', 'dark']) U[n] = gl.getUniformLocation(prog, n);
    const X = 28, Y = 12, v = [];
    for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) v.push((i + a) / X - .5, (j + b) / Y - .5);
    count = v.length / 2;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'p'); const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  let dust, D = {}, dustN = 0, dustVao;
  function initDust() {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o; };
    dust = gl.createProgram(); gl.attachShader(dust, sh(gl.VERTEX_SHADER, DUST_VS)); gl.attachShader(dust, sh(gl.FRAGMENT_SHADER, DUST_FS)); gl.linkProgram(dust);
    for (const n of ['res', 'persp', 'oy', 'H', 'y0', 'z0', 'ph', 'prog', 'time', 'ry', 'rx', 'burst', 'show', 'pulse', 'dpr', 'pull', 'hover', 'mouse']) D[n] = gl.getUniformLocation(dust, n);
    // the mark, as a cloud of points: some through its body, more along its edge so it reads sharply
    const N = 300, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), m = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); c.width = c.height = N; x.scale(N / 100, N / 100);
    drawMark(m, 1); for (const p of m.children) { const d = p.getAttribute('d'); if (d) x.fill(new Path2D(d), 'evenodd'); }
    const px = x.getImageData(0, 0, N, N).data, on = (a, b) => a >= 0 && b >= 0 && a < N && b < N && px[(b * N + a) * 4 + 3] > 127, all = [], edge = [];
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) if (on(a, b)) { all.push([a, b]); if (!on(a - 1, b) || !on(a + 1, b) || !on(a, b - 1) || !on(a, b + 1)) edge.push([a, b]); }
    dustN = 90000; const v = new Float32Array(dustN * 7);
    for (let i = 0; i < dustN; i++) {
      const rim = i % 5 < 2, [a, b] = (rim ? edge : all)[Math.floor(Math.random() * (rim ? edge : all).length)], yy = (b + Math.random()) / N, face = Math.random();
      const z = rim ? (Math.random() - .5) * .26 : face < .8 ? (face < .4 ? .13 : -.13) : (Math.random() - .5) * .26;
      v.set([(a + Math.random()) / N - .5, yy - .5, z, Math.max(0, Math.min(1, (1 - (yy - .02) / .96) * .9 + Math.random() * .1)), Math.random(), Math.random(), Math.random()], i * 7);
    }
    dustVao = gl.createVertexArray(); gl.bindVertexArray(dustVao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    for (const [n, s, o] of [['tg', 3, 0], ['sd', 4, 12]]) { const l = gl.getAttribLocation(dust, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 28, o); }
    gl.bindVertexArray(null);
  }
  const orbitR = () => Math.min(G.box.vw * .42, G.box.W * .78);
  function drawDust(t) {
    const { vw, vh, W, H, cy } = G.box, d = G.dust; gl.useProgram(dust); gl.bindVertexArray(dustVao);
    gl.uniform2f(D.res, vw, vh); gl.uniform1f(D.persp, W * 2.1); gl.uniform1f(D.oy, 1 - cy / vh * 2); gl.uniform1f(D.dpr, cv.width / vw);
    gl.uniform2f(D.mouse, ptr.x - vw / 2, ptr.y - cy); const set = { pull: d.pull, hover: calm.matches ? 0 : d.hover, H: H * 1.26, y0: H * .02, z0: -orbitR() * .45, ph: d.ph, prog: d.p, time: calm.matches ? 0 : t, ry: calm.matches ? 0 : Math.sin(t * .55) * .5 + d.lx * .5 + d.turn, rx: calm.matches ? 0 : d.ly * -.3, burst: d.burst, show: d.show, pulse: Math.min(5, t - d.pulse) };
    for (const k in set) gl.uniform1f(D[k], set[k]);
    gl.drawArrays(gl.POINTS, 0, dustN); gl.bindVertexArray(null); gl.useProgram(prog);
  }
  function texture(it) {
    const im = new Image(); im.src = `img/${it.pic}.webp`;
    im.decode().then(() => (upload = upload.then(() => new Promise(requestAnimationFrame)))).then(() => {
      it.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, it.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const ext = gl.getExtension('EXT_texture_filter_anisotropic'); if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      wake();
    }).catch(() => {});
  }
  function measure() {
    const vw = innerWidth, vh = innerHeight, low = parseFloat(getComputedStyle(document.getElementById('low')).height) || 230, dpr = Math.min(devicePixelRatio || 1, 2);
    if (cv.width !== Math.round(vw * dpr) || cv.height !== Math.round(vh * dpr)) { cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr); gl?.viewport(0, 0, cv.width, cv.height); }
    const room = vh - 60 - low - 22, W = Math.min(vw * .62, room * 16 / 9), H = W * 9 / 16;
    G.box = { vw, vh, low, W, H, x: (vw - W) / 2, y: 64 + (room - H) / 2, cy: 64 + room / 2 };
    wake();
  }
  /** Cells of the "all" view for n pictures, as screen rectangles of the picture itself. */
  function cells(n) {
    const { vw, vh, low, W } = G.box, L = 34, g = 22, cap = 42, go = Math.max(138, Math.min(190, vw * .136)), aw = vw - L - go - 44, ah = vh - low * .755 - 76; let best = { w: 0 };
    for (let c = 1; c <= 6; c++) { const r = Math.ceil(n / c), w = Math.min((aw - (c - 1) * g) / c, ((ah - (r - 1) * 8) / r - cap) * 16 / 9, W * .72); if (w > best.w + 1) best = { w, c, r }; }
    const { w, c, r } = best, h = w * 9 / 16, tall = r * (h + cap) + (r - 1) * 8, top = 72 + Math.max(0, (ah - tall) / 2);
    return Array.from({ length: n }, (_, i) => { const row = Math.floor(i / c); return { x: L + (i % c) * (w + g), y: top + row * (h + cap + 8), w, h, cap }; });
  }
  function place(it, i) {                                     // where picture i belongs now, relative to the centre of the wall
    const { W, vw, cy } = G.box;
    if (G.mode === 'row') {
      const R = W * 1.9, th = (i - G.pos) * (W * 1.055) / R;
      if (Math.abs(th) > 1.25) return { x: Math.sign(th) * R, y: 0, z: 0, w: W, ry: th, bend: 1 / R, a: 0 };
      return { x: R * Math.sin(th), y: 0, z: R * (1 - Math.cos(th)), w: W, ry: th, bend: 1 / R, a: 1 };
    }
    if (G.mode === 'grid') {
      const k = G.show ? G.show.indexOf(it.id) : i, c = k >= 0 && G.cells[k];
      if (!c) return { x: it.v.x || 0, y: (it.v.y || 0) + 60, z: -700, w: 120, ry: 0, bend: 0, a: 0 };
      return { x: c.x + c.w / 2 - vw / 2, y: c.y + c.h / 2 - cy, z: 0, w: c.w * (.84 + .16 * it.sel), ry: 0, bend: 0, a: 1 };
    }
    if (G.mode === 'ring') {
      const on = G.ring, n = on.length, k = on.indexOf(it.id);
      if (k < 0) return { x: 0, y: 0, z: -900, w: 60, ry: 0, bend: 0, a: 0 };
      const r = Math.min(vw * .4, W * .74), th = k / n * Math.PI * 2 + G.spin, w = Math.min(W * .5, n > 2 ? Math.PI * 2 * r / n * .92 : W * .5);
      return { x: r * Math.sin(th), y: Math.cos(th) * W * .085, z: r * Math.cos(th) - r * .45, w, ry: -th, bend: -1 / r, a: 1 };
    }
    if (G.mode === 'core') return { x: 0, y: 0, z: -orbitR() * .45, w: 26, ry: i * 1.3 + 5, bend: 0, a: 0 };   // all of it pulled into the 9
    if (G.mode === 'open') {                                  // one picture fills the window, whole; the wheel goes closer
      const { vh } = G.box, w = openWidth(), off = i - G.pos, here = i === index, z = here ? G.zoom : 1;
      return { x: off * (w + 40) - (here ? G.panX : 0), y: 60 + (vh - 76) / 2 - cy - (here ? G.panY : 0), z: 0, w: w * z, ry: 0, bend: 0, a: Math.abs(off) < 1.7 && (here || G.zoom < 1.02) ? 1 : 0 };
    }
    const q = i * 1.15, n = G.items.length;                     // waiting: a spiral far behind the page
    return { x: Math.cos(q) * W * 1.1, y: (i - n / 2) * 64, z: Math.sin(q) * W * .8 - W * 1.5, w: W * .5, ry: q + 1.6, bend: 0, a: 0 };
  }
  const openWidth = () => Math.min(G.box.vw, (G.box.vh - 76) * 16 / 9);
  const ease = t => S.soft.at(t);
  function frame(now) {
    const dt = Math.min(.033, (now - last) / 1000 || .016), t = now / 1000; last = now;
    // the wall: pulled by hand, or sprung to its goal
    const before = G.pos;
    if (!drag) { const f = (G.goal - G.pos) * 90 - G.v * 16.5; G.v += f * dt; G.pos += G.v * dt; if (Math.abs(G.goal - G.pos) < .0004 && Math.abs(G.v) < .002) { G.pos = G.goal; G.v = 0; } }
    const raw = (G.pos - before) / dt; G.speed += (raw - G.speed) * Math.min(1, dt * 14);
    const near = Math.max(0, Math.min(G.items.length - 1, Math.round(G.pos)));
    if (near !== index) { const d = Math.sign(near - index); index = near; G.onIndex?.(near, d); }
    if (G.mode === 'ring' && !drag) { G.spinV += ((calm.matches ? 0 : .35) - G.spinV) * Math.min(1, dt * 1.3); G.spin += dt * G.spinV; }
    const d = G.dust;
    if (d.on) {
      d.ph += dt * (.16 + d.energy * 1.5); d.show += ((d.going ? 1 : d.show) - d.show) * Math.min(1, dt * 2.6);
      d.lx += ((ptr.x / G.box.vw - .5) * 2 - d.lx) * Math.min(1, dt * 4); d.ly += ((ptr.y / G.box.vh - .5) * 2 - d.ly) * Math.min(1, dt * 4);
      // each finished part turns the 9 once around
      const tv = (d.turns * Math.PI * 2 - d.turn) * 22 - d.tv * 8.6; d.tv += tv * dt; d.turn += d.tv * dt;
      d.hover += (((ptr.x || ptr.y) && d.going ? 1 : 0) - d.hover) * Math.min(1, dt * 4); d.pull = d.pulling ? Math.min(1, d.pull + dt * (.5 + d.pull * 5.5)) : d.pull * Math.exp(-dt * 9);
      if (!d.going) { d.burst = Math.min(1, d.burst + dt * 1.5); if (d.burst >= 1) { d.on = false; dirty = true; } }
    }
    const k = Math.min(1, dt * 9); G.zoom += (G.zoomTo - G.zoom) * k; G.panX += ((ptr.x - G.box.vw / 2) * (G.zoomTo - 1) - G.panX) * k; G.panY += ((ptr.y - G.box.vh / 2) * (G.zoomTo - 1) - G.panY) * k;
    ptr.on += (ptr.want - ptr.on) * Math.min(1, dt * 8);
    G.onFrame?.(G);
    let busy = !!drag || G.pos !== G.goal || Math.abs(G.speed) > .01 || G.mode === 'ring' || G.mode === 'core' || d.on || Math.abs(G.zoomTo - G.zoom) > .001 || (G.mode === 'open' && G.zoom > 1.001) || Math.abs(ptr.want - ptr.on) > .01 || ptr.moved; ptr.moved = false;
    const list = [];
    G.items.forEach((it, i) => {
      const want = G.chosen(it.id) ? 1 : 0; it.sv += ((want - it.sel) * 420 - it.sv * 24) * dt; it.sel += it.sv * dt; if (Math.abs(want - it.sel) > .002 || Math.abs(it.sv) > .02) busy = true; else { it.sel = want; it.sv = 0; }
      const to = place(it, i), m = calm.matches ? 1 : ease(Math.max(0, t - it.t0));
      if (t - it.t0 < S.soft.end) busy = true;
      for (const k of KEYS) it.v[k] = it.from[k] + (to[k] - it.from[k]) * (k === 'a' ? Math.min(1, Math.max(0, (t - it.t0) * 3)) : m);
      if (it.tex && it.ready < 1) { it.ready = Math.min(1, it.ready + dt * 2.4); busy = true; } else if (!it.tex) busy = true;
      if (it.v.a > .003) list.push(it);
    });
    if (gl && (busy || dirty)) draw(list.sort((a, b) => a.v.z - b.v.z), t);
    dirty = false; still = busy ? 0 : still + 1;
    raf = still > 20 ? 0 : requestAnimationFrame(frame);
  }
  function draw(list, t) {
    const { vw, vh, W, cy } = G.box, dark = document.body.classList.contains('dark') ? 1 : 0;
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(prog);
    gl.uniform2f(U.res, vw, vh); gl.uniform1f(U.persp, W * 2.1); gl.uniform1f(U.oy, 1 - cy / vh * 2); gl.uniform1f(U.time, t); gl.uniform1f(U.dark, dark);
    let dusted = !G.dust.on;
    for (const it of list) {
      const v = it.v, h = v.w * 9 / 16;
      if (!dusted && v.z > -orbitR() * .45) { dusted = true; drawDust(t); gl.bindVertexArray(null); }
      gl.uniform2f(U.size, v.w, h); gl.uniform3f(U.pos, v.x, v.y, v.z); gl.uniform1f(U.ry, v.ry); gl.uniform1f(U.bend, v.bend);
      gl.uniform1f(U.flip, Math.cos(v.ry) < 0 ? 1 : 0); gl.uniform1f(U.alpha, v.a); gl.uniform1f(U.ready, it.ready * it.ready * (3 - 2 * it.ready)); gl.uniform1f(U.round_, Math.min(10, v.w * .025));
      if (it.tex) gl.bindTexture(gl.TEXTURE_2D, it.tex);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    }
    if (!dusted) drawDust(t);
  }
  function wake() { dirty = true; still = 0; if (!raf && G.box && G.items.length) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  Object.assign(G, {
    v: 0, wake, measure, cellsFor: cells, 
    load(items) { init(); G.items = items.map(i => ({ ...i, v: {}, from: {}, t0: 0, ready: 0, sel: 1, sv: 0 })); measure(); G.items.forEach((it, i) => { it.from = place(it, i); it.v = { ...it.from }; if (gl) texture(it); }); wake(); },
    set(mode, opt = {}) {
      Object.assign(G, opt); G.mode = mode; if (mode === 'grid') G.cells = cells(G.show ? G.show.length : G.items.length);
      changed = performance.now() / 1000; G.zoomTo = 1; if (mode === 'ring') G.spinV = calm.matches ? 0 : 3;
      G.items.forEach((it, i) => { it.from = { ...it.v }; const far = mode === 'grid' ? (G.show ? Math.max(0, G.show.indexOf(it.id)) : i) : Math.abs(i - G.pos); it.t0 = changed + (opt.delay || 0) + far * .032; });
      wake();
    },
    go(i, jump) { G.goal = Math.max(0, Math.min(G.items.length - 1, i)); if (jump || calm.matches) { G.pos = G.goal; G.v = 0; } wake(); },
    pointer(x, y, on) { ptr.x = x; ptr.y = y; ptr.want = on && !calm.matches ? 1 : 0; ptr.moved = true; wake(); },
    rise() { if (!gl) return; if (!dust) { initDust(); gl.useProgram(prog); } Object.assign(G.dust, { on: true, going: true, pull: 0, pulling: false, turn: 0, turns: 0, tv: 0, hover: 0, p: 0, show: 0, burst: 0, energy: 0, pulse: -9 }); wake(); },
    beat() { G.dust.pulse = performance.now() / 1000; },
    turn() { if (!calm.matches) G.dust.turns++; G.beat(); },
    implode() { G.dust.pulling = true; wake(); },
    scatter() { G.dust.pulling = G.dust.going = false; wake(); },
    closer(d) { G.zoomTo = Math.max(1, Math.min(4, G.zoomTo * (d < 0 ? 1.35 : 1 / 1.35))); if (G.zoomTo < 1.05) G.zoomTo = 1; wake(); },
    grab(x) { drag = { x, pos: G.pos, at: performance.now(), v: 0, moved: 0 }; wake(); },
    pull(x) { if (!drag) return; const now = performance.now(); if (G.mode === 'ring') { const d = (x - (drag.last ?? drag.x)) / (G.box.W * .9); drag.last = x; G.spin += d; G.spinV = .6 * G.spinV + .4 * d / Math.max(.004, (now - drag.at) / 1000); drag.at = now; drag.moved = Math.max(drag.moved, Math.abs(x - drag.x)); return wake(); } const n = G.items.length - 1, step = G.mode === 'open' ? openWidth() + 40 : G.box.W * 1.02; let p = drag.pos - (x - drag.x) / step; if (p < 0) p *= .3; if (p > n) p = n + (p - n) * .3; drag.v = .6 * drag.v + .4 * (p - G.pos) / Math.max(.004, (now - drag.at) / 1000); drag.at = now; drag.moved = Math.max(drag.moved, Math.abs(x - drag.x)); G.pos = p; wake(); },
    release() { if (!drag) return false; const d = drag; drag = null; if (G.mode === 'ring') { G.spinV = Math.max(-9, Math.min(9, G.spinV)); wake(); return d.moved > 6; } const v = performance.now() - d.at > 90 ? 0 : d.v; G.v = Math.max(-14, Math.min(14, v)); G.go(Math.round(G.pos + G.v * .22)); return d.moved > 6; },
  });
  Object.defineProperties(G, { index: { get: () => index }, dragging: { get: () => !!drag } });
  return G;
})();
