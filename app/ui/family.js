'use strict';
// The four aircraft, drawn from the side in metres and true to length: the nose and the tail move away from the wing, and the
// windows fill the room in between.
const Family = (() => {
  // metres longer (+) or shorter than the MAX 9, ahead of the wing and behind it
  const PLUG = { 7: [-4.0, -2.6], 8: [-1.68, -1.01], 9: [0, 0], 10: [1.02, .66] };
  const lerp = (a, b, k) => a + (b - a) * k, order = [7, 8, 9, 10];
  /** In between two aircraft: 8.5 is halfway from the 8 to the 9. */
  const plug = n => { const i = Math.min(2, Math.floor(n) - 7), k = n - 7 - i, a = PLUG[order[i]], b = PLUG[order[i + 1]]; return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]; };
  const at = (x, [f, r]) => x > 4.6 ? x + f : x < -9.4 ? x - r : x;
  const put = (d, p) => d.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, x, y) => `${+at(+x, p).toFixed(2)},${y}`);
  const BODY = 'M10,7.54C13.1,7.54 15.4,7.86 17.1,8.72C18.1,9.02 19.05,9.5 19.05,10.02C19.05,10.62 17.2,11.5 13.4,11.5L-11,11.5C-15.4,11.4 -19,9.9 -22.6,8.5C-22.95,8.34 -22.9,8.02 -22.5,7.98L-21.05,7.72L-22.72,.86C-22.8,.62 -22.7,.5 -22.45,.5L-21.6,.5C-21.3,.5 -21.1,.6 -20.95,.78L-17,5.62C-16.5,6.24 -15.9,6.52 -15.2,6.72L-12.4,7.54Z';
  const EYE = 'M16.05,8.72L17.1,8.72C17.45,8.88 17.75,9 18,9.12L17.1,9.16L16.05,9.02Z';
  const STAB = 'M-23.25,7.68C-22.9,7.58 -22.6,7.6 -22.2,7.66L-18.6,8.16C-17.9,8.3 -17.9,8.42 -18.6,8.6C-19.4,8.76 -20.4,8.74 -21.4,8.6Z';
  const WING = 'M-7.95,7.42L-7.5,7.42L-6.1,9.1C-5.95,9.28 -5.8,9.36 -5.55,9.4L3.1,10.35C3.6,10.45 3.6,10.7 3.1,10.78L-1.2,10.95C-3,10.95 -4.5,10.8 -5.8,10.1L-6.3,9.85L-7.35,10.42L-7.85,10.42L-7.4,9.4Z';
  const POD = 'M4.3,10.35C4.42,10.3 4.45,12.3 4.33,12.36C3.2,12.55 1.6,12.52 .5,12.36C-.4,12 -1.4,11.5 -2.65,10.5C-1.5,10.42 -.6,10.32 .3,10.16C1.7,10.02 3.3,10.05 4.3,10.35Z';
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
