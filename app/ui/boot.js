'use strict';
// The opening. It starts inside the mark, so the screen is black; the camera pulls out and the mark turns out to be the tip of a
// wing. The aircraft behind it grows from a MAX 7 into a MAX 10, the camera dives back to the wingtip, and the mark flies to its place.
// One canvas, drawn as a function of time. Motion blur is real: every frame is the average of many moments.
const Boot = (() => {
  // the wingtip on the aircraft (metres) and the mark (0-100), the same twelve curves in the same order, so one becomes the other
  const TIP = [[-7.5, 7.42], [-7, 8, -6.5, 8.6, -6.1, 9.1], [-5.95, 9.28, -5.8, 9.36, -5.55, 9.4], [-2.6, 9.72, .2, 10.03, 3.1, 10.35], [3.6, 10.45, 3.6, 10.7, 3.1, 10.78], [1.7, 10.83, .2, 10.89, -1.2, 10.95], [-3, 10.95, -4.5, 10.8, -5.8, 10.1], [-5.97, 10.02, -6.13, 9.93, -6.3, 9.85], [-6.65, 10.04, -7, 10.23, -7.35, 10.42], [-7.5, 10.42, -7.7, 10.42, -7.85, 10.42], [-7.7, 10.08, -7.55, 9.74, -7.4, 9.4], [-7.47, 9.2, -7.5, 9.05, -7.54, 8.9], [-7.68, 8.4, -7.8, 7.9, -7.95, 7.42]];
  const SIGN = [[26, 4], [30, 15.3, 34, 26.7, 38, 38], [42, 48, 47, 53, 58, 54], [71, 55.3, 84, 56.7, 97, 58], [97, 64.7, 97, 71.3, 97, 78], [88.3, 77.2, 79.7, 76.3, 71, 75.5], [62.3, 74.7, 53.7, 73.8, 45, 73], [43.9, 74.6, 42.7, 76.2, 41.6, 77.8], [37, 84.2, 32.5, 90.6, 28, 97], [21, 97, 14, 97, 7, 97], [14, 85.7, 21, 74.3, 28, 63], [24, 59, 22, 55, 20, 49], [14.7, 34, 9.3, 19, 4, 4]];
  const U = .0323, X0 = -7.95 - 4 * U, Y0 = 7.42 - 4 * U;      // the mark, laid over the wingtip in metres
  const SEAT = SIGN.map(q => q.map((v, i) => i % 2 ? Y0 + v * U : X0 + v * U));
  const wing = k => { const p = new Path2D(); TIP.forEach((q, i) => { const c = q.map((v, j) => SEAT[i][j] + (v - SEAT[i][j]) * k); i ? p.bezierCurveTo(...c) : p.moveTo(...c); }); p.closePath(); return p; };
  const PULL = 720, OUT = 800, WIDE = 1420, STEP = 430, DIVE = WIDE + STEP * 3 + 330, HIT = DIVE + 520, FLY = HIT + 260, END = FLY + 600, SHUTTER = 24;
  const cl = t => Math.max(0, Math.min(1, t)), out = (t, p = 4) => 1 - (1 - cl(t)) ** p, io = (t, p) => (t = cl(t), t < .5 ? (2 * t) ** p / 2 : 1 - (2 - 2 * t) ** p / 2), mix = (a, b, k) => a + (b - a) * k, zoom = (a, b, k) => a * Math.exp(Math.log(b / a) * k);
  const bounce = t => t <= 0 ? 0 : Math.exp(-t * 9) * Math.sin(t * 26);
  /** Which aircraft it is: it jumps from one to the next, and settles. */
  const kind = t => { let n = 7; for (let i = 0; i < 3; i++) n += io((t - WIDE - STEP * i - 40) / 300, 4); return n; };
  const store = new Map(), jet = n => { const k = Math.round(n * 60); let p = store.get(k); if (!p) store.set(k, p = Family.paths(k / 60)); return p; };
  const MC = [X0 + 50.5 * U, Y0 + 50.5 * U], INSIDE = [X0 + 60 * U, Y0 + 64 * U], JC = [-1.9, 6.4];

  function scene(c, t, W, H, to) {
    const near = H * .52 / (100 * U), far = Math.min(W * .8 / 47, H * .5 / 13);
    if (t < FLY) { c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); }
    // camera: out of the mark, back to the whole aircraft, and into the mark again
    const a = out((t / PULL) ** 1.3, 4.2), b = io((t - OUT) / (WIDE - OUT), 3.2) - io((t - DIVE) / (HIT - DIVE), 3.4);
    let s = zoom(zoom(near * 70, near, a), far, b), fx = mix(mix(INSIDE[0], MC[0], a), JC[0], b), fy = mix(mix(INSIDE[1], MC[1], a), JC[1], b), px = W / 2, py = H * mix(.5, .4, b), rot = -1.9 * (1 - a);
    if (t > HIT) s *= 1 + .1 * bounce((t - HIT) / 1000);
    if (t >= FLY) { const f = cl((t - FLY) / (END - FLY)), S1 = to.s / U; px = mix(px, to.x, io(f, 3.4)); py = mix(py, to.y, io(f, 2.2)); s = zoom(near, S1, io(f, 2.8)); }
    c.save(); c.translate(px, py); c.rotate(rot); c.scale(s, s); c.translate(-fx, -fy); c.lineJoin = 'round';
    const n = kind(t), grown = io((t - OUT - 60) / 520, 2.4) - io((t - DIVE - 90) / 360, 2.4), tip = wing(cl(b));
    if (grown > .002) {                                      // the aircraft comes out from behind the wingtip
      const p = jet(n), cut = k => { c.strokeStyle = '#fff'; c.lineWidth = .34; c.stroke(k); c.fillStyle = '#000'; c.fill(k); };
      c.save(); c.beginPath(); c.arc(MC[0], MC[1], .2 + grown * 34, 0, 7); c.clip(); c.fillStyle = '#000'; c.fill(p.body); c.fillStyle = '#fff'; c.fill(p.pane); c.strokeStyle = '#fff'; c.lineWidth = .07; c.stroke(p.door); cut(p.stab); cut(tip); cut(p.pod); c.restore();
    } else { c.fillStyle = '#000'; c.fill(tip); }
    c.restore();
    if (t > WIDE - 330 && t < HIT) words(c, t, W, H, n);
    if (t > HIT && t < FLY + 80) for (let i = 0; i < 3; i++) {      // the blow, as outlines that run away
      const e = (t - HIT - i * 50) / 330; if (e <= 0 || e >= 1) continue; const z = near * (1 + (i + 1) * .3 * out(e, 3));
      c.save(); c.globalAlpha *= (1 - e) * .8; c.translate(W / 2, H / 2); c.scale(z, z); c.translate(-MC[0], -MC[1]); c.lineWidth = .7 * U; c.strokeStyle = '#000'; c.stroke(wing(0)); c.restore();
    }
  }
  /** "MAX", and the number behind it on a wheel that turns with the aircraft. */
  function words(c, t, W, H, n) {
    const z = Math.min(H * .27, W * .15), y = H * .9, inn = out((t - WIDE + 330) / 460, 5), gone = io((t - DIVE) / 330, 2.6), dy = z * 1.25 * (1 - inn) + z * 1.5 * gone;
    c.save(); c.font = `700 ${z}px "Segoe UI Variable Display", "Segoe UI", sans-serif`; c.letterSpacing = `${-z * .05}px`; c.fillStyle = '#000'; c.textBaseline = 'alphabetic';
    c.beginPath(); c.rect(0, y - z * .82, W, z * .92); c.clip();
    const w = c.measureText('MAX ').width, x = W / 2 - (w + c.measureText('8').width * mix(1, 1.9, cl(n - 9))) / 2; c.fillText('MAX', x, y + dy);
    for (const k of [7, 8, 9, 10]) { const d = k - n; if (Math.abs(d) < 1) c.fillText(k, x + w, y + dy + d * z * 1.05); }
    c.restore();
  }
  const moving = t => t < PULL + 120 || t > OUT && t < DIVE - 140 || t > DIVE && t < HIT + 40 || t >= FLY;
  function paint(cv, t, to, n = 12) {
    const c = cv.getContext('2d'), k = cv.width / innerWidth, W = innerWidth, H = innerHeight; c.setTransform(k, 0, 0, k, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    if (t >= FLY) { c.clearRect(0, 0, W, H); n = 20; c.globalCompositeOperation = 'lighter'; for (let i = 0; i < n; i++) { c.globalAlpha = 1 / n; scene(c, Math.max(FLY, t - SHUTTER * i / n), W, H, to); } return; }
    if (!moving(t)) return scene(c, t, W, H, to);
    const layer = paint.layer ||= document.createElement('canvas'); if (layer.width !== cv.width || layer.height !== cv.height) { layer.width = cv.width; layer.height = cv.height; } const l = layer.getContext('2d');
    for (let i = 0; i < n; i++) { l.setTransform(k, 0, 0, k, 0, 0); scene(l, Math.max(0, t - SHUTTER * i / n), W, H, to); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1 / (i + 1); c.drawImage(layer, 0, 0); }
  }
  /** Plays it. `reveal` is called when the mark leaves the middle and the room shows behind it. */
  async function play(reveal) {
    const cv = $('boot'), mark = $('mark'); drawMark(mark); if (calm.matches) { cv.remove(); return reveal(); }
    const k = Math.min(devicePixelRatio || 1, 2); cv.width = Math.round(innerWidth * k); cv.height = Math.round(innerHeight * k);
    const spot = () => { const r = mark.getBoundingClientRect(), z = r.width / 100; return { x: r.left + 50.5 * z, y: r.top + 50.5 * z, s: z }; };
    let skip = false, shown = false, to = spot(); const hurry = () => { skip = true; }; for (const n of ['keydown', 'pointerdown']) addEventListener(n, hurry);
    mark.style.opacity = 0; document.body.classList.add('opening');
    await new Promise(done => {
      let t = 0, last = 0;
      const step = now => {
        t += last ? Math.min(34, now - last) : 0; last = now; if (skip && t < FLY) t = FLY;     // a busy PC makes it longer, never jumpy
        if (t >= FLY && !shown) { shown = true; reveal(); to = spot(); }
        paint(cv, Math.min(t, END), to); t < END + SHUTTER ? requestAnimationFrame(step) : done();
      };
      requestAnimationFrame(step);
    });
    mark.style.opacity = ''; cv.remove(); paint.layer = null; store.clear(); for (const n of ['keydown', 'pointerdown']) removeEventListener(n, hurry);
  }
  return { play, paint, END };
})();
