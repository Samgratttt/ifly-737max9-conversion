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
/** Change the page, then spring each element from where it was to where it is. */
function flip(els, change, s = S.soft) {
  const before = els.map(e => e.getBoundingClientRect());
  change();
  els.forEach((e, i) => {
    const a = before[i], b = e.getBoundingClientRect();
    if (!a.width || !b.width) return;
    if (a.width !== b.width) move(e, [{ width: a.width + 'px', flex: 'none', marginLeft: 'auto' }, { width: b.width + 'px', flex: 'none', marginLeft: 'auto' }], s);
    else if (a.left !== b.left || a.top !== b.top) move(e, [{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px)` }, { transform: 'none' }], s);
  });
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

// The mark: the lower loop of an 8 opens into the tail of a 9.
const LOOP = [50, 46, 67, 46, 77, 56, 77, 69, 77, 83, 66, 92, 50, 92, 34, 92, 23, 83, 23, 69, 23, 56, 33, 46, 50, 46];
const TAIL = [77, 34, 77.5, 41, 77, 48, 75, 55, 73, 62, 69, 69, 64, 75, 60, 80, 55, 85, 49, 89, 46, 91, 43, 92.5, 40, 94];
function drawMark(svg, k) {
  const p = LOOP.map((a, i) => (a + (TAIL[i] - a) * k).toFixed(2));
  const r = 19 + 8 * k, cy = 27 + 7 * k;
  let [c, t] = svg.children;
  if (!t) {
    svg.innerHTML = '<circle cx="50"/><path/>';
    [c, t] = svg.children;
  }
  c.setAttribute('r', r); c.setAttribute('cy', cy);
  t.setAttribute('d', `M${p[0]} ${p[1]}C${p.slice(2, 8).join(' ')}C${p.slice(8, 14).join(' ')}C${p.slice(14, 20).join(' ')}C${p.slice(20, 26).join(' ')}`);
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
