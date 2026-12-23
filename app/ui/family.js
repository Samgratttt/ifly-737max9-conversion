'use strict';
// The four aircraft from the side, in metres and true to length. The outline is traced from Boeing's side view of the 737-9 and the
// stretch between them is Boeing's (airport planning document, 2.2.1 to 2.2.4): the nose and the tail move away from the wing, and the
// windows fill the room in between.
const Family = (() => {
  // metres longer (+) or shorter than the MAX 9, ahead of the wing and behind it
  const PLUG = { 7: [-3.81, -2.74], 8: [-1.58, -1.06], 9: [0, 0], 10: [1.02, .66] };
  const lerp = (a, b, k) => a + (b - a) * k, order = [7, 8, 9, 10];
  /** In between two aircraft: 8.5 is halfway from the 8 to the 9. */
  const plug = n => { const i = Math.min(2, Math.floor(n) - 7), k = n - 7 - i, a = PLUG[order[i]], b = PLUG[order[i + 1]]; return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]; };
  const at = (x, [f, r]) => x > 4.6 ? x + f : x < -9.4 ? x - r : x;
  const put = (d, p) => d.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, x, y) => `${+at(+x, p).toFixed(2)},${y}`);
  const BODY = 'M13.23,11.62C13.81,11.62 14.37,11.64 14.92,11.60C15.47,11.56 16.01,11.49 16.55,11.37C17.08,11.25 17.62,11.08 18.16,10.84C18.70,10.61 19.23,10.14 18.88,9.69C18.53,9.24 17.92,9.10 17.45,8.81C16.98,8.53 16.47,8.28 15.95,8.09C15.42,7.91 14.88,7.81 14.32,7.74C13.77,7.67 13.20,7.64 12.64,7.62C12.08,7.59 11.52,7.52 10.97,7.52L-12.33,7.52L-15.32,6.61C-15.99,6.40 -16.39,6.14 -16.82,5.66L-20.78,0.87C-21.02,0.58 -21.16,0.51 -21.50,0.51L-22.76,0.56L-20.93,7.75L-22.40,7.99C-22.64,8.04 -22.71,8.11 -22.71,8.25C-22.71,8.40 -22.68,8.44 -22.52,8.58C-21.76,8.91 -20.99,9.21 -20.21,9.50C-19.43,9.78 -18.64,10.04 -17.85,10.27C-17.05,10.50 -16.25,10.71 -15.44,10.89C-14.63,11.07 -13.81,11.22 -12.99,11.33C-12.17,11.45 -11.35,11.58 -10.52,11.58Z';
  const EYE = 'M16.05,8.72L17.1,8.72C17.45,8.88 17.75,9 18,9.12L17.1,9.16L16.05,9.02Z';
  const STAB = 'M-18.12,8.42C-18.05,8.28 -18.2,8.2 -18.6,8.14C-19.6,7.98 -20.8,7.78 -22.2,7.52L-23.07,7.55L-21.2,8.36C-20.4,8.62 -19.6,8.66 -18.6,8.58C-18.3,8.55 -18.16,8.5 -18.12,8.42Z';
  const WING = 'M-7.55,6.87L-7.86,6.87L-7.2,8.35L-7.15,8.72L-7.67,9.77L-7.31,9.72L-6.3,9.25L-5.9,9.3L0,10.2L2.9,10.4L2.9,9.93L-5.35,8.97Z';
  const POD = 'M4.44,10.42C4.4,10.2 4.2,10.1 3.9,10.07C2.9,9.96 1.7,10 .78,10.3L.78,12.3C1.6,12.44 3.1,12.43 3.75,12.4C4.2,12.36 4.42,12.26 4.44,12.05Z';
  /** The windows of one aircraft: from behind the cockpit to the rear door, a frame apart, none where the doors are. */
  function panes(p) {
    let d = ''; const a = -15.2 - p[1], b = 13.4 + p[0];
    for (let x = b; x > a; x -= .508) d += `M${x.toFixed(2)},8.92h.24v.34h-.24z`;
    return d;
  }
  const door = (x, p) => { x = at(x, p); return `M${x.toFixed(2)},8.62h.84v1.75h-.84z`; };
  /** The inside of an <svg>: `ink` and `paper` are colours, `line` draws only the outline (an aircraft that isn't there yet). */
  function draw(n, line) {
    const p = plug(n), w = line ? '.13' : '.17', s = line ? 'class="f-line"' : 'class="f-ink"', cut = line ? 'class="f-line f-paper"' : 'class="f-ink f-cut"';
    return `<path ${s} d="${put(BODY, p)}" stroke-width="${w}"/><path class="f-pane${line ? ' f-open' : ''}" d="${panes(p)}${put(EYE, p)}"/><path class="f-door" d="${door(14.35, p)}${door(-16.75, p)}"/>${[STAB, WING, POD].map(d => `<path ${cut} d="${put(d, p)}" stroke-width="${w}"/>`).join('')}`;
  }
  const length = n => { const p = plug(n); return 42.16 + p[0] + p[1]; };
  /** The same aircraft as paths for a canvas. */
  const paths = n => { const p = plug(n); return { body: new Path2D(put(BODY, p)), pane: new Path2D(panes(p) + put(EYE, p)), door: new Path2D(door(14.35, p) + door(-16.75, p)), stab: new Path2D(put(STAB, p)), pod: new Path2D(put(POD, p)) }; };
  return { draw, length, plug, paths };
})();
