'use strict';
// A cloud of 110,000 points that can take any shape: the mark, or a number. Points without a place yet circle around it.
function Cloud(gl) {
  const N = 110000, VS = `#version 300 es
  in vec3 pa, pb; in vec4 sd; uniform vec2 res, mouse; uniform vec3 off, rot, eye; uniform float persp, oy, dpr, S, R, time, k, md, mw, wild, join, ph, burst, pull, show, pulse, hover, zoom; out float v;
  void main() {
    float m = clamp((k - sd.w * mw) / md, 0., 1.); m = m * m * (3. - 2. * m); float fly = sin(m * 3.1416);
    vec3 b = mix(pa, pb, m); float fa = sd.z * 6.2832 + b.y * 2., fz = sd.x * 2. - 1.; b += fly * wild * (.35 + sd.y) * 1.5 * vec3(sqrt(1. - fz * fz) * vec2(cos(fa), sin(fa)), fz);
    float sw = fly * wild * 5. * exp(-dot(b.xy, b.xy) * 1.5); b.xy = vec2(b.x * cos(sw) - b.y * sin(sw), b.x * sin(sw) + b.y * cos(sw));   // it swirls on its way
    float e = smoothstep(sd.x, sd.x + .05, join * 1.05);
    // the ones still waiting: a wide tilted disc
    float rad = R * (.5 + 1.6 * sd.y * sd.y) * (1. + (1. - show) * 1.6), ang = sd.z * 6.2832 + ph * 1.7 / (.45 + sd.y * 1.6) + e * 3.;
    vec3 disc = vec3(cos(ang) * rad, (sd.w - .5) * R * .16 * (1. - sd.y * .6) + sin(ang * 3. + sd.w * 6.) * R * .02, sin(ang) * rad); disc.y += disc.z * .3 - disc.x * .1;
    // the ones in place: they breathe, and a pulse runs through them
    b += .0035 * vec3(sin(time * 2.1 + sd.w * 50.), cos(time * 1.7 + sd.z * 50.), 0.);
    float d = length(b.xy), w0 = (d - pulse * 2.1) * 6., hit = exp(-w0 * w0) * exp(-pulse * 1.7); b += normalize(b + .001) * hit * .14;
    vec3 c = cos(rot), s = sin(rot);
    b = vec3(b.x * c.y + b.z * s.y, b.y, -b.x * s.y + b.z * c.y); b = vec3(b.x, b.y * c.x - b.z * s.x, b.y * s.x + b.z * c.x); b = vec3(b.x * c.z - b.y * s.z, b.x * s.z + b.y * c.z, b.z);
    float near = clamp(b.z * 1.5 + .5, 0., 1.), band = (pb.y + .62 - fract(time * .34) * 1.5) * 9.; band = exp(-band * band) * e * (1. - fly);
    vec3 q = mix(disc, (b - eye) * S * zoom + eye * S, e); q.y -= sin(e * 3.1416) * S * .3 * (sd.w - .25);
    float tw = pull * 5. * (1. - length(q.xz) / (S * 3.)); q.xz = vec2(q.x * cos(tw) - q.z * sin(tw), q.x * sin(tw) + q.z * cos(tw)); q *= 1. - .965 * pull;
    q *= 1. + burst * (1. + 6. * sd.y); q.x += burst * S * .5 * sin(sd.z * 40.); q += off;
    float w = (persp - q.z) / persp;
    vec2 away = q.xy / w - mouse; float r = length(away) / (S * .22); q.xy += away / (r * S * .22 + .5) * exp(-r * r) * S * .13 * hover * (1. - pull) * w;
    gl_Position = vec4(q.x / res.x * 2., -q.y / res.y * 2. + oy * w, 0., w);
    gl_PointSize = dpr * clamp((.9 + 1.5 * sd.w * sd.w) * mix(1.05, 1.5, e) * (1. + band * .7 + hit * .6) * mix(1., zoom, .35) / max(w, .2), .8, 9.);
    v = show * (1. - burst) * mix(.28 + .5 * sd.w, (.75 + .25 * sd.z) * (.34 + .8 * near + band * .8 + hit * .7 + fly * .25), e);
  }`, FS = `#version 300 es
  precision mediump float; in float v; out vec4 c; void main() { float r = length(gl_PointCoord - .5); c = vec4(v * smoothstep(.5, .3, r)); }`;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o; };
  const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  const U = {}; for (let i = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i--;) { const a = gl.getActiveUniform(prog, i); U[a.name] = [gl.getUniformLocation(prog, a.name), a.type]; }
  const A = new Float32Array(N * 3), B = new Float32Array(N * 3), seeds = new Float32Array(N * 4); for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  const vao = gl.createVertexArray(), bufs = {}; gl.bindVertexArray(vao);
  for (const [n, data, size] of [['pa', A, 3], ['pb', B, 3], ['sd', seeds, 4]]) { const l = gl.getAttribLocation(prog, n); bufs[n] = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufs[n]); gl.bufferData(gl.ARRAY_BUFFER, data, n === 'sd' ? gl.STATIC_DRAW : gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0); }
  gl.bindVertexArray(null);

  // points spread through a drawn shape, two in five along its rim so that it reads sharply; height 1, centred on 0
  const PX = 260, M = 24000, shapes = {};
  function scan(key, w, draw) {
    if (shapes[key]) return shapes[key];
    const cw = Math.ceil(PX * w), ch = Math.ceil(PX * 1.1), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = cw; c.height = ch; draw(x, cw, ch);
    const px = x.getImageData(0, 0, cw, ch).data, on = (a, b) => a >= 0 && b >= 0 && a < cw && b < ch && px[(b * cw + a) * 4 + 3] > 127, all = [], rim = [];
    for (let b = 0; b < ch; b++) for (let a = 0; a < cw; a++) if (on(a, b)) { all.push(a, b); if (!on(a - 1, b) || !on(a + 1, b) || !on(a, b - 1) || !on(a, b + 1)) rim.push(a, b); }
    const p = new Float32Array(M * 3);
    for (let i = 0; i < M; i++) {
      const edge = i % 5 < 2, from = edge ? rim : all, j = Math.floor(Math.random() * from.length / 2) * 2, side = Math.random();
      p[i * 3] = (from[j] + Math.random() - cw / 2) / PX; p[i * 3 + 1] = (from[j + 1] + Math.random() - ch / 2) / PX; p[i * 3 + 2] = edge || side > .8 ? (Math.random() - .5) * .24 : side < .4 ? .12 : -.12;
    }
    return shapes[key] = { p, w };
  }
  const pen = document.createElement('canvas').getContext('2d'), FONT = `700 ${PX * 1.36}px "Segoe UI Variable Display", "Segoe UI", sans-serif`; pen.font = FONT;
  const glyph = ch => { const w = pen.measureText(ch).width / PX * .97; return scan(ch, w, (x, cw, h) => { x.font = FONT; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText(ch, cw / 2, h * .955); }); };
  const mark = k => scan('mark' + k, 1, (x, cw, h) => { const m = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); drawMark(m, k); x.translate(0, (h - cw) / 2); x.scale(cw / 100, cw / 100); for (const p of m.children) { const d = p.getAttribute('d'); if (d && p.style.opacity !== '0') x.fill(new Path2D(d), 'evenodd'); } });

  const C = { t0: 0, md: .5, mw: .2, wild: .1 };
  const send = () => { for (const [n, d] of [['pa', A], ['pb', B]]) { gl.bindBuffer(gl.ARRAY_BUFFER, bufs[n]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); } };
  /** Each point keeps its place in a letter that stays, so only what changes moves. */
  function aim(list) {
    let x = -list.reduce((s, g) => s + g.w, 0) / 2; const at = list.map(g => { const c = x + g.w / 2; x += g.w; return c; }), n = list.length;
    for (let i = 0; i < N; i++) { const s = i % n, j = (i * 7 % M) * 3, p = list[s].p; B[i * 3] = p[j] + at[s]; B[i * 3 + 1] = p[j + 1]; B[i * 3 + 2] = p[j + 2]; }
  }
  /** Leave from wherever every point is at this moment. */
  function settle(now) {
    const k = now - C.t0;
    for (let i = 0; i < N; i++) { let m = Math.max(0, Math.min(1, (k - seeds[i * 4 + 3] * C.mw) / C.md)); m = m * m * (3 - 2 * m); for (let a = i * 3; a < i * 3 + 3; a++) A[a] += (B[a] - A[a]) * m; }
  }
  const list = s => s === '8' || s === '9 ' ? [mark(s === '8' ? 0 : 1)] : [...s].map(glyph);
  return Object.assign(C, {
    prepare() { for (const c of '0123456789%') glyph(c); },
    /** '8' and '9 ' are the mark; anything else is text. */
    to(shape, now, opt = {}) { settle(now); aim(list(shape)); Object.assign(C, { md: .5, mw: .2, wild: .1, t0: now }, opt); send(); },
    /** Start scattered in a wide shell around the shape. */
    from(shape, now, opt = {}) {
      aim(list(shape)); Object.assign(C, { md: .5, mw: .2, wild: .1, t0: now }, opt);
      for (let i = 0; i < N; i++) { const a = Math.random() * 6.2832, z = Math.random() * 2 - 1, r = 1.6 + Math.random() * 3.2, q = Math.sqrt(1 - z * z); A[i * 3] = Math.cos(a) * q * r; A[i * 3 + 1] = Math.sin(a) * q * r * .7; A[i * 3 + 2] = z * r; }
      send();
    },
    draw(u, now) {
      gl.useProgram(prog); gl.bindVertexArray(vao); u.k = now - C.t0; u.md = C.md; u.mw = C.mw; u.wild = C.wild;
      for (const n in U) { const [l, t] = U[n], x = u[n]; t === gl.FLOAT ? gl.uniform1f(l, x) : t === gl.FLOAT_VEC2 ? gl.uniform2f(l, ...x) : gl.uniform3f(l, ...x); }
      gl.drawArrays(gl.POINTS, 0, N); gl.bindVertexArray(null);
    },
  });
}
