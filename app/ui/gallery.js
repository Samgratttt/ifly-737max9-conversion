'use strict';
// The picture wall, drawn on the GPU. Every picture is a bendable sheet; a mode ("stack", "row", "grid", "ring") says
// where each one belongs, and changing mode flies them from wherever they are to their new places.
const Gallery = (() => {
  const VS = `#version 300 es
  in vec2 p; uniform vec2 res, size; uniform vec3 pos; uniform float ry, bend, wave, persp, oy; out vec2 uv;
  void main() {
    float u = p.x * size.x, a = u * bend;
    float lx = abs(bend) < 1e-6 ? u : sin(a) / bend, lz = abs(bend) < 1e-6 ? 0. : (1. - cos(a)) / bend;
    lz += wave * 70. * cos(p.y * 3.1416) * cos(p.x * 3.1416);
    float y = p.y * size.y * (1. - abs(wave) * .05 * cos(p.x * 3.1416));
    float x = lx * cos(ry) - lz * sin(ry) + pos.x, z = lx * sin(ry) + lz * cos(ry) + pos.z;
    float w = (persp - z) / persp;
    gl_Position = vec4(x / res.x * 2., (-(pos.y + y) / res.y * 2.) + oy * w, 0., w);
    uv = p + .5;
  }`;
  const FS = `#version 300 es
  precision highp float; in vec2 uv; uniform sampler2D tex; uniform vec2 size, ptr; uniform float flip, alpha, ready, time, lens, round_, dark; out vec4 c;
  void main() {
    vec2 asp = vec2(size.x / size.y, 1.), d = (uv - ptr) * asp; float r = length(d);
    float m = lens * smoothstep(.42, 0., r);
    vec2 t = uv - d / asp * m * .22; if (flip > .5) t.x = 1. - t.x;
    vec3 col = texture(tex, t).rgb;
    float shine = smoothstep(.22, 0., abs(fract(time * .7) * 1.8 - .4 - uv.x + uv.y * .12));
    vec3 bone = mix(vec3(.925), vec3(.97), shine); bone = mix(bone, vec3(.14) + shine * .05, dark);
    col = mix(bone, col, ready);
    vec2 q = abs(uv - .5) * size - size * .5 + round_; float e = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - round_;
    float a = alpha * (1. - smoothstep(-.8, .8, e)); c = vec4(col * a, a);
  }`;
  const cv = document.getElementById('gl'), gl = cv.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
  const G = { items: [], mode: 'stack', pos: 2, goal: 2, speed: 0, box: null, onIndex: null, show: null, spin: 0, chosen: () => true };
  let upload = Promise.resolve(), prog, U = {}, count = 0, raf = 0, last = 0, dirty = true, changed = 0, still = 0, ptr = { x: 0, y: 0, on: 0, want: 0 }, drag = null, index = 2;
  const KEYS = ['x', 'y', 'z', 'w', 'ry', 'bend', 'a'];

  function init() {
    if (!gl) return;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
    for (const n of ['res', 'size', 'pos', 'ry', 'bend', 'wave', 'persp', 'oy', 'tex', 'ptr', 'flip', 'alpha', 'ready', 'time', 'lens', 'round_', 'dark']) U[n] = gl.getUniformLocation(prog, n);
    const X = 28, Y = 12, v = [];
    for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) v.push((i + a) / X - .5, (j + b) / Y - .5);
    count = v.length / 2;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'p'); const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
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
    return { x: (i - G.pos) * 10, y: 40, z: -900 - i * 8, w: W * .5, ry: (i - G.pos) * .12, bend: 0, a: 0 };
  }
  const ease = t => S.soft.at(t);
  function frame(now) {
    const dt = Math.min(.033, (now - last) / 1000 || .016), t = now / 1000; last = now;
    // the wall: pulled by hand, or sprung to its goal
    const before = G.pos;
    if (!drag) { const f = (G.goal - G.pos) * 90 - G.v * 16.5; G.v += f * dt; G.pos += G.v * dt; if (Math.abs(G.goal - G.pos) < .0004 && Math.abs(G.v) < .002) { G.pos = G.goal; G.v = 0; } }
    const raw = (G.pos - before) / dt; G.speed += (raw - G.speed) * Math.min(1, dt * 14);
    const near = Math.max(0, Math.min(G.items.length - 1, Math.round(G.pos)));
    if (near !== index) { const d = Math.sign(near - index); index = near; G.onIndex?.(near, d); }
    if (G.mode === 'ring') G.spin += dt * (calm.matches ? 0 : .35 + 2.6 * Math.exp(-(t - changed) * 1.3));
    ptr.on += (ptr.want - ptr.on) * Math.min(1, dt * 8);
    G.onFrame?.(G);
    let busy = !!drag || G.pos !== G.goal || Math.abs(G.speed) > .01 || G.mode === 'ring' || Math.abs(ptr.want - ptr.on) > .01 || ptr.moved; ptr.moved = false;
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
    const wave = G.mode === 'row' ? Math.max(-1, Math.min(1, G.speed * .16)) : 0;
    for (const it of list) {
      const v = it.v, h = v.w * 9 / 16;
      gl.uniform2f(U.size, v.w, h); gl.uniform3f(U.pos, v.x, v.y, v.z); gl.uniform1f(U.ry, v.ry); gl.uniform1f(U.bend, v.bend); gl.uniform1f(U.wave, wave);
      gl.uniform1f(U.flip, Math.cos(v.ry) < 0 ? 1 : 0); gl.uniform1f(U.alpha, v.a); gl.uniform1f(U.ready, it.ready * it.ready * (3 - 2 * it.ready)); gl.uniform1f(U.round_, Math.min(10, v.w * .025));
      const px = (ptr.x - vw / 2 - v.x) / v.w + .5, py = (ptr.y - cy - v.y) / h + .5;
      gl.uniform2f(U.ptr, px, py); gl.uniform1f(U.lens, G.mode === 'grid' || (G.mode === 'row' && it === G.items[index] && !drag) ? ptr.on : 0);
      if (it.tex) gl.bindTexture(gl.TEXTURE_2D, it.tex);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    }
  }
  function wake() { dirty = true; still = 0; if (!raf && G.box && G.items.length) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  Object.assign(G, {
    v: 0, wake, measure, cellsFor: cells, 
    load(items) { init(); G.items = items.map(i => ({ ...i, v: {}, from: {}, t0: 0, ready: 0, sel: 1, sv: 0 })); measure(); G.items.forEach((it, i) => { it.from = place(it, i); it.v = { ...it.from }; if (gl) texture(it); }); wake(); },
    set(mode, opt = {}) {
      Object.assign(G, opt); G.mode = mode; if (mode === 'grid') G.cells = cells(G.show ? G.show.length : G.items.length);
      changed = performance.now() / 1000;
      G.items.forEach((it, i) => { it.from = { ...it.v }; const far = mode === 'grid' ? (G.show ? Math.max(0, G.show.indexOf(it.id)) : i) : Math.abs(i - G.pos); it.t0 = changed + (opt.delay || 0) + far * .032; });
      wake();
    },
    go(i, jump) { G.goal = Math.max(0, Math.min(G.items.length - 1, i)); if (jump || calm.matches) { G.pos = G.goal; G.v = 0; } wake(); },
    pointer(x, y, on) { ptr.x = x; ptr.y = y; ptr.want = on && !calm.matches ? 1 : 0; ptr.moved = true; wake(); },
    grab(x) { drag = { x, pos: G.pos, at: performance.now(), v: 0, moved: 0 }; wake(); },
    pull(x) { if (!drag) return; const now = performance.now(), n = G.items.length - 1, step = G.box.W * 1.02; let p = drag.pos - (x - drag.x) / step; if (p < 0) p *= .3; if (p > n) p = n + (p - n) * .3; drag.v = .6 * drag.v + .4 * (p - G.pos) / Math.max(.004, (now - drag.at) / 1000); drag.at = now; drag.moved = Math.max(drag.moved, Math.abs(x - drag.x)); G.pos = p; wake(); },
    release() { if (!drag) return false; const d = drag; drag = null; const v = performance.now() - d.at > 90 ? 0 : d.v; G.v = Math.max(-14, Math.min(14, v)); G.go(Math.round(G.pos + G.v * .22)); return d.moved > 6; },
  });
  Object.defineProperties(G, { index: { get: () => index }, dragging: { get: () => !!drag } });
  return G;
})();
