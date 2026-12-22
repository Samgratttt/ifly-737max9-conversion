'use strict';
// The light bulb that stands for the lighting: black and white only, so switching it on simply turns the colours round.
const Bulb = (() => {
  const GLASS = new Path2D('M-.36 .62C-.36 1.02-1 1.06-1 1.78A1 1 0 0 0 1 1.78C1 1.06 .36 1.02 .36 .62Z'), WIRE = new Path2D('M-.17 .62-.36 1.72-.18 1.46 0 1.72 .18 1.46 .36 1.72 .17 .62');
  /** One bulb on its cord. `ink` draws, `gap` is what shows through it. Everything in units of the glass radius. */
  function one(c, ink, gap, lit, full) {
    c.fillStyle = c.strokeStyle = ink; c.lineJoin = c.lineCap = 'round';
    c.fillStyle = full ? ink : gap; c.fill(GLASS); c.lineWidth = .11; c.stroke(GLASS);
    c.lineWidth = lit ? .1 : .055; if (full) c.strokeStyle = gap; c.stroke(WIRE); c.strokeStyle = ink;
    c.fillStyle = ink; for (const [y, w] of [[-.16, .5], [.02, .78], [.22, .78], [.42, .78]]) { c.beginPath(); c.roundRect(-w / 2, y, w, .14, .07); c.fill(); }
  }
  /** s: { x, r, len, ang, lit, rays 0..1, light 0..1 (how far the light has spread), halo 0..1 } in a w by h picture. */
  function draw(c, w, h, s, off = '#000', on = '#fff', pool = '#fff', alone = false) {
    const paint = (ink, gap, lit, full) => {
      c.save(); c.translate(s.x, s.y || 0); c.rotate(s.ang); c.strokeStyle = ink; c.lineWidth = s.r * .07; c.beginPath(); c.moveTo(0, -h); c.lineTo(0, s.len - s.r * .12); c.stroke();
      c.translate(0, s.len); c.scale(s.r, s.r); one(c, ink, gap, lit, full);
      if (lit && s.rays > .01) {                             // short flat strokes that jump out of the glass
        c.translate(0, 1.78); c.lineWidth = .11; c.strokeStyle = ink; const a = 1.34 + .12 * s.rays, b = a + .42 * s.rays;
        for (let i = 0; i < 7; i++) { const t = (i - 3) * .52; c.beginPath(); c.moveTo(Math.sin(t) * a, Math.cos(t) * a); c.lineTo(Math.sin(t) * b, Math.cos(t) * b); c.stroke(); }
      }
      c.restore();
    };
    const gx = s.x - Math.sin(s.ang) * (s.len + s.r * 1.78), gy = (s.y || 0) + Math.cos(s.ang) * (s.len + s.r * 1.78);
    if (off) { c.fillStyle = off; c.fillRect(0, 0, w, h); } else c.clearRect(0, 0, w, h);
    if (alone) { const lit = s.light > .1; return paint('#fff', '#000', lit, lit); }             // only the glass lights up: the room belongs to the paint
    if (s.light < .999) paint('#fff', '#000', false);
    if (s.light > .001) {
      const far = Math.hypot(Math.max(gx, w - gx), Math.max(gy, h - gy)) + 4;
      c.save(); c.beginPath(); c.arc(gx, gy, Math.max(0, s.light * far), 0, 7); c.clip(); c.fillStyle = on; c.fillRect(0, 0, w, h);
      if (s.halo > .001) { c.fillStyle = pool; c.beginPath(); c.arc(gx, gy, s.r * 2.55 * s.halo, 0, 7); c.fill(); }
      paint('#000', '#fff', true); c.restore();
    }
  }
  // a tired contact: on, off, on, off, on
  const FLICKER = [[0, .13], [70, 0], [150, .2], [215, 0], [330, 1]];
  /** What the light does after the switch is turned: returns a function of the milliseconds since then. */
  function spark(s, ms, dt) {
    let want = 0; for (const [t, v] of FLICKER) if (ms >= t) want = v;
    if (want < 1) { s.light = want; s.halo = want ? .6 : 0; s.rays = 0; return; }
    s.light += (1 - s.light) * Math.min(1, dt * 9); if (s.light > .9985) s.light = 1;
    for (const k of ['halo', 'rays']) { s['v' + k] = (s['v' + k] || 0) + ((1 - s[k]) * 320 - (s['v' + k] || 0) * (k === 'rays' ? 13 : 17)) * dt; s[k] += s['v' + k] * dt; }
  }
  const dim = (s, dt) => { s.light = Math.max(0, s.light - dt * 5.5); s.halo *= Math.max(0, 1 - dt * 12); s.rays *= Math.max(0, 1 - dt * 14); s.vhalo = s.vrays = 0; };

  /** The picture on the wall: swings when the wall moves, comes on when you arrive, goes out when it's left out. */
  function card() {
    const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720; const c = cv.getContext('2d'), s = { x: 640, r: 112, len: 150, ang: 0, light: 0, halo: 0, rays: 0 };
    let av = 0, since = -1, was = 0, first = true;
    return {
      cv,
      /** true when it has to be drawn again */
      step(dt, on, push) {
        if (calm.matches) { const v = on ? 1 : 0, ch = first || s.light !== v; s.light = s.halo = s.rays = v; if (ch) draw(c, 1280, 720, s, '#000', '#dadada', '#fff'); first = false; return ch; }
        const kick = clampTo((push - was) * .9, 1.6); was = push; av += (-s.ang * 34 - av * 2.1) * dt + kick; s.ang = clampTo(s.ang + av * dt, .62);
        if (on && since < 0) { since = 0; av += .5; } if (!on && since >= 0) { since = -1; av -= .7; }
        if (since >= 0) { since += dt * 1000; spark(s, since, dt); } else dim(s, dt);
        const still = Math.abs(s.ang) < .0015 && Math.abs(av) < .008 && (since >= 0 ? s.light === 1 && Math.abs(1 - s.rays) < .004 && Math.abs(s.vrays) < .03 && Math.abs(1 - s.halo) < .004 : s.light === 0);
        if (still && !first) { if (!this.rest) { this.rest = true; s.ang = av = 0; draw(c, 1280, 720, s, '#000', '#dadada', '#fff'); return true; } return false; }
        this.rest = first = false; draw(c, 1280, 720, s, '#000', '#dadada', '#fff'); return true;
      },
    };
  }
  const clampTo = (v, m) => Math.max(-m, Math.min(m, v));

  /** The same picture as a page of the tour. */
  function page() {
    const b = card(), el = b.cv; let last = performance.now(), t = 0; el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    const go = now => { const dt = Math.min(.033, (now - last) / 1000); last = now; t += dt; b.step(dt, t > .75, t < .5 ? 2 : 0); if (el.isConnected || t < 1) requestAnimationFrame(go); }; requestAnimationFrame(go);
    return el;
  }

  /** While the lighting is installed: it drops into the room, flickers and comes on, while the brush goes on painting behind it. */
  let showing = null, stop = false;
  function show() {
    if (calm.matches || showing) return showing;
    const cv = document.getElementById('lamp'), c = cv.getContext('2d'), k = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight; stop = false;
    cv.width = W * k; cv.height = H * k; cv.hidden = false;
    const from = document.getElementById('pct-odo').getBoundingClientRect().right, room = Math.max(W * .24, W - from);       // the space beside the percentage
    const s = { x: W - room / 2, y: -H * .02, r: Math.min(H * .135, room / 4.4), len: 0, ang: .42, light: 0, halo: 0, rays: 0 }, goal = H * .2; let y = -H * .85, v = 0, av = 0, lit = false, last = performance.now(), t = 0;
    const LIGHT = 620, DARK = 2350, END = 2960;
    showing = new Promise(done => {
      const step = now => {
        const dt = Math.min(.033, (now - last) / 1000); last = now; t += dt * 1000; const from = { len: s.len || y + goal, ang: s.ang };
        if (t < DARK + 130) { v += (-y * 150 - v * 15) * dt; y += v * dt; } else { v -= H * 34 * dt; y += v * dt; }
        av += (-s.ang * 26 - av * 1.5) * dt; s.ang += av * dt; s.len = y + goal;
        if (t > LIGHT && t < DARK) { spark(s, t - LIGHT, dt); if (!lit && s.light > .45) { lit = true; punch(document.getElementById('pct-odo'), 1.05); av -= 1.1; } }
        else if (t >= DARK) { dim(s, dt); }
        c.setTransform(k, 0, 0, k, 0, 0);
        const fast = Math.abs(s.len - from.len) > 3, n = fast ? 10 : 1, to = { len: s.len, ang: s.ang };
        for (let i = 0; i < n; i++) { const q = n === 1 ? 1 : i / (n - 1) * 1.6 - .6; s.len = from.len + (to.len - from.len) * q; s.ang = from.ang + (to.ang - from.ang) * q; c.globalAlpha = 1 / (i + 1); shot(s); }
        s.len = to.len; s.ang = to.ang; c.globalAlpha = 1;
        if (t < END && !stop) requestAnimationFrame(step); else { cv.hidden = true; showing = null; done(); }
      };
      const shot = s => draw(c, W, H, s, '#000', '', '', true);
      requestAnimationFrame(step);
    });
    return showing;
  }
  return { card, page, show, draw, get busy() { return showing; }, stop() { stop = true; } };
})();
