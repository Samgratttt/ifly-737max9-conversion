'use strict';
// A small spring: real mass-spring-damper curves baked into CSS linear() easings, so the browser runs them smoothly.
const calm = matchMedia('(prefers-reduced-motion: reduce)');

function spring(stiffness = 260, damping = 20) {
  const w = Math.sqrt(stiffness), z = damping / (2 * w), end = Math.min(2.2, 6.5 / (z * w));
  const wd = w * Math.sqrt(Math.max(1e-6, 1 - z * z));
  const at = t => z < 1
    ? 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t))
    : 1 - Math.exp(-w * t) * (1 + w * t);
  const pts = Array.from({ length: 61 }, (_, i) => i === 60 ? 1 : +at(end * i / 60).toFixed(4));
  return { duration: end * 1000, easing: `linear(${pts.join(',')})`, at: t => t >= end ? 1 : at(t), end };
}
const S = { snappy: spring(420, 26), soft: spring(170, 22), bouncy: spring(380, 15), long: spring(90, 17) };
document.documentElement.style.setProperty('--spring', S.bouncy.easing);

/** Animate and leave nothing behind: the end state comes from the stylesheet. */
function move(el, frames, s = S.soft, opt = {}) {
  if (calm.matches) return Promise.resolve();
  const a = el.animate(frames, { duration: s.duration, easing: s.easing, fill: 'backwards', ...opt });
  return a.finished.catch(() => {});
}
/** Swap text through a short blur. */
async function retext(el, text) {
  if ((el.dataset.next ?? el.textContent) === text) return;
  const busy = 'next' in el.dataset;
  el.dataset.next = text;
  if (busy) return;                                          // a swap is under way and will pick this up
  if (!el.offsetParent || calm.matches) { el.textContent = text; delete el.dataset.next; return; }
  await el.animate([{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(5px)' }], { duration: 110, easing: 'ease-in' }).finished;
  el.textContent = el.dataset.next; delete el.dataset.next;
  el.animate([{ opacity: 0, filter: 'blur(5px)', transform: 'translateY(5px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: S.snappy.duration, easing: S.snappy.easing });
}
const wait = ms => new Promise(r => setTimeout(r, calm.matches ? Math.min(ms, 10) : ms));

// The mark: a solid 8 whose lower half gives way to a straight leg, making a 9.
const ring = (cx, cy, r, h) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0ZM${cx - h} ${cy}a${h} ${h} 0 1 1 ${2 * h} 0a${h} ${h} 0 1 1 ${-2 * h} 0Z`;
function drawMark(svg, k) {
  if (!svg.firstChild) svg.innerHTML = '<path fill-rule="evenodd"/><path fill-rule="evenodd"/><path/>';
  const [top, low, leg] = svg.children, q = Math.max(0, Math.min(1, k * 1.5)), r = Math.max(0, 31 * (1 - q)), L = Math.max(0, k);
  top.setAttribute('d', ring(50, 27 + 7 * k, 25 + 7 * k, 9 + 2.5 * k));
  low.setAttribute('d', r > .3 ? ring(50 + 12 * q, 69 - 22 * q, r, r * .37) : '');
  leg.setAttribute('d', `M78 49.3 ${78 - 27.5 * L} ${49.3 + 48.7 * L}H${(78 - 27.5 * L - 25 * Math.min(1, L * 2)).toFixed(2)}L53 46.5Z`);
  leg.style.opacity = L > .12 ? 1 : 0;
}
function morphMark(svg, s, each) {
  return new Promise(done => { const t0 = performance.now(), step = now => { const t = (now - t0) / 1000; drawMark(svg, s.at(t)); each?.(Math.abs(s.at(t + .008) - s.at(t)) / .008); t < s.end ? requestAnimationFrame(step) : done(); }; requestAnimationFrame(step); });
}

/* Motion blur: a smear along one direction, as strong as the thing is fast. */
function smear(el) {
  const ns = 'http://www.w3.org/2000/svg', f = document.createElementNS(ns, 'filter'), g = document.createElementNS(ns, 'feGaussianBlur'), id = 'smear' + document.getElementById('smears').childElementCount; let on = false;
  f.id = id; for (const [k, v] of [['x', '-20%'], ['y', '-30%'], ['width', '140%'], ['height', '160%'], ['color-interpolation-filters', 'sRGB']]) f.setAttribute(k, v);
  f.append(g); document.getElementById('smears').append(f);
  return (x, y) => { const want = x > .4 || y > .4; if (want) g.setAttribute('stdDeviation', `${x.toFixed(1)} ${y.toFixed(1)}`); if (want !== on) { on = want; el.style.filter = on ? `url(#${id})` : ''; } };
}
/** Pull something into focus (or out of it). */
const focus = (el, from, to, ms, ease = 'cubic-bezier(.2,.7,.1,1)', opt = {}) => calm.matches ? Promise.resolve() : el.animate([{ filter: `blur(${from[0]}px)`, transform: `scale(${from[1]})`, opacity: from[2] ?? 1 }, { filter: `blur(${to[0]}px)`, transform: `scale(${to[1]})`, opacity: to[2] ?? 1 }], { duration: ms, easing: ease, fill: 'backwards', ...opt }).finished.catch(() => {});

/* Editing moves: fast in, hard stop. `carry` takes a thing between two spots and smears it by its real speed. */
const EASE = { out: t => t >= 1 ? 1 : 1 - 2 ** (-10 * t), in: t => t <= 0 ? 0 : 2 ** (10 * (t - 1)) };
function carry(el, from, to, ms, ease = EASE.out, delay = 0) {
  const blur = el.smear ??= smear(el), size = el.offsetWidth, run = el.run = (el.run || 0) + 1, at = (k, n, d) => (from[n] ?? d) + ((to[n] ?? d) - (from[n] ?? d)) * k;
  const put = k => { el.style.transform = `translate(${at(k, 'x', 0).toFixed(1)}px, ${at(k, 'y', 0).toFixed(1)}px) scale(${at(k, 's', 1).toFixed(4)})`; };
  put(0); if (from.o !== undefined) el.style.opacity = from.o;
  return new Promise(done => {
    const t0 = performance.now() + delay; let last = 0, then = t0;
    const step = now => {
      if (el.run !== run || !el.isConnected) return done(); if (now < t0) return requestAnimationFrame(step);
      const t = Math.min(1, (now - t0) / ms), k = ease(t), v = Math.abs(k - last) / Math.max(4, now - then) * 7; last = k; then = now;
      const grow = Math.abs((to.s ?? 1) - (from.s ?? 1)) * size * .09, s = Math.max(.3, at(k, 's', 1));
      put(k); if (from.o !== undefined) el.style.opacity = Math.min(1, t * 5);
      blur(Math.min(70, v * (Math.abs((to.x ?? 0) - (from.x ?? 0)) * .62 + grow) / s), Math.min(70, v * (Math.abs((to.y ?? 0) - (from.y ?? 0)) * .62 + grow) / s));
      if (t < 1) requestAnimationFrame(step); else { blur(0, 0); done(); }
    };
    requestAnimationFrame(step);
  });
}
const punch = (el, s = 1.08, ms = 420) => calm.matches || el.animate([{ scale: 1, easing: 'cubic-bezier(.1,.9,.2,1)' }, { scale: s, offset: .2, easing: 'cubic-bezier(.3,0,.1,1)' }, { scale: 1 }], { duration: ms });
