'use strict';
// While liveries install, a small brush paints a strip from black to white; how far it has come is how much is done.
// The strip and the brush are drawn once and then only moved, so there is nothing to redraw while it runs.
// At the very end the white spreads from the strip (or from the progress bar) until the room is white.
const Painter = (() => {
  const $id = n => document.getElementById(n), box = $id('strip'), clip = $id('strip-clip'), coat = $id('coat'), brush = $id('brush'), room = $id('paint');
  const rnd = i => Math.abs(Math.sin(i * 78.233 + 4.1) * 43758.5453) % 1;
  let on = false, raf = 0, last = 0, W = 0, H = 0, want = 0, x = 0, v = 0, t = 0, shown = null;

  function draw() {
    const D = Math.min(2, devicePixelRatio || 1), r = box.getBoundingClientRect(); W = box.offsetWidth; H = box.offsetHeight; if (!r.width) return;
    coat.width = W * D; coat.height = H * D; let c = coat.getContext('2d'); c.scale(D, D); c.strokeStyle = '#fff'; c.lineCap = 'round';
    const N = 24;                                             // one line for each group of bristles; those at the rims start late and run dry
    for (let i = 0; i < N; i++) {
      const u = (i + .5) / N * 2 - 1, rim = Math.max(0, Math.abs(u) - .72) / .28, y = H / 2 + u * (H / 2 - 4), a = rnd(i) * H * .28 + rim * H * .3, b = W - rnd(i + 50) * 6; c.lineWidth = (H - 6) / N * (1.5 - rim * .6);
      let from = a; while (from < b) { const run = rim ? H * (1.6 + rnd(i * 31 + from) * 5) : W, to = Math.min(b, from + run); c.beginPath(); c.moveTo(from, y); c.lineTo(to, y); c.stroke(); from = to + H * (.12 + rim * .5 * rnd(i + from)); }
    }
    const B = H * 1.04, L = B * 3.1, m = 6; brush.width = (L + m * 2) * D; brush.height = (B + m * 2) * D; brush.style.width = L + m * 2 + 'px'; brush.style.height = B + m * 2 + 'px'; brush.style.left = -B * .5 + 'px'; brush.style.top = (H - B) / 2 - m + 'px'; brush.style.transformOrigin = `${B * .4}px 50%`;
    c = brush.getContext('2d'); c.scale(D, D); c.translate(m, m + B / 2); c.lineJoin = c.lineCap = 'round'; c.lineWidth = 2.5; c.strokeStyle = '#fff';
    // the handle leads, the bristles follow
    c.beginPath(); c.moveTo(B * 1.12, -B * .4); c.bezierCurveTo(B * 1.5, -B * .4, B * 1.45, -B * .13, B * 1.85, -B * .12); c.bezierCurveTo(B * 2.3, -B * .1, B * 2.5, -B * .17, B * 2.92, -B * .15); c.arc(B * 2.92, 0, B * .15, -Math.PI / 2, Math.PI / 2); c.bezierCurveTo(B * 2.5, B * .17, B * 2.3, B * .1, B * 1.85, B * .12); c.bezierCurveTo(B * 1.45, B * .13, B * 1.5, B * .4, B * 1.12, B * .4); c.closePath(); c.fillStyle = '#000'; c.fill(); c.stroke();
    c.beginPath(); c.arc(B * 2.88, 0, B * .05, 0, 7); c.stroke();
    c.beginPath(); c.moveTo(B * .86, -B * .46); c.bezierCurveTo(B * .55, -B * .5, B * .3, -B * .5, B * .06, -B * .47); for (let i = 1; i < 12; i++) c.lineTo(B * (.02 + .1 * rnd(i + 9)), B * (-.47 + i * .0783)); c.lineTo(B * .06, B * .47); c.bezierCurveTo(B * .3, B * .5, B * .55, B * .5, B * .86, B * .46); c.closePath(); c.fillStyle = '#fff'; c.fill();
    c.strokeStyle = '#000'; c.lineWidth = 1.5; for (let i = 0; i < 6; i++) { const y = B * (-.34 + i * .136); c.beginPath(); c.moveTo(B * .82, y); c.lineTo(B * (.3 + .22 * rnd(i + 70)), y * 1.05); c.stroke(); }
    c.beginPath(); c.roundRect(B * .82, -B * .48, B * .34, B * .96, 3); c.fillStyle = '#b8b8b8'; c.fill(); c.strokeStyle = '#000'; for (const k of [.92, 1.06]) { c.beginPath(); c.moveTo(B * k, -B * .46); c.lineTo(B * k, B * .46); c.stroke(); }
  }
  function place() {
    const p = x * W; clip.style.transform = `translate3d(${p - W}px,0,0)`; coat.style.transform = `translate3d(${W - p}px,0,0)`;
    brush.style.transform = `translate3d(${p}px,${Math.sin(t * 2.1) * H * .02}px,0) rotate(${-7 + Math.sin(t * 1.3) * 1.2 + Math.min(5, v * 14)}deg)`;
  }
  function frame(now) {                                       // a soft spring without overshoot: jumps in the progress come out as one even stroke
    let dt = Math.min(.05, (now - last) / 1000); last = now; t += dt; const n = Math.max(1, Math.ceil(dt / .008)); dt /= n;
    for (let i = 0; i < n; i++) { v += ((want - x) * 30 - v * 11) * dt; x += v * dt; } x = Math.max(0, Math.min(1, x)); place(); raf = on ? requestAnimationFrame(frame) : 0;
  }
  const fade = (to, ms) => { shown?.cancel(); box.style.opacity = to; if (!calm.matches) shown = box.animate([{ opacity: 1 - to, transform: to ? 'translateX(-40px)' : 'none' }, { opacity: to, transform: 'none' }], { duration: ms, easing: 'cubic-bezier(.2,.7,.1,1)' }); return shown?.finished.catch(() => {}); };
  addEventListener('resize', () => { if (on) { draw(); place(); } });
  return {
    get on() { return on; },
    /** a livery is being installed: the strip comes in, painted as far as the work has come */
    start(f = 0) {
      if (on) return; on = true; box.hidden = false; brush.hidden = calm.matches; want = f; x = calm.matches ? f : Math.max(0, f - .06); v = 0; draw(); place(); fade(1, 420); if (!calm.matches) { last = performance.now(); raf = requestAnimationFrame(frame); }
    },
    to(f) { if (!on) return; want = Math.max(want, f); if (calm.matches) { x = want; place(); } },
    /** something else is being installed */
    leave() { if (!on) return; on = false; cancelAnimationFrame(raf); raf = 0; Promise.resolve(fade(0, 240)).then(() => { if (!on) box.hidden = true; }); },
    /** paints what is left, then the white fills the room */
    async finish() {
      let r = { left: 0, top: innerHeight - 12, right: innerWidth, bottom: innerHeight };
      if (on) { want = 1; for (let i = 0; i < 90 && x < .985 && !calm.matches; i++) await new Promise(requestAnimationFrame); r = box.getBoundingClientRect(); }
      room.hidden = false; const full = 'inset(0px 0px 0px 0px)'; room.style.clipPath = full; if (calm.matches) return;
      if (on) brush.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }).finished.then(a => { box.hidden = true; a.cancel(); });
      await room.animate([{ clipPath: `inset(${r.top + 3}px ${innerWidth - r.right}px ${innerHeight - r.bottom + 3}px ${r.left}px)` }, { clipPath: full }], { duration: 620, easing: 'cubic-bezier(.6,0,.15,1)' }).finished;
    },
    stop() { on = false; cancelAnimationFrame(raf); raf = 0; shown?.cancel(); box.hidden = room.hidden = true; },
  };
})();
