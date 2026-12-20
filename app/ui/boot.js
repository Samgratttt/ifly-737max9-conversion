'use strict';
// The opening. It starts inside the mark, so the screen is black; the camera pulls out, a MAX 9 climbs through the 9 and cuts it
// in two, the name follows through the cut, the halves snap shut, and the mark flies to its place.
// One canvas, drawn as a function of time. Motion blur is real: every frame is the average of many moments.
const Boot = (() => {
  // the outline of the MAX 9 itself, 100 long, flying to the right
  const JET = new Path2D('M-49.6 -5.7 -49.31 -5.45 -46.41 -3.71 -43.44 -2.03 -40.97 -0.52 -40.81 -0.31 -40.85 -0.14 -41.02 0 -41.62 0.32 -41.75 0.44 -41.84 0.61 -41.86 0.77 -41.8 0.99 -41.69 1.15 -41.53 1.28 -41.11 1.52 -40.24 1.92 -38.19 2.62 -37.37 2.83 -36.38 2.84 -36.1 2.92 -35 3.76 -33.5 5.13 -33.26 5.28 -33.01 5.36 -32.42 5.36 -30.97 5.2 -30.63 5.24 -29.95 5.45 -29.33 5.55 -27.69 5.46 -27.32 5.48 -23.87 6.18 -19.81 6.86 -15.15 7.34 -12.96 7.46 -11.1 7.48 -8.63 7.36 -1.98 6.78 2.47 6.35 5.08 6.78 6.3 6.93 8.25 6.98 9.82 6.91 10.02 7 10.05 7.1 10.03 7.43 10.16 7.57 10.75 7.65 11.76 7.68 12.18 7.63 12.41 7.51 12.54 7.31 12.63 6.93 12.72 6.75 12.89 6.65 13.13 6.65 14.06 6.89 14.32 7.04 14.4 7.17 14.36 7.3 14.24 7.41 13.41 7.88 13.11 8.1 13.06 8.19 13.04 8.32 13.19 8.49 13.48 8.55 14.58 8.57 15.66 8.53 16.71 8.43 16.92 8.46 17.04 8.52 17.08 8.65 16.97 8.84 16.26 9.36 16.15 9.53 16.12 9.65 16.16 9.75 16.33 9.88 16.68 9.92 17.58 9.9 18.44 9.72 19.78 9.6 20.29 9.62 20.71 9.71 21.13 9.9 21.44 10.09 21.85 10.49 22.22 10.65 22.86 10.81 24.41 11.1 25.27 11.18 26.35 11.18 27.03 11.12 29.77 11.38 30.05 11.36 30.18 11.26 30.33 10.91 30.44 10.77 31.14 10.31 31.56 9.91 32.04 9.27 32.18 8.99 32.36 7.34 32.34 7.01 31.94 6.04 31.51 5.48 30.94 5.04 30.33 4.76 29.47 4.57 27.59 4.49 27.48 4.45 27.39 4.35 27.41 4.27 27.53 4.17 27.96 4.1 31.91 3.75 35.81 3.45 40.62 3.01 42.2 2.79 44.44 2.37 45.36 2.12 46.27 1.79 47.42 1.23 48.26 0.75 49.2 0.08 49.96 -0.6 50.25 -1 50.33 -1.19 50.37 -1.44 50.3 -1.84 50.17 -2.06 49.96 -2.29 49.31 -2.79 48.33 -3.42 47.49 -4.39 47.23 -4.59 46.69 -4.91 46.1 -5.19 45.31 -5.48 44.07 -5.83 42.55 -6.14 40.82 -6.31 38.65 -6.38 33.79 -6.29 19.43 -5.38 16.96 -5.27 15.54 -5.14 4.39 -4.45 1.19 -4.3 0.9 -4.34 -1.66 -5.27 -5.95 -6.94 -14.37 -10.34 -16.43 -11.21 -18.15 -11.81 -19.72 -12.47 -20.04 -12.69 -20.74 -13.29 -21.13 -13.67 -23.54 -16.8 -24.56 -18.2 -24.73 -18.34 -24.89 -18.32 -24.94 -18.23 -24.96 -18.04 -24.77 -17.12 -23.65 -14.42 -23.25 -13.33 -23.23 -13.21 -24.2 -12.6 -26.1 -11.5 -25.9 -11.05 -23.4 -11.7 -22.69 -11.99 -22.54 -11.97 -22.18 -11.81 -19.13 -10.12 -18.21 -9.68 -10.64 -5.71 -10.3 -5.51 -10.1 -5.27 -10.09 -5.07 -10.2 -4.92 -10.4 -4.77 -11 -4.46 -11.16 -4.33 -11.25 -4.1 -11.21 -3.7 -11.29 -3.58 -11.38 -3.53 -11.99 -3.42 -14.48 -3.3 -14.87 -3.36 -19.91 -4.68 -21.8 -5.26 -23.07 -5.81 -24.08 -6.5 -24.79 -7.22 -26.46 -9.47 -27.18 -10.33 -28.81 -12.58 -31.01 -15.46 -35.56 -21.72 -35.99 -22.17 -36.28 -22.37 -36.72 -22.51 -37.14 -22.55 -40.11 -22.46 -40.32 -22.41 -40.45 -22.35 -40.52 -22.25 -40.54 -22.11 -40.41 -21.2 -37.13 -3.68 -37.1 -3.34 -37.16 -3.16 -37.34 -3.07 -37.69 -3.12 -43.51 -4.83 -48.55 -6.4 -49.02 -6.48 -49.39 -6.46 -49.52 -6.4 -49.58 -6.31 -49.65 -6.02Z');
  const TOP = new Path2D(MARK[0]), LEG = new Path2D(MARK[1]), WHOLE = new Path2D('M16 36a34 34 0 1 0 68 0a34 34 0 1 0-68 0Z'), RIM = new Path2D('M40.59 66.91A34 34 0 1 1 83.84 47.65Z'), WLEG = new Path2D('M80.41 51.21 57.01 98H26.83L56.26 39.13Z');
  const A = 24 * Math.PI / 180, U = [Math.cos(A), -Math.sin(A)], N = [Math.sin(A), Math.cos(A)], MID = [52.3, 50], CUT = [50, 66];
  const PULL = 860, JET0 = 640, JET1 = 1660, OPEN = 1345, SHUT = 2130, HIT = 2270, FLY = 2590, END = 3210, SHUTTER = 24;
  const cl = t => Math.max(0, Math.min(1, t)), out = (t, p = 4) => 1 - (1 - cl(t)) ** p, io = (t, p) => (t = cl(t), t < .5 ? (2 * t) ** p / 2 : 1 - (2 - 2 * t) ** p / 2);
  const bounce = t => t <= 0 ? 0 : Math.exp(-t * 9) * Math.sin(t * 26);

  // in at full speed, slow inside the 9, out at full speed
  const jet = t => { const u = cl((t - JET0) / (JET1 - JET0)) * 2 - 1; return Math.sign(u) * Math.abs(u) ** 3.6 * 290 + u * 32; };
  const slide = t => { const u = cl((t - OPEN - 20) / (SHUT + 60 - OPEN)) * 2 - 1; return Math.sign(u) * Math.abs(u) ** 4.2 * 420 + u * 9; };
  function scene(c, t, W, H, to, dt = 0) {
    const M = H * .6 / 100;
    if (t < FLY) { c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); }
    // camera
    const k = out((t / PULL) ** 1.35, 4.2), punchy = t > HIT ? 1 + .11 * bounce((t - HIT) / 1000) : 1, settle = t > PULL * .7 && t < HIT ? 1 + .02 * Math.sin((t - PULL) / 900) : 1;
    let s = M * Math.exp(Math.log(60) * (1 - k)) * punchy * settle, fx = 27.6 + (MID[0] - 27.6) * k, fy = 36 + (MID[1] - 36) * k, rot = -2.3 * (1 - k), px = W / 2, py = H / 2;
    if (t >= FLY) { const f = cl((t - FLY) / (END - FLY)); px += (to.x - px) * io(f, 3.4); py += (to.y - py) * io(f, 2.2); s = M * Math.exp(Math.log(to.s / M) * io(f, 2.8)); }
    c.save(); c.translate(px, py); c.rotate(rot); c.scale(s, s); c.translate(-fx, -fy); c.fillStyle = '#000';
    const tail = jet(t) - 58;
    if (t < OPEN) { c.fill(WHOLE); c.fill(WLEG); c.fillStyle = '#fff'; c.beginPath(); c.arc(50, 36, 11, 0, 7); c.fill(); }
    else {
      // the halves part along the cut, and hold while the name goes through
      const d = t < SHUT ? out((t - OPEN) / 300, 5) * (1 + .1 * cl((t - OPEN) / (SHUT - OPEN))) : 1.1 * (1 - cl((t - SHUT) / (HIT - SHUT)) ** 3), a = 17 * d, b = 13 * d - (t < SHUT ? 2.5 * (1 - cl(d)) : 0);
      for (const [p, q] of [[TOP, 1], [LEG, -1]]) { c.save(); c.translate(U[0] * b * q - N[0] * a * q, U[1] * b * q - N[1] * a * q); c.fill(p, 'evenodd'); c.restore(); }
      if (d > .01 && t < HIT) {
        c.save(); c.translate(...CUT); c.rotate(-A); const h = Math.max(0, (a * 2 + 6) * .5 - 3.2 * cl(d * 4)); const end = t < JET1 ? tail : 900; c.beginPath(); c.rect(-900, -h, 900 + end, h * 2); c.clip(); c.fillStyle = '#000'; c.fillRect(-900, -h, 900 + end, h * 2);
        // the name: in at full speed, slow in the middle, out at full speed
        const x0 = slide(t), x1 = slide(t - dt), m = Math.max(1, Math.min(12, Math.ceil(Math.abs(x1 - x0) / .5)));
        c.fillStyle = '#fff'; c.font = '700 30px "Segoe UI Variable Display", "Segoe UI", sans-serif'; c.letterSpacing = '-1.4px'; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1 / m; for (let i = 0; i < m; i++) c.fillText('737 MAX 9', x0 + (x1 - x0) * i / m, 10.6); c.restore();
      }
    }
    if (t > JET0 && t < JET1) {                              // the aircraft: black over white, white over black, and the line it cuts
      const x = jet(t); c.save(); c.translate(...CUT); c.rotate(-A); c.globalCompositeOperation = 'difference'; c.fillStyle = '#fff';
      if (t < OPEN) c.fillRect(-900, -.8, 900 + tail, 1.6); c.translate(x, 1.5); c.rotate(-.035 - x * .0007); c.scale(1.36, 1.36); c.fill(JET); c.restore();
    }
    c.restore();
    if (t > HIT && t < FLY) for (let i = 0; i < 3; i++) {    // the blow, as outlines that run away
      const e = (t - HIT - i * 55) / 330; if (e <= 0 || e >= 1) continue; const z = M * (1 + (i + 1) * .3 * out(e, 3));
      c.save(); c.globalAlpha *= (1 - e) * .8; c.translate(px, py); c.scale(z, z); c.translate(-MID[0], -MID[1]); c.lineWidth = .7; c.strokeStyle = '#000'; c.stroke(RIM); c.stroke(LEG); c.restore();
    }
  }
  const moving = t => t < HIT + 40 || t >= FLY;
  function paint(cv, t, to, n = 14) {
    const c = cv.getContext('2d'), k = cv.width / innerWidth, W = innerWidth, H = innerHeight; c.setTransform(k, 0, 0, k, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    if (t >= FLY) { c.clearRect(0, 0, W, H); n = 20; c.globalCompositeOperation = 'lighter'; for (let i = 0; i < n; i++) { c.globalAlpha = 1 / n; scene(c, Math.max(FLY, t - SHUTTER * i / n), W, H, to); } return; }
    if (!moving(t)) return scene(c, t, W, H, to);
    const layer = paint.layer ||= document.createElement('canvas'); if (layer.width !== cv.width || layer.height !== cv.height) { layer.width = cv.width; layer.height = cv.height; } const l = layer.getContext('2d');
    for (let i = 0; i < n; i++) { l.setTransform(k, 0, 0, k, 0, 0); scene(l, Math.max(0, t - SHUTTER * i / n), W, H, to, SHUTTER / n); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1 / (i + 1); c.drawImage(layer, 0, 0); }
  }
  /** Plays it. `reveal` is called when the mark leaves the middle and the room shows behind it. */
  async function play(reveal) {
    const cv = $('boot'), mark = $('mark'); drawMark(mark); if (calm.matches) { cv.remove(); return reveal(); }
    const k = Math.min(devicePixelRatio || 1, 2); cv.width = Math.round(innerWidth * k); cv.height = Math.round(innerHeight * k);
    const r = mark.getBoundingClientRect(), z = r.width / 100, to = { x: r.left + MID[0] * z, y: r.top + MID[1] * z, s: z };
    let skip = false, shown = false; const hurry = () => { skip = true; }; for (const n of ['keydown', 'pointerdown']) addEventListener(n, hurry);
    mark.style.opacity = 0; document.body.classList.add('opening');
    await new Promise(done => {
      let t = 0, last = 0;
      const step = now => {
        t += last ? Math.min(34, now - last) : 0; last = now; if (skip && t < FLY) t = FLY;     // a busy PC makes it longer, never jumpy
        if (t >= FLY && !shown) { shown = true; reveal(); }
        paint(cv, Math.min(t, END), to); t < END + SHUTTER ? requestAnimationFrame(step) : done();
      };
      requestAnimationFrame(step);
    });
    mark.style.opacity = ''; cv.remove(); paint.layer = null; for (const n of ['keydown', 'pointerdown']) removeEventListener(n, hurry);
  }
  return { play, paint };
})();
