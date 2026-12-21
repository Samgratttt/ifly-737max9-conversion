'use strict';
// While liveries install, a brush paints them: each airline's paint goes over the one before, stroke by stroke.
// The jets are cut out in one pose (img/coat-*.webp), so painting is drawing the new one through the brush's bristles.
const Painter = (() => {
  const cv = document.getElementById('paint'), g = cv.getContext('2d'), skin = document.createElement('canvas'), s = skin.getContext('2d'), pics = {};
  const INK = { UAL: '#1457c4', ASA: '#0e6fa8', AMX: '#123c86', CMP: '#1e47a8', THY: '#e0161f', FDB: '#f5821f', 'PH-CDP': '#e3281d', 'PH-CDR': '#e3281d', 'TF-ICA': '#acddca', 'TF-ICB': '#6ae7b4', 'TF-ICC': '#a9e4f0', 'TF-ICD': '#e656b4', primer: '#8c8c8c' };
  const PASS = 2700, REST = 650, N = 34, ROWS = 7;           // one coat, the pause after it, bristles, strokes
  const hair = Array.from({ length: N }, (_, i) => ({ u: (i + .5) / N * 2 - 1, long: .72 + .28 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1), w: .8 + 1.1 * Math.abs(Math.sin(i * 78.233) * 12543.123 % 1), px: 0, py: 0 }));
  let on = false, raf = 0, last = 0, list = [], looks = [], now = null, was = null, t = 0, coat = null, W = 0, H = 0, X = 0, Y = 0, D = 1, b = null, slide = 1, slideV = 0, leaving = false, wet = 0, shape = [];
  const load = k => pics[k] ||= (() => { const i = new Image(); i.src = `img/coat-${k}.webp`; i.done = i.decode().then(() => createImageBitmap(i)).then(m => { i.map = m; }).catch(() => {}); return i; })();
  function size() {
    D = Math.min(1.5, devicePixelRatio || 1); cv.width = innerWidth * D; cv.height = innerHeight * D; const old = W && skin.width ? s.getImageData(0, 0, skin.width, skin.height) : null, ow = skin.width, oh = skin.height;
    const p = load('primer').map, k = p ? p.height / p.width : .4; W = Math.min(innerWidth * .8, innerHeight * .56 / k); H = W * k; X = (innerWidth - W) / 2; Y = 70; skin.width = Math.round(W * D); skin.height = Math.round(H * D);
    if (old) { const c = document.createElement('canvas'); c.width = ow; c.height = oh; c.getContext('2d').putImageData(old, 0, 0); s.drawImage(c, 0, 0, skin.width, skin.height); }
    coat = null; b ||= { x: innerWidth * .8, y: -H, vx: 0, vy: 0, a: .5, up: 1 };
  }
  // where the jet is along its length, so each stroke only just clears it
  function outline() { const c = document.createElement('canvas'); c.width = 48; c.height = 32; const q = c.getContext('2d', { willReadFrequently: true }); q.drawImage(load('primer').map, 0, 0, 48, 32); const d = q.getImageData(0, 0, 48, 32).data; shape = Array.from({ length: 48 }, (_, x) => { let lo = 32, hi = 0; for (let y = 0; y < 32; y++) if (d[(y * 48 + x) * 4 + 3] > 40) { lo = Math.min(lo, y); hi = Math.max(hi, y + 1); } return lo > hi ? null : [lo / 32, hi / 32]; }); }
  const reach = u => { let lo = 1, hi = 0; for (let i = -4; i <= 4; i++) { const r = shape[Math.max(0, Math.min(47, Math.round(u * 47) + i))]; if (r) { lo = Math.min(lo, r[0]); hi = Math.max(hi, r[1]); } } return lo > hi ? [.4, .6] : [lo, hi]; };
  const path = k => { const u = -.02 + 1.04 * k, [lo, hi] = reach(u), m = (lo + hi) / 2, h = (hi - lo) / 2 + .17; return [u * W, (m - h * Math.cos(k * ROWS * Math.PI)) * H]; };
  const paper = k => { const c = document.createElement('canvas'); c.width = skin.width; c.height = skin.height; c.getContext('2d').drawImage(load(k).map, 0, 0, c.width, c.height); return { c, fill: s.createPattern(c, 'no-repeat') }; };
  const over = m => { s.drawImage(m, 0, 0, skin.width, skin.height); };
  function next() {
    was = now; now = list.shift() || looks[(looks.indexOf(now) + 1) % looks.length]; if (now === was) now = 'primer'; t = 0; coat = null; load(now);
  }
  function bristles(from) {                                   // every hair drags its own line of the new livery
    if (!coat) coat = paper(now); const w = W * .105 * D; s.strokeStyle = coat.fill; s.lineCap = 'round';
    for (const h of hair) { const c = Math.cos(b.a), n = Math.sin(b.a), x = b.x * D + h.u * w * c, y = b.y * D + h.u * w * n; h.run = (h.run || 0) + Math.hypot(x - h.px, y - h.py);
      // towards its edges the brush runs dry: those hairs skip, so a stroke ends in streaks and not in a line
      const dry = Math.max(0, Math.abs(h.u) - .42) / .58, skip = Math.abs(Math.sin(Math.floor(h.run / (w * .22)) * 91.7 + h.u * 453.1) * 9973.7 % 1) < dry * .95;
      if (!from && !skip) { s.lineWidth = w * 2 / N * h.w * (1.15 - dry * .5); s.beginPath(); s.moveTo(h.px, h.py); s.lineTo(x, y); s.stroke(); } h.px = x; h.py = y; }
  }
  function brush() {
    const w = W * .105, L = w * 1.25, ink = INK[wet > .5 ? now : was] || '#fff'; g.save(); g.translate(X + b.x, Y + b.y); g.rotate(b.a);
    const lagX = Math.max(-1, Math.min(1, (b.vx * Math.cos(b.a) + b.vy * Math.sin(b.a)) / 1900)) * L * .55, press = Math.min(1, Math.hypot(b.vx, b.vy) / 1500), top = -L * (1 - press * .16);
    g.lineJoin = 'round'; g.lineCap = 'round'; const edge = () => { g.strokeStyle = '#000'; g.lineWidth = 9; g.stroke(); };
    const tuft = () => { g.beginPath(); g.moveTo(-w * .9, top); g.bezierCurveTo(-w * .98, top * .55, -w - lagX * .4, top * .3, -w * .98 - lagX, 0); hair.forEach((h, i) => { if (i % 2) g.lineTo(h.u * w - lagX, (h.long - .86) * L * .22); }); g.lineTo(w * .98 - lagX, 0); g.bezierCurveTo(w - lagX * .4, top * .3, w * .98, top * .55, w * .9, top); g.closePath(); };
    const body = () => { g.beginPath(); g.roundRect(-w * .95, top - w * .62, w * 1.9, w * .66, 5); };
    const grip = () => { const y = top - w * .6; g.beginPath(); g.moveTo(-w * .86, y); g.bezierCurveTo(-w * .8, y - w * .7, -w * .27, y - w * .75, -w * .25, y - w * 1.5); g.bezierCurveTo(-w * .22, y - w * 2.4, -w * .36, y - w * 2.7, -w * .33, y - w * 3.5); g.arc(0, y - w * 3.5, w * .33, Math.PI, 0); g.bezierCurveTo(w * .36, y - w * 2.7, w * .22, y - w * 2.4, w * .25, y - w * 1.5); g.bezierCurveTo(w * .27, y - w * .75, w * .8, y - w * .7, w * .86, y); g.closePath(); };
    for (const f of [grip, body, tuft]) { f(); edge(); }
    grip(); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(0, top - w * 4.12, w * .13, 0, 7); g.fillStyle = '#000'; g.fill();
    body(); g.fillStyle = '#bdbdbd'; g.fill(); g.strokeStyle = '#000'; g.lineWidth = 3; for (const y of [.18, .44]) { g.beginPath(); g.moveTo(-w * .93, top - w * y); g.lineTo(w * .93, top - w * y); g.stroke(); }
    tuft(); g.fillStyle = '#efefef'; g.fill(); g.save(); tuft(); g.clip(); g.fillStyle = ink; const dip = top * .62; g.beginPath(); g.moveTo(-w * 2.4, L); g.lineTo(-w * 2.4, dip); for (let i = 0; i <= 8; i++) g.lineTo((i / 4 - 1) * w * 1.1 - lagX * .4, dip + (i % 2 ? 1 : -1) * L * .07); g.lineTo(w * 2.4, dip); g.lineTo(w * 2.4, L); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 2; for (let i = 3; i < N; i += 5) { const u = hair[i].u * w; g.beginPath(); g.moveTo(u * .9, top); g.quadraticCurveTo(u, top * .5, u - lagX, -L * .12); g.stroke(); } g.restore(); g.restore();
  }
  function frame(at) {
    raf = 0; const dt = Math.min(.033, (at - last) / 1000 || .016); last = at;
    slideV += ((leaving ? -1.3 : 0) - slide) * (leaving ? 60 : 120) * dt - slideV * (leaving ? 9 : 20) * dt; slide += slideV * dt;
    if (leaving && slide < -1.05) return quit();
    const ready = now && load(now).map && slide < .12 && !leaving; let goal, stroke = false;
    if (ready) t += dt * 1000;
    const k = (t - 420) / PASS, wait = Math.max(0, t - 420 - PASS);     // it swings to the start, paints, and rests by the tail
    if (!ready || k < 0) goal = [-W * .02, -H * .05]; else if (k <= 1) { goal = path(k); stroke = true; } else goal = [W * 1.02, H * .12 + Math.sin(wait / 260) * 8];
    const ox = b.x, oy = b.y; if (stroke && b.up < .02) [b.x, b.y] = goal; else { const m = 1 - Math.exp(-dt * (stroke ? 40 : 9)); b.x += (goal[0] - b.x) * m; b.y += (goal[1] - b.y) * m; }
    b.up = stroke ? Math.max(0, b.up - dt * 7) : 1; const f = Math.min(1, dt * 16); b.vx += ((b.x - ox) / dt - b.vx) * f; b.vy += ((b.y - oy) / dt - b.vy) * f; b.a += (.36 + Math.max(-.3, Math.min(.3, b.vx / 4200)) + Math.max(-.16, Math.min(.16, b.vy / 9000)) - b.a) * Math.min(1, dt * 10);
    wet += ((k > -.12 ? 1 : 0) - wet) * Math.min(1, dt * 14);
    if (stroke) bristles(b.up > .98 || !hair[0].px); else hair[0].px = 0;
    if (ready && k > 1 && wait < 260) { s.globalAlpha = Math.min(1, dt * 16); over(load(now).map); s.globalAlpha = 1; }   // the last gaps close
    if (ready && wait >= 260 && wait - dt * 1000 < 260) { over(load(now).map); }
    if (ready && wait > REST) next();
    g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight); g.save(); g.translate(slide * innerWidth * 1.05, 0);
    const nod = k > 0 && k <= 1 ? Math.sin(k * ROWS * Math.PI) * 3 : 0; g.drawImage(skin, X, Y + nod, W, H); g.translate(leaving ? 0 : slide * innerWidth * .4, 0); brush(); g.restore();
    raf = requestAnimationFrame(frame);
  }
  function quit() { on = leaving = false; cancelAnimationFrame(raf); raf = 0; cv.hidden = true; now = was = null; list = []; b = null; W = 0; }
  addEventListener('resize', () => { if (on && load('primer').map) size(); });
  return {
    get on() { return on && !leaving; },
    /** the liveries that will be painted, in turn, for as long as it takes */
    plan(l) { looks = l.length ? l : ['UAL']; for (const k of ['primer', ...looks.slice(0, 2)]) load(k); },
    /** this one is being installed now: it's next */
    async show(k) {
      if (!looks.includes(k)) looks.push(k); if (on && !leaving) { if (k !== now && !list.includes(k)) list = [k]; return; }
      if (leaving) quit(); on = true; leaving = false; slide = 1; slideV = 0; list = []; now = null; document.body.classList.add('painting');
      await Promise.all([load('primer').done, load(k).done]); if (!on || !load('primer').map) return;
      cv.hidden = false; size(); outline(); over(load('primer').map); was = 'primer'; now = k; t = 0; if (calm.matches) { slide = 0; if (load(k).map) { s.clearRect(0, 0, skin.width, skin.height); over(load(k).map); } g.setTransform(D, 0, 0, D, 0, 0); g.drawImage(skin, X, Y, W, H); return; }
      last = performance.now(); raf ||= requestAnimationFrame(frame);
    },
    /** the finished jet leaves, and the brush with it */
    stop() { document.body.classList.remove('painting'); if (!on || leaving) return; if (!raf) return quit(); leaving = true; },
  };
})();
