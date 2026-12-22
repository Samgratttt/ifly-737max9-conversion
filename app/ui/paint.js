'use strict';
// The progress, painted: a brush works its way across the black room in long strokes and leaves it white behind it.
// How far it has come is how much is done. Whatever is written on the room turns round as the paint passes under it.
const Painter = (() => {
  const cv = document.getElementById('paint'), g = cv.getContext('2d'), top = document.getElementById('brush'), q = top.getContext('2d');
  const N = 46, LEAN = .2, hair = Array.from({ length: N }, (_, i) => ({ u: (i + .5) / N * 2 - 1, w: .75 + .9 * (Math.abs(Math.sin(i * 78.233) * 12543.123) % 1), long: .7 + .3 * (Math.abs(Math.sin(i * 12.99) * 43758.54) % 1), run: i * 37, x: 0, y: 0, on: false }));
  let on = false, raf = 0, last = 0, D = 1, W = 0, H = 0, w = 0, want = 0, front = 0, speed = 0, turn = 0, b = null, solid = 0, away = 0, done = null;
  const at = f => w * .1 + f * (W + w * .5);                  // the middle of the brush when f is done
  function size() {
    const old = W ? document.createElement('canvas') : null; if (old) { old.width = cv.width; old.height = cv.height; old.getContext('2d').drawImage(cv, 0, 0); }
    D = Math.min(1.5, devicePixelRatio || 1); W = innerWidth; H = innerHeight; w = Math.min(H * .135, W * .1); for (const c of [cv, top]) { c.width = W * D; c.height = H * D; } g.fillStyle = g.strokeStyle = '#fff'; g.lineCap = 'round';
    if (old) g.drawImage(old, 0, 0, cv.width, cv.height); for (const h of hair) h.on = false;
  }
  const edge = x => { g.beginPath(); g.moveTo(-9, -9); g.lineTo((x + H * LEAN / 2) * D, -9); g.lineTo((x - H * LEAN / 2) * D, H * D + 9); g.lineTo(-9, H * D + 9); g.fill(); };
  function bristles() {                                       // every hair drags its own line; those in front run dry and skip
    const c = Math.cos(b.a * .4), s = Math.sin(b.a * .4);
    for (const h of hair) {
      const x = (b.x + h.u * w * c) * D, y = (b.y + h.u * w * s) * D, d = Math.hypot(x - h.x, y - h.y); h.run += d;
      const dry = Math.max(0, h.u - .3) / .7, skip = Math.abs(Math.sin(Math.floor(h.run / (w * D * (.5 + h.long))) * 91.7 + h.u * 453.1) * 9973.7) % 1 < dry * .9;
      if (h.on && !skip) { g.lineWidth = w * 2 * D / N * h.w * (1.5 - dry * .8); g.beginPath(); g.moveTo(h.x, h.y); g.lineTo(x, y); g.stroke(); } h.x = x; h.y = y; h.on = true;
    }
  }
  function step(dt) {
    // it keeps up with the progress, but never faster than it can paint
    const goal = at(want), v = Math.max(0, Math.min(W * 1.5, (goal - front) * 7)); speed += (v - speed) * Math.min(1, dt * 10); front = Math.min(goal, front + speed * dt);
    turn += dt * Math.PI * Math.max(1.25, Math.min(9, speed / (w * .95)));
    const y = H / 2 - Math.cos(turn) * (H / 2 + w * .1), x = front - (y - H / 2) * LEAN, ox = b.x, oy = b.y; b.x = x; b.y = y;
    b.vx += ((x - ox) / dt - b.vx) * Math.min(1, dt * 18); b.vy += ((y - oy) / dt - b.vy) * Math.min(1, dt * 18);
    b.a += (.3 + Math.max(-.34, Math.min(.34, -b.vy / 5200)) - b.a) * Math.min(1, dt * 9); bristles(); if (front - w * 1.9 > solid) edge(solid = front - w * 1.9);   // well behind the brush there are no gaps left
  }
  function brush(dx) {
    const L = w * 1.3, lag = Math.max(-1, Math.min(1, b.vx / 1500 + b.vy / 9000)) * L * .3, press = Math.min(1, Math.abs(b.vy) / 2600), y0 = -L * (1 - press * .2), c = q;
    c.setTransform(D, 0, 0, D, 0, 0); c.clearRect(0, 0, W, H); c.save(); c.translate(b.x + dx, b.y); c.rotate(b.a); c.lineJoin = c.lineCap = 'round';
    const tuft = () => { c.beginPath(); c.moveTo(-w * .86, y0); c.bezierCurveTo(-w * .96, y0 * .6, -w - lag * .4, y0 * .3, -w * .96 - lag, 0); hair.forEach((h, i) => { if (i % 3 === 1) c.lineTo(h.u * w * .96 - lag, (h.long - .8) * L * .24); }); c.lineTo(w * .96 - lag, 0); c.bezierCurveTo(w - lag * .4, y0 * .3, w * .96, y0 * .6, w * .86, y0); c.closePath(); };
    const band = () => { c.beginPath(); c.roundRect(-w * .92, y0 - w * .56, w * 1.84, w * .6, 4); };
    const grip = () => { const y = y0 - w * .54; c.beginPath(); c.moveTo(-w * .82, y); c.bezierCurveTo(-w * .78, y - w * .66, -w * .26, y - w * .7, -w * .24, y - w * 1.4); c.bezierCurveTo(-w * .2, y - w * 2.2, -w * .34, y - w * 2.5, -w * .31, y - w * 3.2); c.arc(0, y - w * 3.2, w * .31, Math.PI, 0); c.bezierCurveTo(w * .34, y - w * 2.5, w * .2, y - w * 2.2, w * .24, y - w * 1.4); c.bezierCurveTo(w * .26, y - w * .7, w * .78, y - w * .66, w * .82, y); c.closePath(); };
    // black on the white side, white on the black side: it has both, so it stands out from either
    for (const [col, wide] of [['#fff', 13], ['#000', 7]]) for (const f of [grip, band, tuft]) { f(); c.strokeStyle = col; c.lineWidth = wide; c.stroke(); }
    grip(); c.fillStyle = '#000'; c.fill(); c.beginPath(); c.arc(0, y0 - w * 3.76, w * .12, 0, 7); c.fillStyle = '#fff'; c.fill();
    band(); c.fillStyle = '#c4c4c4'; c.fill(); c.strokeStyle = '#000'; c.lineWidth = 3; for (const k of [.14, .38]) { c.beginPath(); c.moveTo(-w * .9, y0 - w * k); c.lineTo(w * .9, y0 - w * k); c.stroke(); }
    tuft(); c.fillStyle = '#fff'; c.fill(); c.save(); c.clip(); c.lineWidth = 2; c.strokeStyle = '#000'; for (let i = 4; i < N; i += 6) { const u = hair[i].u * w; c.beginPath(); c.moveTo(u * .88, y0); c.quadraticCurveTo(u, y0 * .6, u - lag * .5, y0 * (.28 + .3 * hair[i].long)); c.stroke(); } c.restore(); c.restore();
  }
  function frame(now) {
    const dt = Math.min(.033, (now - last) / 1000 || .016); last = now; for (let i = 0; i < 3; i++) step(dt / 3);
    if (done && front >= at(1) - w * .3) { away += dt; edge(solid += dt * W * 2.4); if (solid > W + H * LEAN) { done(); done = null; } }
    else if (away) away += dt;
    brush(away * away * W * 9 + (1 - Math.min(1, b.in += dt * 2.6)) ** 3 * -w * 7); raf = on ? requestAnimationFrame(frame) : 0;
  }
  const flat = () => { g.clearRect(0, 0, cv.width, cv.height); g.fillRect(0, 0, cv.width * want, cv.height); };
  addEventListener('resize', () => { if (on) { size(); if (calm.matches) flat(); } });
  return {
    get on() { return on; },
    /** begins with this much already painted */
    start(f = 0) {
      this.stop(); on = true; W = 0; size(); cv.hidden = false; want = f; solid = away = speed = 0; done = null; turn = 0; if (calm.matches) return flat();
      front = at(f); b = { x: front, y: 0, vx: 0, vy: 0, a: .3, in: 0 }; top.hidden = false; if (f > .01) { edge(front - w * .8); for (let i = 0; i < 150; i++) step(.016); b.in = 1; } last = performance.now(); raf = requestAnimationFrame(frame);
    },
    to(f) { if (!on) return; want = Math.max(want, f); if (calm.matches) flat(); },
    /** paints what is left, however little; the room is white when this is over, and the brush on its way out */
    finish() { if (!on) return Promise.resolve(); want = 1; if (calm.matches) { flat(); return Promise.resolve(); } return new Promise(r => { done = r; }); },
    stop() { on = false; cancelAnimationFrame(raf); raf = 0; cv.hidden = top.hidden = true; done?.(); done = null; },
  };
})();
