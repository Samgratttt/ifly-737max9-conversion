'use strict';
// The black boxes behind an airline's registrations. A box is a thing of its own that travels: a new one splits off the
// nearest box and slides to its registration, one that is let go slides back, and all of them smear by their real speed.
// The labels lie on top and invert whatever is under them (see .reg-cells), so a passing box never hides one.
const Boxes = (() => {
  const host = document.getElementById('reg-boxes'), held = new Map(), loose = new Set(); let raf = 0, last = 0, glide = null, w = 0, h = 42;
  const make = cls => { const el = document.createElement('i'); el.className = cls; host.append(el); return { el, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, s: 1, ts: 1, vs: 0, wait: 0 }; };
  const spot = b => ({ x: b.offsetLeft, y: b.offsetTop });
  const put = b => { b.el.style.transform = `translate(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px) scale(${Math.max(0, b.s).toFixed(3)})`; b.el.style.opacity = b.s < .02 ? 0 : 1; };
  const still = b => { b.x = b.tx; b.y = b.ty; b.s = b.ts; b.vx = b.vy = b.vs = 0; b.blur?.(0, 0); put(b); };
  function step(now) {
    const dt = Math.min(.033, (now - last) / 1000 || .016); last = now; let busy = false;
    const all = [glide, ...held.values(), ...loose], moving = all.filter(b => b && (b.x !== b.tx || b.y !== b.ty || b.s !== b.ts));
    for (const b of moving) {
      if (b.wait > 0) { b.wait -= dt; busy = true; continue; }
      for (let k = 0; k < 4; k++) {                          // a stiff spring, in small steps so it can't run away
        const q = dt / 4, K = b === glide ? 620 : 330, C = b === glide ? 46 : 31;
        b.vx += ((b.tx - b.x) * K - b.vx * C) * q; b.vy += ((b.ty - b.y) * K - b.vy * C) * q; b.vs += ((b.ts - b.s) * K - b.vs * C) * q; b.x += b.vx * q; b.y += b.vy * q; b.s += b.vs * q;
      }
      if (Math.hypot(b.tx - b.x, b.ty - b.y) < .3 && Math.hypot(b.vx, b.vy) < 8 && Math.abs(b.ts - b.s) < .004 && Math.abs(b.vs) < .1) { still(b); if (loose.delete(b)) { b.blur?.gone(); b.el.remove(); } continue; }
      if (moving.length < 9) { b.blur ??= smear(b.el); const m = b === glide ? 5 : 22, f = b === glide ? .004 : .011, g = Math.abs(b.vs) * .7; b.blur(Math.min(m, Math.abs(b.vx) * f + g), Math.min(m, Math.abs(b.vy) * f + g)); }
      put(b); busy = true;
    }
    raf = busy ? requestAnimationFrame(step) : 0;
  }
  const go = () => { if (calm.matches) { for (const b of [glide, ...held.values()]) if (b) still(b); for (const b of loose) b.el.remove(); loose.clear(); return; } if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } };
  const near = p => { let best = null, far = 420; for (const b of held.values()) { const d = Math.hypot(b.tx - p.x, b.ty - p.y); if (b.ts && d < far) { far = d; best = b; } } return best; };
  return {
    /** another airline: nothing held, nothing pointed at */
    clear() { for (const b of [glide, ...held.values(), ...loose]) b?.blur?.gone(); held.clear(); loose.clear(); glide = null; host.replaceChildren(); },
    /** boxes for the picked ones. how: "open" (they are simply there), "pick" (split off and slide), "sift" (slide to their new places) */
    sync(cells, on, how) {
      w = cells.find(b => !b.hidden)?.offsetWidth || w; host.style.setProperty('--w', w + 'px'); let n = 0;
      for (const c of cells) {
        const r = c.dataset.r, want = on(r), p = spot(c); let b = held.get(r);
        if (want && !b) {
          const from = how === 'pick' ? near(p) : null; b = make('box'); Object.assign(b, from ? { x: from.x, y: from.y } : { ...p, s: how === 'open' ? 1 : 0 }, { tx: p.x, ty: p.y });
          b.wait = how === 'all' ? Math.min(.5, n++ * .008) : 0; put(b); held.set(r, b);
        } else if (!want && b) {
          held.delete(r); const to = how === 'pick' ? near(p) : null; if (to) { b.tx = to.tx; b.ty = to.ty; } else b.ts = 0;
          b.wait = how === 'all' ? Math.min(.4, n++ * .006) : 0; loose.add(b);
        } else if (b) { const s = c.hidden ? 0 : 1; if (!c.hidden) { if (!b.ts) { b.x = p.x; b.y = p.y; } b.tx = p.x; b.ty = p.y; } b.ts = s; }
      }
      go();
    },
    /** the outline goes to the registration the aircraft wears */
    at(c) {
      if (!c || c.hidden) { if (glide) { glide.ts = 0; go(); } return; }
      const p = spot(c), fresh = !glide; glide ||= make('box at'); if (fresh || !glide.ts) Object.assign(glide, p, { s: fresh ? 0 : glide.s }); glide.tx = p.x; glide.ty = p.y; glide.ts = 1; go();
    },
    /** every cell in sight is black, and they let go one after the other (or, on the way out, close up again) */
    veil(open, cols, rows, top) {
      const cw = host.parentElement.clientWidth / cols, all = [];
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const el = document.createElement('i'), far = x + y * .8; el.className = 'box veil'; Object.assign(el.style, { left: x * cw + 'px', top: top + y * h + 'px', width: Math.ceil(cw) + .5 + 'px' }); host.append(el);
        const k = [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], last = cols + rows * .8;
        all.push(el.animate(open ? k : k.reverse(), { duration: open ? 300 : 130, delay: open ? far * 20 : (last - far) * 9, easing: open ? 'cubic-bezier(.6,0,.15,1)' : 'cubic-bezier(.4,0,.6,1)', fill: 'both' }).finished.then(() => { if (open) el.remove(); }, () => {}));
      }
      return Promise.all(all);
    },
  };
})();
