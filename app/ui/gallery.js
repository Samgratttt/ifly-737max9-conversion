'use strict';
// The picture wall, drawn on the GPU. Every picture is a bendable sheet; a mode ("stack", "row", "grid", "ring") says
// where each one belongs, and changing mode flies them from wherever they are to their new places.
const Gallery = (() => {
  const VS = `#version 300 es
  in vec2 p; uniform vec2 res, size; uniform vec3 pos; uniform float ry, bend, persp, oy, pad; out vec2 uv;
  void main() {
    vec2 s = size + 2. * pad; float u = p.x * s.x, a = u * bend;
    float lx = abs(bend) < 1e-6 ? u : sin(a) / bend, lz = abs(bend) < 1e-6 ? 0. : (1. - cos(a)) / bend;
    float y = p.y * s.y;
    float x = lx * cos(ry) - lz * sin(ry) + pos.x, z = lx * sin(ry) + lz * cos(ry) + pos.z;
    float w = (persp - z) / persp;
    gl_Position = vec4(x / res.x * 2., (-(pos.y + y) / res.y * 2.) + oy * w, 0., w);
    uv = p * s / size + .5;
  }`;
  const FS = `#version 300 es
  precision highp float; in vec2 uv; uniform sampler2D tex; uniform vec2 size; uniform vec3 view; uniform vec4 mo; uniform float flip, alpha, ready, time, round_, dark, coat; uniform sampler2D was; out vec4 c;
  // the new paint runs over the jet from nose to tail: what lies ahead of its edge is still the old one, and only the edge itself is out of focus
  vec3 repaint(vec2 t, float soft) {
    vec2 at = view.xy + t * view.z; float edge = mix(-.1, 1.25, coat), d = at.x + at.y * .22 - .11 - edge, near = exp(-d * d / .012) * smoothstep(0., .15, coat) * (1. - smoothstep(.85, 1., coat));
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); vec3 sum = vec3(0.);
    for (int i = 0; i < 18; i++) { float k = (float(i) + grain) / 18. - .5, a = float(i) * 2.399963 + grain * 6.283; vec2 o = near * (vec2(k * .11, 0.) + sqrt((float(i) + .5) / 18.) * .011 * vec2(cos(a), 1.78 * sin(a)));
      float n = 1. - smoothstep(-.045, .045, d + o.x); vec2 q = at + o; sum += mix(textureLod(was, q, soft + near * 2.2).rgb, textureLod(tex, q + vec2(.02 * near, 0.), soft + near * 2.2).rgb, n); }
    return sum / 18. + vec3(.10) * exp(-d * d / .0011);
  }
  vec4 tap(vec2 uv, float soft) {
    vec2 t = clamp(uv, 0., 1.); if (flip > .5) t.x = 1. - t.x;
    vec3 col = texture(tex, view.xy + t * view.z, soft).rgb;
    if (coat < 1.) col = repaint(t, soft);
    float shine = smoothstep(.22, 0., abs(fract(time * .7) * 1.8 - .4 - uv.x + uv.y * .12));
    vec3 bone = mix(vec3(.925), vec3(.97), shine); bone = mix(bone, vec3(.14) + shine * .05, dark);
    col = mix(bone, col, ready);
    vec2 q = abs(uv - .5) * size - size * .5 + round_; float e = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - round_;
    float a = 1. - smoothstep(-.8, .8, e); return vec4(col * a, a);
  }
  // mo: how far it moves (x, y) and grows (z) while the shutter is open, and how far it is out of focus (w)
  void main() {
    float much = length(mo.xy) + abs(mo.z) * size.x * .5 + mo.w * 2.; if (much < .7) { c = tap(uv, 0.) * alpha; return; }
    const int N = 28; float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), soft = clamp(log2(much / 14.), 0., 3.5); vec4 sum = vec4(0.);
    for (int i = 0; i < N; i++) { float k = (float(i) + grain) / float(N) - .5, a = float(i) * 2.399963 + grain * 6.283; vec2 d = mo.xy * k + (uv - .5) * size * mo.z * k + sqrt((float(i) + .5) / float(N)) * mo.w * vec2(cos(a), sin(a)); sum += tap(uv + d / size, soft); }
    c = sum / float(N) * alpha;
  }`;
  const cv = document.getElementById('gl'), gl = cv.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
  const G = { items: [], mode: 'stack', pos: 2, goal: 2, speed: 0, front: -1, box: null, onIndex: null, show: null, spin: 0, spinV: .35, zoom: 1, zoomTo: 1, panX: 0, panY: 0, chosen: () => true };
  let upload = Promise.resolve(), prog, U = {}, count = 0, raf = 0, last = 0, dirty = true, changed = 0, still = 0, ptr = { x: 0, y: 0, on: 0, want: 0 }, drag = null, index = 2;
  const KEYS = ['x', 'y', 'z', 'w', 'ry', 'bend', 'a'];

  function init() {
    if (!gl) return;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
    for (const n of ['res', 'size', 'pos', 'ry', 'bend', 'persp', 'oy', 'tex', 'flip', 'alpha', 'ready', 'time', 'round_', 'dark', 'view', 'mo', 'pad', 'coat', 'was']) U[n] = gl.getUniformLocation(prog, n);
    const X = 28, Y = 12, v = [];
    for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) v.push((i + a) / X - .5, (j + b) / Y - .5);
    count = v.length / 2;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'p'); const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  // a picture that moves: painted on a canvas, sent to the GPU whenever it has changed
  function live(it, dt, i) {
    if (it.live.wait) return false;                           // its picture is still loading
    const on = G.chosen(it.id) && (G.mode !== 'row' || (i === index && Math.abs(G.pos - i) < .3));
    const did = it.live.step(dt, on && !document.body.classList.contains('booting'), G.mode === 'row' ? G.speed * .5 : 0);
    if (it.tex && (!did || did === 'view')) return !!did;     // moving in needs no new picture, only another part of it
    if (!gl) return false;
    if (it.live.fresh) { if (it.was) gl.deleteTexture(it.was); it.was = it.tex; it.tex = null; }     // the old paint stays until the new one has run over it
    if (!it.tex) { it.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, it.tex); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    gl.bindTexture(gl.TEXTURE_2D, it.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, it.live.cv); gl.generateMipmap(gl.TEXTURE_2D); return true;
  }
  function texture(it) {
    if (it.live) return;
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
    const sw = Math.min(vw * .56 - 34, room * 16 / 9); G.side = { x: 34, y: 64 + (room - sw * 9 / 16) / 2, W: sw, H: sw * 9 / 16 };
    wake();
  }
  /** Cells of the "all" view for n pictures, as screen rectangles of the picture itself. */
  function cells(n) {
    const { vw, vh, low, W } = G.box, L = 34, g = 22, cap = 42, go = Math.max(138, Math.min(190, vw * .136)), aw = vw - L - go - 44, ah = vh - low * .755 - 76; let best = { w: 0 };
    for (let c = 1; c <= 6; c++) { const r = Math.ceil(n / c), w = Math.min((aw - (c - 1) * g) / c, ((ah - (r - 1) * 8) / r - cap) * 16 / 9, W * .72); if (w > best.w + 1) best = { w, c, r }; }
    const { w, c, r } = best, h = w * 9 / 16, tall = r * (h + cap) + (r - 1) * 8, top = 72 + Math.max(0, (ah - tall) / 2);
    return Array.from({ length: n }, (_, i) => { const row = Math.floor(i / c); return { x: L + (i % c) * (w + g), y: top + row * (h + cap + 8), w, h, cap }; });
  }
  // while it installs the pictures keep their places, unseen
  function place(it, i) {
    if (G.mode === 'core') { G.mode = 'row'; const v = place(it, i); G.mode = 'core'; v.a = 0; return v; }                                     // where picture i belongs now, relative to the centre of the wall
    const { W, vw, cy } = G.box;
    if (G.mode === 'row') {
      const R = W * 1.9, th = (i - G.pos) * (W * 1.055) / R;
      if (Math.abs(th) > 1.25) return { x: Math.sign(th) * R, y: 0, z: 0, w: W, ry: th, bend: 1 / R, a: 0 };
      return { x: R * Math.sin(th), y: 0, z: R * (1 - Math.cos(th)), w: W, ry: th, bend: 1 / R, a: 1 };
    }
    if (G.mode === 'side') {                                  // beside the list of registrations
      const b = G.side, off = i - G.pos;
      const c = G.apart, k = c ? c.ids.indexOf(it.id) : -1;
      if (k >= 0 && it.id !== c.hero) { const o = c.at[k], h = c.at[c.ids.indexOf(c.hero)] || o, dx = o.x - h.x, dy = o.y - h.y, d = Math.hypot(dx, dy) || 1; return { x: o.x + o.w / 2 - vw / 2 + dx / d * W * .5, y: o.y + o.h / 2 - cy + dy / d * W * .34, z: W * 1.05, w: o.w, ry: -dx / d * .35, bend: 0, a: 0 }; }   // the others rush past the camera, away from the one that was chosen
      return { x: b.x + b.W / 2 - vw / 2 + off * (vw + b.W), y: b.y + b.H / 2 - cy, z: 0, w: b.W, ry: 0, bend: 0, a: Math.abs(off) < .5 ? 1 : 0 };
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
    const k = Math.min(1, dt * 9); G.zoom += (G.zoomTo - G.zoom) * k; G.panX += ((ptr.x - G.box.vw / 2) * (G.zoomTo - 1) - G.panX) * k; G.panY += ((ptr.y - G.box.vh / 2) * (G.zoomTo - 1) - G.panY) * k;
    ptr.on += (ptr.want - ptr.on) * Math.min(1, dt * 8);
    G.onFrame?.(G);
    let busy = !!drag || G.pos !== G.goal || Math.abs(G.speed) > .01 || G.mode === 'ring' || Math.abs(G.zoomTo - G.zoom) > .001 || (G.mode === 'open' && G.zoom > 1.001) || Math.abs(ptr.want - ptr.on) > .01 || ptr.moved; ptr.moved = false;
    const list = [];
    G.items.forEach((it, i) => {
      const want = G.chosen(it.id) ? 1 : 0; it.sv += ((want - it.sel) * 420 - it.sv * 24) * dt; it.sel += it.sv * dt; if (Math.abs(want - it.sel) > .002 || Math.abs(it.sv) > .02) busy = true; else { it.sel = want; it.sv = 0; }
      const to = place(it, i), m = calm.matches ? 1 : ease(Math.max(0, t - it.t0));
      if (t - it.t0 < S.soft.end) busy = true;
      for (const k of KEYS) it.v[k] = it.from[k] + (to[k] - it.from[k]) * (k === 'a' ? Math.min(1, Math.max(0, (t - it.t0) * 3)) : m);
      if (it.turn && m < 1) { const q = Math.sin(Math.PI * Math.max(0, m)); it.v.bend += it.turn * q * .8 / it.v.w; it.v.ry += it.turn * q * .3; it.v.z += q * W0() * .22; }   // the chosen one leans into its way
      if (shutter(it, dt, t)) busy = true;
      if (it.tex && it.ready < 1) { it.ready = Math.min(1, it.ready + dt * 2.4); busy = true; } else if (!it.tex) busy = true;
      if (it.v.a > .003) { list.push(it); if (it.live && live(it, dt, i)) busy = true; }
    });
    if (gl && (busy || dirty)) draw(list.sort((a, b) => a.v.z - b.v.z), t);
    dirty = false; still = busy ? 0 : still + 1;
    raf = still > 20 ? 0 : requestAnimationFrame(frame);
  }
  const W0 = () => G.box.W;
  /** A real shutter: what moves is smeared by its speed on screen, and what is off the plane of the page is out of focus. */
  function shutter(it, dt, t) {
    const v = it.v, P = G.box.W * 2.1, s = P / Math.max(P * .2, P - v.z), now = [v.x * s, v.y * s, v.w * s], old = it.shot; it.shot = now; it.mo ??= [0, 0, 0, 0];
    const flying = !calm.matches && t >= it.t0 && t - it.t0 < 1 && (G.mode === 'side' || G.mode === 'grid' || G.mode === 'row') && G.speed < .5, k = .021 / dt, f = Math.min(1, dt * 30), lim = (n, m) => Math.max(-m, Math.min(m, n));
    const to = flying && old ? [lim((now[0] - old[0]) * k / s, 260), lim((now[1] - old[1]) * k / s, 260), lim((now[2] - old[2]) / now[2] * k, .7), G.mode === 'row' ? 0 : Math.min(26, Math.abs(v.z) * .04)] : [0, 0, 0, 0];
    let any = false; it.mo = it.mo.map((o, i) => { const n = o + (to[i] - o) * f; if (Math.abs(n) > (i === 2 ? .002 : .3)) { any = true; return n; } return 0; }); return any;
  }
  function draw(list, t) {
    const { vw, vh, W, cy } = G.box, dark = document.body.classList.contains('dark') ? 1 : 0;
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(prog);
    gl.uniform2f(U.res, vw, vh); gl.uniform1f(U.persp, W * 2.1); gl.uniform1f(U.oy, 1 - cy / vh * 2); gl.uniform1f(U.time, t); gl.uniform1f(U.dark, dark);
    for (const it of list) {
      const v = it.v, h = v.w * 9 / 16;
      gl.uniform2f(U.size, v.w, h); gl.uniform3f(U.pos, v.x, v.y, v.z); gl.uniform1f(U.ry, v.ry); gl.uniform1f(U.bend, v.bend);
      gl.uniform1f(U.flip, Math.cos(v.ry) < 0 ? 1 : 0); gl.uniform1f(U.alpha, v.a); gl.uniform1f(U.ready, it.ready * it.ready * (3 - 2 * it.ready)); gl.uniform1f(U.round_, Math.min(10, v.w * .025)); const o = it.mo || [0, 0, 0, 0]; gl.uniform4fv(U.mo, o); gl.uniform1f(U.pad, Math.ceil(Math.hypot(o[0], o[1]) / 2 + Math.abs(o[2]) * v.w / 4 + o[3]));
      gl.uniform3fv(U.view, it.live?.view || [0, 0, 1]); const co = it.was ? it.live.coat : 1; gl.uniform1f(U.coat, co * co * (3 - 2 * co)); gl.uniform1i(U.was, 1); if (it.was) { if (co < 1) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, it.was); gl.activeTexture(gl.TEXTURE0); } else { gl.deleteTexture(it.was); it.was = null; } } if (it.tex) gl.bindTexture(gl.TEXTURE_2D, it.tex);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    }
  }
  function wake() { dirty = true; still = 0; if (!raf && G.box && G.items.length) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  Object.assign(G, {
    v: 0, wake, measure, cellsFor: cells, 
    load(items) { init(); G.items = items.map(i => ({ ...i, v: {}, from: {}, t0: 0, ready: 0, sel: 1, sv: 0 })); measure(); G.items.forEach((it, i) => { it.from = place(it, i); it.v = { ...it.from }; if (gl) texture(it); }); wake(); },
    set(mode, opt = {}) {
      Object.assign(G, opt); G.mode = mode; if (mode === 'grid') G.cells = cells(G.show ? G.show.length : G.items.length);
      changed = performance.now() / 1000; G.zoomTo = 1; if (mode === 'ring') G.spinV = calm.matches ? 0 : 3;
      G.items.forEach((it, i) => { it.from = { ...it.v }; const far = mode === 'grid' ? (G.show ? Math.max(0, G.show.indexOf(it.id)) : i) : Math.abs(i - G.pos); it.t0 = changed + (opt.delay || 0) + (opt.hold || 0) + (it.id === opt.hero ? 0 : opt.hero ? .02 + (i % 4) * .025 : far * .032); it.turn = it.id === opt.hero && !calm.matches ? opt.turn : 0; });
      wake();
    },
    go(i, jump) { G.goal = Math.max(0, Math.min(G.items.length - 1, i)); if (jump || calm.matches) { G.pos = G.goal; G.v = 0; const d = Math.sign(G.goal - index); if (d) { index = G.goal; G.onIndex?.(index, d); } } wake(); },
    pointer(x, y, on) { ptr.x = x; ptr.y = y; ptr.want = on && !calm.matches ? 1 : 0; ptr.moved = true; wake(); },
    closer(d) { G.zoomTo = Math.max(1, Math.min(4, G.zoomTo * (d < 0 ? 1.35 : 1 / 1.35))); if (G.zoomTo < 1.05) G.zoomTo = 1; wake(); },
    grab(x) { drag = { x, pos: G.pos, at: performance.now(), v: 0, moved: 0 }; wake(); },
    pull(x) { if (!drag) return; const now = performance.now(); if (G.mode === 'ring') { const d = (x - (drag.last ?? drag.x)) / (G.box.W * .9); drag.last = x; G.spin += d; G.spinV = .6 * G.spinV + .4 * d / Math.max(.004, (now - drag.at) / 1000); drag.at = now; drag.moved = Math.max(drag.moved, Math.abs(x - drag.x)); return wake(); } const n = G.items.length - 1, step = G.mode === 'open' ? openWidth() + 40 : G.box.W * 1.02; let p = drag.pos - (x - drag.x) / step; if (p < 0) p *= .3; if (p > n) p = n + (p - n) * .3; drag.v = .6 * drag.v + .4 * (p - G.pos) / Math.max(.004, (now - drag.at) / 1000); drag.at = now; drag.moved = Math.max(drag.moved, Math.abs(x - drag.x)); G.pos = p; wake(); },
    release() { if (!drag) return false; const d = drag; drag = null; if (G.mode === 'ring') { G.spinV = Math.max(-9, Math.min(9, G.spinV)); wake(); return d.moved > 6; } const v = performance.now() - d.at > 90 ? 0 : d.v; G.v = Math.max(-14, Math.min(14, v)); G.go(Math.round(G.pos + G.v * .22)); return d.moved > 6; },
  });
  Object.defineProperties(G, { index: { get: () => index }, dragging: { get: () => !!drag } });
  return G;
})();
