'use strict';
// One airline's picture with any of its registrations on it. `look(true)` moves in on the tail, so it can be read:
// the wall does that by showing a part of the picture (`view`), a page by itself (`page`) gets it drawn that way.
function Plane(f, page) {
  const W = 1440, H = 810, ZOOM = 2.3, cv = document.createElement('canvas'), g = cv.getContext('2d'), pics = {};
  cv.width = W; cv.height = H; g.imageSmoothingQuality = 'high';
  let reg = f.first, seen = null, near = 0, goal = 0, dirty = false;
  const file = r => f.at ? f.code : r;
  const load = n => pics[n] ||= (() => { const i = new Image(); i.src = `img/${n}.webp`; i.ok = false; i.decode().then(() => createImageBitmap(i)).then(b => { i.map = b; i.ok = true; dirty = true; Gallery.wake(); }).catch(() => {}); return i; })();
  function view(near_ = near) {                                           // the middle of what is shown, and how close
    const [x, y, w, h] = f.at || [840, 490, 80, 36], e = near_ * near_ * (3 - 2 * near_);
    return [W / 2 + (Math.min(W - W / ZOOM / 2, x + w / 2 + 60) - W / 2) * e, H / 2 + (y + h / 2 - 20 - H / 2) * e, 1 + (ZOOM - 1) * e];
  }
  function draw() {
    const base = load(file(reg)), strip = f.at && load(f.code + '-regs'), ok = base.ok && (!f.at || strip.ok);
    if (ok) seen = reg; else if (!seen) return;               // until it has loaded, the one before stays
    const now = ok ? base : load(file(seen)), [x, y, w, h] = f.at || [], [cx, cy, k] = page ? view() : [W / 2, H / 2, 1];
    g.setTransform(k, 0, 0, k, W / 2 - cx * k, H / 2 - cy * k); g.drawImage(now.map, 0, 0, W, H);
    if (f.at) { const n = f.regs.indexOf(seen); if (n >= 0) g.drawImage(strip.map, n % f.cols * w, Math.floor(n / f.cols) * h, w, h, x, y, w, h); }
  }
  const P = {
    cv, get wait() { return !seen && !(load(file(reg)).ok && (!f.at || load(f.code + '-regs').ok)); }, get reg() { return reg; }, get view() { const [cx, cy, k] = view(); return [cx / W - .5 / k, cy / H - .5 / k, 1 / k]; },
    /** where the registration is in the picture once it has moved in, in parts of the picture */
    get spot() { const [cx, cy, k] = view(1), [x, y, w, h] = f.at || [840, 490, 80, 36], at = (v, c, n) => ((v - c) * k + n / 2) / n; return { x: at(x, cx, W), y: at(y, cy, H), w: w * k / W, h: h * k / H }; },
    show(r) { if (r === reg) return; reg = r; load(file(r)); dirty = true; Gallery.wake(); },
    look(on) { goal = on ? 1 : 0; if (calm.matches) { near = goal; dirty = true; } Gallery.wake(); },
    step(dt) { if (near !== goal) { near = goal > near ? Math.min(goal, near + dt / .75) : Math.max(goal, near - dt / .6); if (page) dirty = true; else if (!dirty) return 'view'; } if (!dirty) return false; dirty = false; draw(); return true; },
  };
  load(file(reg)); if (f.at) load(f.code + '-regs');
  return P;
}
