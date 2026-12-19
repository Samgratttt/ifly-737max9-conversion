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
  leg.style.opacity = L > .02 ? 1 : 0;
}
function morphMark(svg, s = S.bouncy) {
  if (calm.matches) return drawMark(svg, 1);
  return new Promise(done => {
    const t0 = performance.now();
    const step = now => {
      const t = (now - t0) / 1000;
      drawMark(svg, s.at(t));
      t < s.end ? requestAnimationFrame(step) : done();
    };
    requestAnimationFrame(step);
  });
}
