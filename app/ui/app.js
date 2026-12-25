'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const gb = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB';
const keep = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const body = document.body.classList, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const shortName = i => i.kind === 'lights' ? 'Lighting' : i.airline.replace(/ (Dutch )?Airlines$/, '');
const OUT = 'cubic-bezier(.7,0,.1,1)';

let room = 'home';                                           // 'home', the family; '9', the MAX 9 with its liveries; '8', the MAX 8
let data = null, chosen = new Set(), working = false, query = '', mode = 'row', blocked = false;
let keys = false;                                            // was the keyboard used last?
addEventListener('keydown', () => { keys = true; }, true); addEventListener('pointerdown', () => { keys = false; }, true);
const items = kind => data.items.filter(i => i.kind === kind);
/* a card is an airline with its registrations, or the lighting; what gets installed are the parts behind it */
const partsOf = it => it.ids || [it.id], picked = it => partsOf(it).filter(i => chosen.has(i));
const part4 = id => data?.items.find(i => i.id === id), regOf = id => id.slice(7);
/* a jet picked while an engine filter is on starts on that engine; iFly has the 1B27 and the 1B28, and the tablet makes a 1B28 the B1 */
let engines = {};
const startsOn = r => engines[r] || (part4('livery-' + r)?.engine === '1B27' ? '1B27' : '1B28'), wanted = r => r && filter.engine && Spec.fits(r, { engine: filter.engine }) ? filter.engine === '1B27' ? '1B27' : '1B28' : '';
const held = i => chosen.has(i) && (!wanted(regOf(i)) || startsOn(regOf(i)) === wanted(regOf(i)));
function take(i) { const r = regOf(i), w = wanted(r); chosen.add(i); if (w) engines[r] = w; else delete engines[r]; }
const specText = r => Spec.text(r, chosen.has('livery-' + r) ? startsOn(r) : '');
function include(it, on) {
  if (on) for (const i of it.was?.length ? it.was : it.ids ? ['livery-' + (Spec.fits(it.live.reg, filter) ? it.live.reg : it.regs.find(r => Spec.fits(r, filter)) || it.live.reg)] : [it.id]) { chosen.add(i); if (it.ids && wanted(regOf(i))) engines[regOf(i)] = wanted(regOf(i)); }
  else { it.was = picked(it); it.was.forEach(i => chosen.delete(i)); }
}

/* ---------- giant type: each letter rolls through its own slot ---------- */
function roll(el, text, dir = 1, same = false) {
  if (el.dataset.text === text) return;
  const was = el.dataset.text || '', stays = i => same && was.length === text.length && was[i] === text[i];
  el.dataset.text = text; el.setAttribute('aria-label', text);
  const line = document.createElement('div'); line.className = 'line'; line.setAttribute('aria-hidden', 'true');
  line.innerHTML = [...text].map(c => `<span><i>${esc(c)}</i></span>`).join('');
  const old = [...el.children]; el.append(line);
  const room = el.parentElement.clientWidth, wide = line.offsetWidth; line.style.transformOrigin = '0 60%';
  if (wide > room) line.style.transform = `scale(${(room / wide).toFixed(4)})`;
  if (calm.matches) return old.forEach(o => o.remove());
  old.forEach(o => {
    const l = o.querySelectorAll('i');
    l.forEach((c, i) => stays(i) ? c.style.visibility = 'hidden' : c.animate([{ filter: 'blur(0px)' }, { transform: `translateY(${-105 * dir}%)`, filter: 'blur(14px)' }], { duration: 300, delay: i * 12, easing: 'cubic-bezier(.6,0,.9,.5)', fill: 'both' }));
    setTimeout(() => o.remove(), 320 + l.length * 12);
  });
  line.querySelectorAll('i').forEach((c, i) => stays(i) || ends(c.animate([{ transform: `translateY(${110 * dir}%) scaleY(1.35)`, filter: 'blur(18px)' }, { filter: 'blur(0px)', offset: .42 }, { transform: 'none', filter: 'blur(0px)' }], { duration: S.soft.duration * 1.1, delay: (old.length ? 130 : 0) + i * 26, easing: S.soft.easing, fill: 'backwards' })).catch(() => {}));
}
/* letters under the pointer go light */
function react(el) {
  el.addEventListener('pointermove', e => { if (calm.matches) return; el.querySelectorAll('i').forEach(i => { const r = i.getBoundingClientRect(), d = Math.abs(e.clientX - r.left - r.width / 2); i.style.fontVariationSettings = `"wght" ${Math.round(700 - 400 * Math.max(0, 1 - d / 170))}`; }); });
  el.addEventListener('pointerleave', () => el.querySelectorAll('i').forEach(i => { i.style.fontVariationSettings = ''; }));
}
react($('title')); react($('tour-title'));

/* ---------- odometer ---------- */
function odometer(el, unit = '') {
  const reel = '<span class="col"><span class="reel">' + [...'01234567890'].map(d => `<b>${d}</b>`).join('') + '</span></span>';
  el.innerHTML = reel.repeat(3) + (unit ? `<span>${unit}</span>` : '');
  const cols = [...el.querySelectorAll('.col')]; let now = 0, goal = 0, raf = 0;
  const W = .62;
  function paint(v) {
    for (let k = 0; k < 3; k++) {
      const p = 10 ** k, whole = Math.floor(v / p) % 10, low = (v % p) / p, part = k === 0 ? v % 1 : Math.max(0, (low - 1 + 1 / p) * p);
      cols[2 - k].firstElementChild.style.transform = `translateY(${-(whole + part) / 11 * 100}%)`;
      cols[2 - k].style.width = k === 0 || v >= p - (k ? 1 : 0) * .4 ? W + 'em' : '0em';
    }
  }
  const step = () => { now += (goal - now) * .16; if (Math.abs(goal - now) < .004) now = goal; paint(now); raf = now === goal ? 0 : requestAnimationFrame(step); };
  paint(0);
  return { to(v) { goal = v; if (calm.matches) { now = v; paint(v); } else raf ||= requestAnimationFrame(step); }, put(v) { now = goal = v; paint(v); } };
}
/* The big percentage: every digit is a wheel of its own. It smears while it spins and lands sharp. */
function wheels(el) {
  el.innerHTML = ('<span class="col"><span class="reel">' + [...'01234567890'].map(d => `<b>${d}</b>`).join('') + '</span></span>').repeat(3) + '<span>%</span>';
  const w = [...el.querySelectorAll('.col')].map((col, i) => ({ col, reel: col.firstElementChild, p: 10 ** (2 - i), at: 0, to: 0, v: 0, blur: smear(col) })); let raf = 0, last = 0, size = 0;
  const paint = () => { for (const c of w) { c.reel.style.transform = `translateY(${-(((c.at % 10) + 10) % 10) / 11 * 100}%)`; c.blur(0, calm.matches ? 0 : Math.min(size * .075, Math.abs(c.v) * size * .0052)); c.col.style.width = c.p === 1 || c.to > 0 ? '.62em' : '0em'; } };
  const step = now => {
    const dt = Math.min(.033, (now - last) / 1000); last = now; let busy = false;
    for (const c of w) { for (let n = 0; n < 3; n++) { c.v += ((c.to - c.at) * 300 - c.v * 27) * dt / 3; c.at += c.v * dt / 3; } if (Math.abs(c.to - c.at) < .002 && Math.abs(c.v) < .02) { c.at = c.to; c.v = 0; } else busy = true; }
    paint(); raf = busy ? requestAnimationFrame(step) : 0;
  };
  const set = v => { for (const c of w) c.to = Math.floor(v / c.p); };
  paint();
  return { to(v) { set(v); if (calm.matches) return this.put(v); if (!raf && w.some(c => c.to !== c.at)) { last = performance.now(); raf = requestAnimationFrame(step); } }, put(v) { set(v); size = parseFloat(getComputedStyle(el).fontSize); for (const c of w) { c.at = c.to; c.v = 0; } paint(); } };
}
const pctOdo = wheels($('pct-odo')), countOdo = odometer($('count-odo'));

/* ---------- magnetic round buttons ---------- */
for (const b of document.querySelectorAll('.go')) {
  let x = 0, y = 0, tx = 0, ty = 0, s = 1, ts = 1, vs = 0, raf = 0;
  const run = () => { x += (tx - x) * .16; y += (ty - y) * .16; vs += (ts - s) * .22; vs *= .72; s += vs; b.style.setProperty('--mx', x.toFixed(2) + 'px'); b.style.setProperty('--my', y.toFixed(2) + 'px'); b.style.setProperty('--s', s.toFixed(4)); raf = Math.abs(tx - x) + Math.abs(ty - y) + Math.abs(ts - s) + Math.abs(vs) > .01 ? requestAnimationFrame(run) : 0; };
  const wake = () => { if (!calm.matches) raf ||= requestAnimationFrame(run); };
  addEventListener('pointermove', e => {
    if (!b.offsetParent || b.disabled) { if (tx || ty) { tx = ty = 0; ts = 1; wake(); } return; }
    const r = b.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2, near = Math.hypot(dx, dy) < r.width * .95;
    const nx = near ? clamp(dx * .24, -26, 26) : 0, ny = near ? clamp(dy * .24, -26, 22) : 0;
    if (nx !== tx || ny !== ty) { tx = nx; ty = ny; ts = near ? 1.05 : 1; wake(); }
  });
  const ink = e => { const r = b.getBoundingClientRect(); b.style.setProperty('--ix', (e.clientX - r.left) / r.width * 100 + '%'); b.style.setProperty('--iy', (e.clientY - r.top) / r.height * 100 + '%'); };
  b.addEventListener('pointerenter', ink); b.addEventListener('pointerleave', ink);
  b.addEventListener('pointerdown', () => { ts = .9; wake(); }); addEventListener('pointerup', () => { if (ts === .9) { ts = 1.05; wake(); } });
}

/* ---------- the wall ---------- */
const stage = $('stage'), cur = $('cursor');
let cx = 0, cy = 0, kx = 0, ky = 0, ks = 0, kt = 0, curRaf = 0;
function cursor() {
  const vx = cx - kx, vy = cy - ky, sp = Math.min(.35, Math.hypot(vx, vy) / 260), an = Math.atan2(vy, vx); kx += vx * .2; ky += vy * .2; ks += (kt - ks) * .2;
  cur.style.opacity = Math.min(1, ks * 1.6); cur.style.transform = `translate(${kx}px,${ky}px) rotate(${an}rad) scale(${ks * (1 + sp)},${ks * (1 - sp)})`; cur.firstElementChild.style.transform = `rotate(${-an}rad)`;
  curRaf = Math.abs(vx) + Math.abs(vy) > .1 || Math.abs(kt - ks) > .004 ? requestAnimationFrame(cursor) : 0;
}
const cursorTo = (x, y, size) => { if (kt === 0 && ks < .05) { kx = x; ky = y; } cx = x; cy = y; if (size !== undefined) kt = calm.matches ? 0 : size; curRaf ||= requestAnimationFrame(cursor); };
const hint = e => { const t = Gallery.dragging ? 'Drag' : mode === 'ring' ? 'Spin' : mode === 'open' ? 'Close' : onPhoto(e) ? Gallery.items[Gallery.index]?.ids ? 'Choose' : 'Open' : e.clientX > innerWidth / 2 ? 'Next' : 'Back'; if ($('cursor-text').textContent !== t) $('cursor-text').textContent = t; };
const onPhoto = e => { const b = Gallery.box; return e.clientX > b.x && e.clientX < b.x + b.W && e.clientY > b.y && e.clientY < b.y + b.H; };
stage.addEventListener('pointermove', e => {
  if (mode !== 'grid' && mode !== 'regs' && !blocked && !working) { hint(e); cursorTo(e.clientX, e.clientY, Gallery.dragging ? .62 : 1); }
  if (Gallery.dragging) Gallery.pull(e.clientX);
  Gallery.pointer(e.clientX, e.clientY, mode === 'row' && onPhoto(e));
});
stage.addEventListener('pointerleave', e => { cursorTo(e.clientX, e.clientY, 0); Gallery.pointer(e.clientX, e.clientY, false); });
stage.addEventListener('pointerdown', e => {
  if (working || blocked) return;
  if (mode === 'grid' || mode === 'regs' || Gallery.zoomTo > 1) return;
  stage.setPointerCapture(e.pointerId); Gallery.grab(e.clientX); cursorTo(e.clientX, e.clientY, .62);
});
const drop = e => {
  if (!Gallery.dragging) { if (mode === 'open' && Gallery.zoomTo > 1 && e.type === 'pointerup') enter('row'); return; }
  if (!Gallery.release() && e.type === 'pointerup') {
    if (mode === 'ring' || mode === 'open') enter('row');
    else if (onPhoto(e)) enter(Gallery.items[Gallery.index].ids ? 'regs' : 'open');
    else Gallery.go(Gallery.index + (e.clientX > innerWidth / 2 ? 1 : -1));
  }
  if (mode === 'grid' || mode === 'regs') return cursorTo(e.clientX, e.clientY, 0);
  hint(e); cursorTo(e.clientX, e.clientY, 1);
};
stage.addEventListener('pointerup', drop); stage.addEventListener('pointercancel', drop);
let wheelAt = 0;
addEventListener('wheel', e => { if (room !== '9' || (mode !== 'row' && mode !== 'open') || blocked || working || !$('tour').hidden || $('ask').open) return; const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (Math.abs(d) < 8 || performance.now() - wheelAt < 150) return; wheelAt = performance.now(); if (mode === 'open') return Gallery.closer(d); Gallery.go(Gallery.goal + Math.sign(d)); }, { passive: true });
addEventListener('keydown', e => {
  if (working || !$('tour').hidden || $('ask').open || e.target.tagName === 'INPUT') return;
  if (room === '8') { if (e.key === 'Escape') goHome(); return; }
  if (room !== '9' || !data) return;
  if (e.key === 'Escape' && mode === 'row') return goHome();
  if (mode === 'grid' || mode === 'regs') { if (e.key === 'Escape') enter(mode === 'regs' ? regFrom : 'row'); return; }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { if (mode === 'ring') enter('row'); Gallery.go(Gallery.goal + (e.key === 'ArrowRight' ? 1 : -1)); }
  if (mode === 'open' && e.key === 'Escape') return enter('row');
  if (e.key === 'Enter' && e.target === stage && !blocked) enter(mode === 'row' ? Gallery.items[Gallery.index].ids ? 'regs' : 'open' : 'row');
  if (e.key === ' ' && e.target === stage && mode === 'row') { e.preventDefault(); $('pick').click(); }
});
Gallery.onIndex = (i, d) => { if ((mode === 'row' || mode === 'open') && !working && !blocked && !panning) tell(i, d); };
let panning = false; const whip = smear($('gl'));
Gallery.onFrame = g => {
  whip(calm.matches || mode !== 'row' ? 0 : Math.min(34, Math.max(0, Math.abs(g.speed) - 1.6) * g.box.W * .0042), 0);
  [...$('ruler').children].forEach((b, i) => b.firstElementChild.style.setProperty('--k', Math.max(0, 1 - Math.abs(i - g.pos) / 1.6).toFixed(3)));
  if (mode === 'row' && !calm.matches) $('title').style.fontVariationSettings = Math.abs(g.speed) > .06 ? `"wght" ${Math.round(700 - Math.min(420, Math.abs(g.speed) * 75))}` : '';
};
Gallery.chosen = id => { const it = Gallery.items.find(i => i.id === id); return !!it && partsOf(it).some(i => chosen.has(i)); };
function tell(i, d = 1) {
  const it = Gallery.items[i]; if (!it) return;
  if ($('pick').hidden && mode === 'row') parts('row');
  roll($('title'), shortName(it), d); retext($('sub'), it.kind === 'lights' ? `By ${it.credit}` : which(it) + fact(it)); pickState(false);
  $('reg-open').hidden = !it.ids || mode !== 'row'; $('reg-all').hidden = $('spec').hidden = mode !== 'regs'; if (it.ids) $('reg-open').textContent = `Choose from ${it.ids.length}`;
  if (mode === 'open') retext($('brand'), it.title);
}
/* what each livery costs in space, or that it's already there */
const which = it => { const l = picked(it).map(regOf), a = l.includes(it.live.reg) ? it.live.reg : l[0] || it.live.reg; return l.length > 1 ? `${a} and ${l.length - 1} more` : a; };
/* a card's state and space, from the registrations picked in it */
async function weigh(it) {
  const l = picked(it), st = l.map(i => part4(i)?.state), run = it.run = (it.run || 0) + 1;
  it.state = l.length && st.every(s => s === 'current') ? 'current' : st.includes('outdated') ? 'outdated' : 'absent';
  const m = await api.measure(l.length ? l.filter(i => part4(i)?.state !== 'current') : partsOf(it).slice(0, 1)).catch(() => null); if (run !== it.run) return; it.disk = m?.disk || 0;
  if (mode === 'row' && !working && !blocked && !$('pick').hidden && !body.contains('booting') && it === Gallery.items[Gallery.index]) tell(Gallery.index);
  if (mode === 'regs') regFacts();
}
const fact = it => it.state === 'current' ? ', installed' : it.state === 'outdated' ? ', update ready' : it.disk ? ', ' + gb(it.disk) : '';
function pickState(anim) {
  const it = Gallery.items[Gallery.index]; if (!it) return;
  const one = mode === 'regs', on = one ? chosen.has('livery-' + it.live.reg) : picked(it).length > 0, was = $('pick').getAttribute('aria-checked') === 'true';
  $('pick').setAttribute('aria-checked', on); $('pick').setAttribute('aria-label', `Include ${one ? it.live.reg : it.title}`); $('pick-label').textContent = on ? 'Included' : 'Left out';
  if (anim || on !== was) knob($('pick').firstElementChild, on, 22);
}
/* toggle squash */
function knob(sw, on, far) {
  const k = sw.firstElementChild, b = on ? far : 0, w = k.offsetWidth || 22;
  move(k, [{ transform: `translateX(${on ? 0 : far - 9}px)`, width: w + 9 + 'px' }, { transform: `translateX(${b}px) scale(.74,1.2)`, width: w + 'px', offset: .5 }, { transform: `translateX(${b}px) scale(1.08,.94)`, width: w + 'px', offset: .75 }, { transform: `translateX(${b}px)`, width: w + 'px' }], { duration: 460, easing: 'cubic-bezier(.3,0,.2,1)' });
  move(sw, [{ transform: 'none' }, { transform: `translateX(${on ? 3 : -3}px) scale(1.07,.92)`, offset: .45 }, { transform: 'none' }], { duration: 460, easing: 'ease-out' });
}
function flip(it) { const on = !picked(it).length; include(it, on); Gallery.wake(); summary(); weigh(it); return on; }
$('pick').onclick = () => { const it = Gallery.items[Gallery.index]; if (!it || working) return; if (mode === 'regs') return pickReg(it.live.reg); flip(it); pickState(true); tell(Gallery.index); };

/* ---------- views ---------- */
const UI = { row: ['title', 'meta'], open: ['title', 'meta'], regs: ['title', 'meta'], grid: ['count'], ring: ['title', 'meta'], run: ['pct-odo', 'now', 'meta'], bad: ['title', 'checks'] };
function parts(name) { for (const id of ['title', 'meta', 'count', 'pct-odo', 'now', 'checks']) $(id).hidden = !UI[name].includes(id); $('pick').hidden = name !== 'row' && name !== 'regs'; $('spec').hidden = name !== 'regs'; $('reg-open').hidden = name !== 'row' || !Gallery.items[Gallery.index]?.ids; $('reg-all').hidden = name !== 'regs'; }
function enter(m, opt = {}) {
  const from = mode; mode = m; if (m !== 'grid' && m !== 'regs') filter.engine = filter.door = ''; if (m === 'regs' && from !== 'regs') regFrom = from === 'grid' ? 'grid' : 'row';
  for (const c of ['row', 'grid', 'ring', 'open', 'regs']) body.toggle(c, c === m);
  const shut = m === 'grid' || m === 'open', at = Gallery.items[Gallery.index]; retext($('brand'), m === 'open' ? at.title : brand());
  $('view').classList.toggle('on', shut); $('view').setAttribute('aria-pressed', shut); retext($('view-label'), shut ? 'Close' : 'All liveries');
  if (m !== 'row') { if (m === 'grid' || m === 'regs') cursorTo(cx, cy, 0); $('title').style.fontVariationSettings = ''; }
  if (m !== 'grid') { if (from === 'grid' && m === 'regs' && !calm.matches) captionsOut(); else $('cells').hidden = true; if ($('search').classList.contains('open')) search(false, true); }
  const back = from === 'regs' && m !== 'regs' && !calm.matches; if (from === 'regs' && m !== 'regs') closeRegs(at); for (const g of Gallery.items) if (g.ids) back && g === at ? setTimeout(() => mode !== 'regs' && g.live.look(false), EXIT) : g.live.look(m === 'regs' && g === at);
  if (m === 'regs' && from !== 'regs') Gallery.apart = from === 'grid' ? { ids: Gallery.show || Gallery.items.map(i => i.id), at: Gallery.cells, hero: at.id } : null;
  Gallery.set(m === 'regs' ? 'side' : m, { show: m === 'grid' ? matches() : null, ...(m === 'regs' || back ? { hero: at.id, turn: back ? -1 : 1, hold: back ? EXIT / 1000 : 0 } : {}), ...opt });
  if (from !== m && m !== 'regs' && from !== 'regs' && !calm.matches && !body.contains('booting')) $('gl').animate([{ filter: 'blur(0px)' }, { filter: 'blur(16px)', offset: .3 }, { filter: 'blur(0px)' }], { duration: 520, easing: 'ease-out' });
  if (working) return;
  parts(blocked ? 'bad' : m);
  if (m === 'row' && !blocked) { $('title').dataset.text = ''; $('title').replaceChildren(); tell(Gallery.index, 1); }
  if (m === 'regs') { if (from === 'grid') $('sub').textContent = ''; openRegs(at); }
  if (m === 'grid') { sieve($('all-sieve'), ALLREGS); cells(true, back ? EXIT : 0); count(); move($('count'), [{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], S.soft, { delay: 120 }); }
}
$('view').onclick = () => { if (!working && data?.items.length) enter(mode === 'grid' || mode === 'open' ? 'row' : 'grid'); };
/* the filter: by engine and by mid exit, the same one in All liveries and in an airline */
const filter = { engine: '', door: '' }, filtering = () => !!(filter.engine || filter.door);
function sieve(box, regs) {                                   // only what these registrations differ in; what is on can always be let go
  const row = (kind, name, all) => { const n = k => regs.filter(r => Spec.fits(r, { [kind]: k })).length, l = Object.keys(all).filter(k => filter[kind] === k || n(k)); return l.length > 1 || filter[kind] ? `<div role="group" aria-label="${name}"><span>${name}</span>${l.map(k => `<button type="button" data-kind="${kind}" data-k="${k}" aria-pressed="${filter[kind] === k}">${all[k].replace('LEAP-', '')}</button>`).join('')}</div>` : ''; };
  box.innerHTML = row('engine', 'Engine', Spec.ENGINES) + row('door', 'Door', Spec.DOORS); box.hidden = !box.innerHTML;
}
for (const id of ['reg-sieve', 'all-sieve']) $(id).onclick = e => {
  const b = e.target.closest('button'); if (!b || working) return; const { kind, k } = b.dataset; filter[kind] = filter[kind] === k ? '' : k;
  sieve($(id), id === 'reg-sieve' ? regAt().regs : ALLREGS); $(id).querySelector(`[data-k="${k}"]`)?.focus({ preventScroll: true });
  if (id === 'reg-sieve') { sift(true); regFacts(); } else { find(); count(); }
};
const ALLREGS = FLEETS.flatMap(f => f.regs), fitting = (it, q = query.trim().toLowerCase()) => (it.regs || []).filter(r => Spec.fits(r, filter) && (!q || (it.title + ' ' + (it.paints ? paintOf(it, r).name + ' ' : '') + r).toLowerCase().includes(q)));
const matches = () => { const q = query.trim().toLowerCase(); 
  return Gallery.items.filter(i => {
    if (filtering()) { const l = fitting(i); if (l.length && !l.includes(i.live.reg)) i.live.show(l[0]); return l.length > 0; }
    if (!q || (i.title + ' ' + i.credit).toLowerCase().includes(q)) return true;
    const r = i.regs?.find(r => r.toLowerCase().includes(q)) || i.paints?.find(p => p.name.toLowerCase().includes(q))?.regs[0]; if (r) i.live.show(r); return !!r;       // the picture shows the one that was found
  }).map(i => i.id); };
function captionsOut() {                                      // the names go first, out of focus, those nearest the chosen one soonest
  const box = $('cells'), at = Gallery.cells[(Gallery.show || []).indexOf(Gallery.items[Gallery.index].id)] || { x: 0, y: 0 };
  for (const c of box.children) c.animate([{ filter: 'blur(0px)', opacity: 1 }, { filter: 'blur(12px)', opacity: 0 }], { duration: 170, delay: Math.hypot(parseFloat(c.style.left) - at.x, parseFloat(c.style.top) - at.y) * .06, easing: 'ease-in', fill: 'forwards' });
  setTimeout(() => { if (mode !== 'grid') box.hidden = true; }, 280);
}
function cells(enterNow, late = 0) {
  const box = $('cells'), ids = Gallery.show, pos = Gallery.cells; box.hidden = false; for (const c of box.children) c.getAnimations().forEach(a => a.cancel());
  const had = new Map([...box.querySelectorAll('.cell')].map(c => [c.dataset.id, c]));
  box.querySelector('.empty')?.remove();
  if (!ids.length) box.insertAdjacentHTML('beforeend', `<p class="empty">${query.trim() ? `Nothing matches “${esc(query.trim())}”.` : 'No jet has both.'}</p>`);
  for (const [id, c] of had) if (!ids.includes(id)) { had.delete(id); c.remove(); }
  ids.forEach((id, k) => {
    const it = Gallery.items.find(i => i.id === id), p = pos[k]; let c = had.get(id); const isNew = !c;
    if (isNew) {
      c = document.createElement('div'); c.className = 'cell row'; c.dataset.id = id;
      c.innerHTML = `<button class="cap" type="button"><span><b>${esc(shortName(it))}</b><small></small></span></button><button class="pic" type="button" tabindex="-1" aria-hidden="true"></button><button class="flip" type="button" role="switch"><span class="sw"><i></i></span></button>`;
    }
    box.append(c);
    cellState(c, it);
    const old = c.style.left ? [parseFloat(c.style.left), parseFloat(c.style.top)] : null;
    Object.assign(c.style, { left: p.x + 'px', top: p.y + 'px', width: p.w + 'px', height: p.h + p.cap + 'px' });
    if (enterNow || isNew) move(c.firstElementChild, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], S.soft, { delay: late + 300 + k * 34 }), move(c.lastElementChild, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], S.soft, { delay: late + 330 + k * 34 });
    else if (old) move(c, [{ transform: `translate(${old[0] - p.x}px,${old[1] - p.y}px)` }, { transform: 'none' }], S.soft, { delay: k * 32 });
  });
}
function cellState(c, it) {
  const on = picked(it).length > 0, b = c.querySelector('.flip'); b.setAttribute('aria-checked', on); b.setAttribute('aria-label', `Include ${it.title}`); c.querySelector('.cap').setAttribute('aria-label', it.ids ? `Choose ${it.title} registrations` : it.title);
  c.querySelector('small').textContent = !it.ids ? 'All aircraft' : filtering() ? `${fitting(it).length} match${fitting(it).length > 1 ? 'es' : ''}` : on ? `${picked(it).length} of ${it.ids.length}` : `${it.ids.length} registration${it.ids.length > 1 ? 's' : ''}`; return on;
}
$('cells').onclick = e => {
  const c = e.target.closest('.cell'), it = c && Gallery.items.find(i => i.id === c.dataset.id); if (!it) return;
  if (it.ids && !e.target.closest('.flip')) { Gallery.go(Gallery.items.indexOf(it), true); return enter('regs', { find: query.trim() }); }
  flip(it); knob(c.querySelector('.sw'), cellState(c, it), 18); count();
};
$('cells').addEventListener('pointermove', e => Gallery.pointer(e.clientX, e.clientY, true)); $('cells').addEventListener('pointerout', e => { if (!e.relatedTarget?.closest?.('.cell')) Gallery.pointer(e.clientX, e.clientY, false); });
$('cells').addEventListener('pointerdown', e => { const c = e.target.closest('.flip'); if (!c || calm.matches) return; const on = c.getAttribute('aria-checked') === 'true', a = c.querySelector('.sw i').animate([{}, { width: '26px', transform: `translateX(${on ? 10 : 0}px)` }], { duration: 130, easing: 'ease-out', fill: 'forwards' }); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => a.cancel(), { once: true }); });
function count() {
  const l = items('livery'), n = l.filter(i => chosen.has(i.id)).length;
  countOdo.to(n); $('pick-count').textContent = `of ${l.length} registrations`; $('count').setAttribute('aria-label', `${n} of ${l.length} registrations`); $('pick-toggle').textContent = n ? 'Clear all' : 'One of each';
}
$('pick-toggle').onclick = () => {
  const l = Gallery.items.filter(i => i.ids), on = !l.some(i => picked(i).length);
  l.forEach((it, k) => setTimeout(() => { if (on !== picked(it).length > 0) { if (on) it.was = null; include(it, on); weigh(it); } Gallery.wake(); const c = $('cells').querySelector(`[data-id="${it.id}"]`); if (c && (c.querySelector('.flip').getAttribute('aria-checked') === 'true') !== on) { cellState(c, it); knob(c.querySelector('.sw'), on, 18); } count(); if (k === l.length - 1) summary(); }, calm.matches ? 0 : k * 30));
};

/* ---------- one airline's registrations: point at one and the aircraft wears it, press it and it comes along ---------- */
let regWait = 0, regFrom = 'row', regRun = 0; const regCells = () => [...$('reg-list').querySelectorAll('[data-r]')], heads = () => [...$('reg-list').querySelectorAll('.coat')];
/* an airline with more than one paint: each paint is a drop-down, one open at a time; a search or a filter opens every one it finds something in */
let open_ = ''; const inPaint = r => { const f = regAt(); return !f.paints || paintOf(f, r).name === open_; };
const regAt = () => Gallery.items[Gallery.index];
/* the corner text makes way whenever something on its left would touch it, whatever either of them says */
{
  const left = ['spec', 'sub', 'reg-all', 'all-sieve', 'search'].map($), all = [...left, $('sum')];
  const room = () => { const x = $('sum').getBoundingClientRect(); body.toggle('tight', x.width > 0 && left.some(e => { const r = e.getBoundingClientRect(); return r.width && r.right > x.left - 20 && r.bottom > x.top && r.top < x.bottom; })); };
  const eye = new ResizeObserver(room); all.forEach(e => eye.observe(e)); addEventListener('resize', room);
}
/* what Pick all is about: with a filter on, only what it lets through */
const shownIds = () => regAt().ids.filter(i => Spec.fits(regOf(i), filter) && (!open_ || inPaint(regOf(i))));
function regFacts() {
  const it = regAt(), n = picked(it).length, l = shownIds(), m = l.filter(held).length; $('spec').textContent = specText(it.live.reg); retext($('sub'), `${n} of ${it.ids.length} picked${n ? fact(it) : ''}`); $('reg-all').hidden = !l.length; $('reg-all').textContent = m ? filtering() ? `Clear these ${m}` : 'Clear' : l.length > 1 ? `Pick ${filtering() ? 'these' : 'all'} ${l.length}` : 'Pick';
}
function wear(r, now) {
  clearTimeout(regWait);
  regWait = setTimeout(() => { if (mode !== 'regs') return; const it = regAt(); it.live.show(r); roll($('title'), r, 1, true); $('spec').textContent = specText(r); pickState(false); Boxes.at(regCells().find(b => b.dataset.r === r)); }, now ? 0 : 70);
}
function openRegs(it) {
  regRun++; $('regs').hidden = false; $('regs').inert = false; $('regs').getAnimations({ subtree: true }).forEach(a => a.cancel()); exitSpot(); $('reg-exit-text').textContent = `Exit ${it.title}`;
  const l = $('reg-list'), ok = r => Spec.fits(r, filter), have = picked(it).map(regOf).filter(ok); if (have.length ? !have.includes(it.live.reg) : !ok(it.live.reg)) it.live.show(have[0] || it.regs.find(ok) || it.live.reg);
  const cell = r => `<button type="button" role="checkbox" data-r="${esc(r)}">${esc(r)}</button>`, want = (Gallery.find || '').toLowerCase(); open_ = want && it.paints?.find(p => p.name.toLowerCase().includes(want))?.name || '';
  l.innerHTML = it.paints ? it.paints.map(p => `<button type="button" class="coat" data-p="${esc(p.name)}"><b>${esc(p.name)}</b><small></small><svg aria-hidden="true"><use href="#i-back"/></svg></button>` + p.regs.map(cell).join('')).join('') : it.regs.map(cell).join(''); $('reg-scroll').scrollTop = 0; l.style.setProperty('--n', it.regs[0].length > 7 ? 2 : 3);
  $('reg-in').value = Gallery.find && it.regs.some(r => r.toLowerCase().includes(Gallery.find.toLowerCase())) ? Gallery.find : ''; Gallery.find = ''; document.querySelector('.find').hidden = it.regs.length < 12; sieve($('reg-sieve'), it.regs); Boxes.clear(); sift(); marks('open');
  $('title').dataset.text = ''; $('title').replaceChildren(); wear(it.live.reg, true); regFacts();
  regCells().find(b => b.dataset.r === it.live.reg)?.scrollIntoView({ block: 'nearest' }); if (!calm.matches) unfold(it); if (keys) (it.regs.length < 12 ? l.firstElementChild : $('reg-in')).focus();
}
/* in: the airline's name sweeps past behind its aircraft, and the list comes after it, row by row, out of a blur. Out: the same, the other way */
function sweep(it, dir) {
  const el = $('sweep'), blur = el.smear ??= smear(el), run = el.run = (el.run || 0) + 1, MS = dir > 0 ? 430 : 820; el.textContent = shortName(it); el.style.visibility = 'visible';
  const w = el.offsetWidth, y = Gallery.side.y + Gallery.side.H / 2 - el.offsetHeight * .54, a = innerWidth + 60, z = -w - 60, mid = (a + z) / 2, soft = Math.min(260, innerWidth * .16), t0 = performance.now(); let was = null;
  // in, it whips past and pulls the list after it; out, it slows down for as long as it takes to read
  const x = k => dir > 0 ? a + (z - a) * (k < .5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2) : k < .32 ? mid + soft + (a - mid - soft) * (1 - k / .32) ** 3 : k > .68 ? mid - soft + (z - mid + soft) * ((k - .68) / .32) ** 3 : mid + soft * (1 - (k - .32) / .18);
  const step = now => { if (el.run !== run) return; const k = Math.min(1, Math.max(0, now - t0) / MS), at = x(dir > 0 ? k : 1 - k); el.style.transform = `translate(${at.toFixed(1)}px,${y.toFixed(1)}px)`; if (was !== null) blur(Math.min(90, Math.abs(at - was) * .45), 0); was = at; if (k < 1) requestAnimationFrame(step); else { blur(0, 0); el.style.visibility = 'hidden'; } };
  requestAnimationFrame(step);
}
const inSight = () => { const s = $('reg-scroll'), l = regCells().filter(b => !b.hidden && b.offsetTop + 42 > s.scrollTop && b.offsetTop < s.scrollTop + s.clientHeight), n = +$('reg-list').style.getPropertyValue('--n'); return l.map((b, i) => [b, i % n, Math.floor(i / n)]); };
const SETTLE = { duration: 620, easing: 'cubic-bezier(.12,.85,.15,1)' };
function unfold(it) {
  sweep(it, 1); const s = $('reg-scroll');
  move($('reg-exit'), [{ transform: 'translateX(-70px)', filter: 'blur(14px)', opacity: 0 }, { transform: 'none', filter: 'blur(0px)', opacity: 1 }], SETTLE, { delay: 520, duration: 460 });
  move(document.querySelector('.find'), [{ clipPath: 'inset(0 0 0 100%)', transform: 'translateX(90px)' }, { clipPath: 'inset(0 0 0 0)', transform: 'none' }], SETTLE, { delay: 250 });
  move(s, [{ filter: 'blur(22px)' }, { filter: 'blur(0px)' }], SETTLE, { delay: 300, duration: 520 });
  for (const [b, c, r] of inSight()) move(b, [{ transform: `translateX(${190 + c * 60}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], SETTLE, { delay: 290 + c * 45 + r * 24 });
  move($('title'), [{ filter: 'blur(26px)', transform: 'translateX(60px)' }, { filter: 'blur(0px)', transform: 'none' }], SETTLE, { delay: 200 });
}
const EXIT = 130;                                             // from here the wall waits this long before it takes the picture back
async function closeRegs(it) {
  const el = $('regs'), run = ++regRun, end = () => { if (run === regRun) el.hidden = true; }; el.inert = true; clearTimeout(regWait); if (calm.matches) return end();
  const t = { duration: 230, easing: 'cubic-bezier(.6,0,.9,.35)', fill: 'forwards' }; sweep(it, -1); Boxes.fold();
  $('reg-exit').animate([{ transform: 'none', filter: 'blur(0px)', opacity: 1 }, { transform: 'translateX(-70px)', filter: 'blur(14px)', opacity: 0 }], { ...t, duration: 150 });
  document.querySelector('.find').animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 0 100%)' }], t); $('reg-scroll').animate([{ filter: 'blur(0px)' }, { filter: 'blur(22px)' }], t);
  for (const [b, c, r] of inSight()) b.animate([{ transform: 'none', opacity: 1 }, { transform: `translateX(${190 + c * 60}px)`, opacity: 0 }], { ...t, delay: (2 - c) * 22 + r * 9 });
  await wait(420); end();
}
const exitSpot = () => { const s = Gallery.side; $('regs').style.setProperty('--sx', s.x + 'px'); $('regs').style.setProperty('--sy', s.y + 'px'); };
function marks(how = 'pick') { const l = regCells(), on = r => chosen.has('livery-' + r); for (const b of l) b.setAttribute('aria-checked', on(b.dataset.r)); headFacts(); Boxes.sync(l, on, how); }
function headFacts() { for (const h of heads()) { const p = regAt().paints.find(p => p.name === h.dataset.p), n = p.regs.filter(r => chosen.has('livery-' + r)).length; h.querySelector('small').textContent = n ? `${n} of ${p.regs.length} picked` : `${p.regs.length} registration${p.regs.length > 1 ? 's' : ''}`; } }
/* open one: its registrations come down out of a blur, and the boxes go with them */
function openPaint(name) {
  open_ = open_ === name ? '' : name; sift(); marks('sift'); regFacts(); const h = heads().find(h => h.dataset.p === name), s = $('reg-scroll'), l = regCells().filter(b => !b.hidden);
  if (!open_) return Boxes.at(null); const to = l.find(b => chosen.has('livery-' + b.dataset.r)) || l[0]; s.scrollTop = Math.max(0, h.offsetTop); if (to) wear(to.dataset.r, true); if (calm.matches) return;
  const n = +$('reg-list').style.getPropertyValue('--n'); for (const [b, c, r] of inSight()) move(b, [{ transform: `translateY(${-24 - r * 6}px)`, opacity: 0, filter: 'blur(8px)' }, { transform: 'none', opacity: 1, filter: 'blur(0px)' }], SETTLE, { delay: c * 28 + r * 20, duration: 460 });
}
function sift(how) {
  const q = $('reg-in').value.trim().toLowerCase(), l = regCells(), all = !!q || filtering(); let first = null;
  for (const b of l) { b.hidden = !!q && !b.dataset.r.toLowerCase().includes(q) || !Spec.fits(b.dataset.r, filter) || !all && !inPaint(b.dataset.r); if (!b.hidden) first ||= b; }
  for (const h of heads()) { const some = l.some(b => !b.hidden && paintOf(regAt(), b.dataset.r).name === h.dataset.p); h.hidden = all && !some; h.setAttribute('aria-expanded', some); } if (all) open_ = '';
  $('reg-scroll').classList.toggle('none', !first && all); if (!first) Boxes.at(null); if (how) { marks('sift'); wear((q || filtering()) && first && !l.some(b => !b.hidden && b.dataset.r === regAt().live.reg) ? first.dataset.r : regAt().live.reg); } else if ((q || filtering()) && first && !l.some(b => !b.hidden && b.dataset.r === regAt().live.reg)) wear(first.dataset.r);
}
function pickReg(r) { const i = 'livery-' + r, it = regAt(); held(i) ? chosen.delete(i) : take(i); it.was = null; marks(); wear(r, true); setTimeout(() => pickState(true)); Gallery.wake(); regFacts(); weigh(it); summary(); }
$('reg-list').onclick = e => { const b = e.target.closest('button'); if (b && !working) b.dataset.p ? !b.matches('[aria-expanded=true]') || open_ ? openPaint(b.dataset.p) : 0 : pickReg(b.dataset.r); };
$('reg-list').addEventListener('pointerover', e => { const b = e.target.closest('button'); if (b?.dataset.r) wear(b.dataset.r); }); $('reg-list').addEventListener('focusin', e => { if (keys && e.target.dataset.r) wear(e.target.dataset.r); });
$('reg-in').oninput = () => sift(true);
$('reg-exit').onclick = () => enter(regFrom);
$('reg-in').onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); if (!e.target.value) return enter(regFrom); e.target.value = ''; sift(true); } if (e.key === 'Enter') { const b = $('reg-list').querySelector('[data-r]:not([hidden])'); if (b) pickReg(b.dataset.r); } };
$('reg-open').onclick = () => { if (!working) enter('regs'); };
$('reg-all').onclick = () => { const it = regAt(), l = shownIds(), on = !l.some(held); for (const i of l) if (on) take(i); else if (held(i)) chosen.delete(i); it.was = null; marks('all'); pickState(true); Gallery.wake(); regFacts(); weigh(it); summary(); };
function search(open, quiet) {
  const s = $('search'); s.classList.toggle('open', open); $('search-open').classList.toggle('on', open);
  $('search-open').setAttribute('aria-expanded', open); $('search-open').setAttribute('aria-label', open ? 'Close search' : 'Search liveries'); $('search-in').tabIndex = open ? 0 : -1;
  move(s, [{ width: open ? '46px' : '270px' }, { width: open ? '270px' : '46px' }], S.snappy);
  if (open) $('search-in').focus(); else { $('search-in').value = query = ''; if (!quiet) { find(); $('search-open').focus(); } }
}
const find = () => { Gallery.set('grid', { show: matches() }); cells(); };
$('search-open').onclick = () => search(!$('search').classList.contains('open'));
$('search-in').oninput = e => { query = e.target.value; find(); };
$('search-in').onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); search(false); } };
$('ruler').onclick = e => { const b = e.target.closest('button'); if (b) Gallery.go([...$('ruler').children].indexOf(b)); };
addEventListener('resize', () => { Gallery.measure(); if (mode === 'grid') { Gallery.set('grid'); cells(); } if (mode === 'regs') { Gallery.set('side'); exitSpot(); marks('sift'); Boxes.at(regCells().find(b => b.dataset.r === regAt().live.reg)); } frameTour(); });

/* ---------- what will happen, in one line and one button ---------- */
const max8 = () => data?.items.find(i => i.kind === 'max8'), has = i => !!i && i.state !== 'absent';
const selection = () => data.items.filter(i => room === '8' ? i.kind === 'max8' || has(i) : i.kind === 'max8' ? has(i) : i.kind === 'aircraft' || chosen.has(i.id)).map(i => i.id);
const starts = () => data.startup.plugin && data.startup.tablet && data.startup.helper;
let misnamed = [], sumRun = 0, newer = 0, simOpen = false, waiting = false;
async function summary() {
  if (!data || working) return;
  const run = ++sumRun, sel = new Set(selection());
  const add = data.items.filter(i => sel.has(i.id) && i.state !== 'current'), gone = data.items.filter(i => !sel.has(i.id) && i.state !== 'absent'), turned = data.items.filter(i => sel.has(i.id) && i.state === 'current' && engines[i.reg] && engines[i.reg] !== i.engine), idle = !add.length && !gone.length && !turned.length;
  const size = add.length && !blocked ? await api.measure(add.map(i => i.id)) : { download: 0, disk: 0 };
  if (run !== sumRun || working) return;
  simOpen = data.checks.some(c => c.id === 'closed' && !c.ok); if (!simOpen) waiting = false;
  $('names').hidden = room !== '8' || simOpen || blocked || !misnamed.length;
  $('repair').hidden = simOpen || blocked || !data.items.some(i => i.state === 'current'); $('cancel').hidden = !waiting;
  const go = $('go'), need = size.disk + size.download + 1e9;
  const here = room === '8' ? has(max8()) : data.installed; if (room === '8' && !blocked && !told) eightFacts();
  $('remove').hidden = !here || data.checks.some(c => c.id !== 'max8' && c.blocking && !c.ok);
  go.dataset.act = 'apply'; go.disabled = false;
  let label, text = '';
  if (blocked) { label = 'Check again'; go.dataset.act = 'scan'; }
  else if (room === '8' && !max8()) { label = 'Not ready'; go.disabled = true; text = 'This release has no MAX 8 Renewed'; }
  else if (add.length && need > data.free) { label = 'Not enough space'; go.disabled = true; text = `<b>${gb(need)} needed</b>\n${gb(data.free)} free`; }
  else if (idle && !starts()) {
    label = 'Fix startup'; go.dataset.act = 'startup'; go.disabled = simOpen; const s = data.startup, one = !s.plugin ? 'iFly’s plugin' : !s.tablet ? 'The tablet' : 'The MAX 9 helper';
    text = `<b>${!s.plugin && !s.tablet ? 'iFly’s plugin and the tablet don’t' : one + ' doesn’t'} start by ${!s.plugin && !s.tablet ? 'themselves' : 'itself'}</b>\n${simOpen ? 'Close the simulator to fix it' : (!s.plugin && !s.tablet ? 'They' : 'It') + ' should open with the simulator'}`;
  }
  else if (idle) { label = simOpen ? 'Up to date' : 'Start simulator'; go.dataset.act = 'fly'; go.disabled = simOpen; text = `<b>Version ${esc(data.version)}</b>\nPlugin and tablet start with the simulator`; }
  else {
    label = !here ? 'Install' : add.some(i => i.state === 'outdated') ? 'Update' : 'Apply changes';
    const n = add.filter(i => i.kind === 'livery').length, p = [], bits = [];
    if (add.some(i => i.kind === 'aircraft')) p.push('aircraft'); if (add.some(i => i.kind === 'max8')) p.push('MAX 8 Renewed'); if (add.some(i => i.kind === 'lights')) p.push('lighting'); if (n) p.push(n === 1 ? '1 livery' : n + ' liveries');
    const t = p.length > 1 ? p.slice(0, -1).join(', ') + ' and ' + p.at(-1) : p[0] || (gone.length ? `Removes ${gone.length === 1 ? gone[0].title : gone.length + ' items'}` : `New engine for ${turned.length === 1 ? turned[0].reg : turned.length + ' jets'}`);
    if (size.download) bits.push(gb(size.download) + ' download'); if (size.disk) bits.push(gb(size.disk) + ' on disk'); if (p.length && gone.length) bits.push(`removes ${gone.length}`);
    text = `<b>${t[0].toUpperCase() + t.slice(1)}</b>\n${waiting ? 'Starts when the simulator closes' : simOpen ? 'Waits until the simulator is closed' : bits.join(', ')}`;
    if (waiting) { label = 'Waiting'; go.disabled = true; }
  }
  $('sum').innerHTML = text; retext($('go-label'), label); offer();
}

/* ---------- the update notice: a black slab drops into the bar; pressed, it grows until it is the room the progress runs in ---------- */
let ready4note = false, noteRun = 0;
const stale = () => blocked || !data ? [] : data.items.filter(i => i.state === 'outdated').map(i => i.id);
const owned = () => data.items.filter(has).map(i => i.id);
async function offer() {
  const n = $('note'), run = ++noteRun, old = stale(), want = ready4note && !working && $('tour').hidden && (newer || old.length);
  if (!want) { n.hidden = true; return body.remove('noted'); }
  const size = newer + (old.length ? (await api.measure(old))?.download || 0 : 0); if (run !== noteRun || working) return;
  const a = waiting ? 'Update waiting' : 'Update available', b = waiting ? 'Starts when the simulator closes' : size ? `Click to update, ${gb(size)}` : 'Click to update';
  n.disabled = waiting;
  if (!n.hidden) { retext($('note-a'), a); return retext($('note-b'), b); }
  $('note-a').textContent = a; $('note-b').textContent = b; n.hidden = false; body.add('noted'); $('live').textContent = a;
  if (calm.matches) return;
  carry(n, { y: -150 }, {}, 560, EASE.out, 60);
  move($('note-text'), [{ transform: 'translateY(-34px)', filter: 'blur(14px)', opacity: 0 }, { transform: 'none', filter: 'blur(0px)', opacity: 1 }], S.soft, { delay: 260 });
  if (mode === 'row') $('gl').animate([{ filter: 'blur(0px)', transform: 'none' }, { filter: 'blur(13px)', transform: 'translateY(14px)', offset: .28, easing: 'cubic-bezier(.2,.7,.1,1)' }, { filter: 'blur(0px)', transform: 'none' }], { duration: 900, delay: 130, easing: 'cubic-bezier(.5,0,.8,.5)' });
}
$('note').onclick = () => {
  if (working || waiting || $('ask').open) return;
  const go = () => install(stale().length ? owned() : [], true);
  simOpen && stale().length ? waitForSim(go) : go();
};

/* ---------- button to progress: the button floods the room with black, and drains back into itself ---------- */
let span = [0, 1], target = 0, drawn = 0, raf = 0, part = '', phase = '';
const PHASE = { download: 'Downloading', check: 'Checking files for', build: 'Building', remove: 'Removing', verify: 'Checking' };
const say = t => { retext($('sub'), t); $('live').textContent = t; };
function tick() {
  drawn = calm.matches ? target : drawn + (target - drawn) * .08;
  pctOdo.to(Math.floor(drawn * 100 + .2)); $('track').firstElementChild.style.transform = `scaleX(${drawn})`; $('pct').textContent = Math.floor(drawn * 100 + .2) + '%';
  Painter.to(drawn); raf = requestAnimationFrame(tick);
}
function onProgress(p) {
  if (!working) return;
  target = span[0] + (span[1] - span[0]) * p.fraction; Flow.feed(p);
  if (p.phase === 'place' || p.phase === 'done') { $('cancel').hidden = true; if ($('ask').open) $('ask-no').click(); }
  if ((p.component === part && p.phase === phase) || Bulb.busy) return;                     // the bulb has the room to itself
  part = p.component; phase = p.phase;
  if (lampDue && (p.phase === 'build' || p.phase === 'verify') && p.component && p.component !== 'aircraft' && p.component !== 'max8') { lampDue = false; cutAt = 0; cut('Lighting'); say('Building MAX 9 lighting'); part = ''; Painter.leave(); if (Bulb.show()) return; }
  const i = data.items.find(x => x.id === p.component), set = Gallery.items.find(x => 'set-' + x.code === p.component), k = Gallery.items.findIndex(x => x === set || partsOf(x).includes(p.component)); if (k >= 0 && !set && Gallery.items[k].ids) Gallery.items[k].live.show(regOf(p.component));
  if (k >= 0) Gallery.go(k, true);
  if (p.component === 'installer') { cut('Installer'); return say('Downloading the new installer'); }
  if (set || i?.kind === 'livery') {                       // the liveries go by without a name of their own: the brush paints where the name would be
    if (p.phase !== 'verify') Painter.start(drawn);           // a check goes through all files at once, it paints nothing
    clearTimeout(cutNext); cutName = ''; for (const o of $('now').children) carry(o, {}, { x: -innerWidth * 1.1 }, 260, EASE.in).then(() => o.remove());
    return say(`${PHASE[p.phase] || 'Working on'} ${set ? set.title : i.title}`);
  }
  if (p.phase !== 'place' && p.phase !== 'done') Painter.leave(); else if (Painter.on) return say(p.phase === 'place' ? 'Moving into place' : 'Finishing');   // the last stroke goes on to the end
  cut(p.phase === 'place' || p.phase === 'done' ? 'Finishing' : i && i.kind === 'lights' ? shortName(i) : i?.kind === 'max8' ? 'MAX 8' : 'MAX 9');
  say(p.phase === 'place' ? 'Moving into place' : p.phase === 'done' ? 'Finishing' : `${PHASE[p.phase] || 'Working on'} ${i ? i.title : 'the MAX 9'}`);
}
/* every new part is a cut: its name whips in, a slanted slab crosses the room, and whatever it crosses flips colour */
let lampDue = false, cutAt = 0, cutNext = 0, cutName = '';
function cut(name, quiet) {
  if (name === cutName) return; clearTimeout(cutNext); const box = $('now'), rest = 950 - (performance.now() - cutAt);
  if (rest > 0 && !quiet) { cutNext = setTimeout(() => working && cut(name), rest); return; }
  cutAt = performance.now(); cutName = name; const old = [...box.children], el = document.createElement('span'); el.textContent = name; box.append(el);
  if (calm.matches) { old.forEach(o => o.remove()); el.style.transform = 'none'; return; }
  old.forEach(o => carry(o, {}, { x: -innerWidth * 1.1 }, 260, EASE.in).then(() => o.remove())); carry(el, { x: innerWidth * 1.05 }, {}, 620, EASE.out, quiet ? 420 : 170);
  if (!quiet) { $('band').animate([{ transform: 'translateX(135%) skewX(-16deg)' }, { transform: 'translateX(-135%) skewX(-16deg)' }], { duration: 680, easing: 'cubic-bezier(.6,0,.3,1)' }); setTimeout(() => punch($('pct-odo'), 1.045), 260); }
}
function echo(el, n = 4) {
  if (calm.matches) return;
  for (let i = 0; i < n; i++) { const c = el.cloneNode(true); c.removeAttribute('id'); c.classList.add('echo'); c.querySelectorAll('.col').forEach(x => { x.style.filter = ''; x.style.maskImage = 'none'; }); c.style.transformOrigin = '42% 60%'; el.before(c); c.animate([{ scale: 1, opacity: .9 }, { scale: 1.22 + i * .2, opacity: 0 }], { duration: 620, delay: i * 70, easing: 'cubic-bezier(.1,.7,.2,1)', fill: 'both' }).finished.then(() => c.remove()); }
}
function flood(on, from) {
  const f = $('flood'); f.getAnimations().forEach(a => a.cancel());
  if (from) {
    f.style.clipPath = 'inset(0)'; if (calm.matches || from === true) return Promise.resolve();
    const n = from.getBoundingClientRect(), box = (x, y) => `inset(${Math.max(0, n.top - y)}px ${Math.max(0, innerWidth - n.right - x)}px ${Math.max(0, innerHeight - n.bottom - y)}px ${Math.max(0, n.left - x)}px)`;
    return f.animate([{ clipPath: box(0, 0), easing: 'cubic-bezier(.5,0,.2,1)' }, { clipPath: box(46, 26), offset: .2, easing: 'cubic-bezier(.7,0,.12,1)' }, { clipPath: 'inset(0px 0px 0px 0px)' }], { duration: 900 }).finished;
  }
  const r = $('go').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, small = `circle(${r.width / 2}px at ${x}px ${y}px)`, big = `circle(${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 20}px at ${x}px ${y}px)`;
  f.style.clipPath = on ? big : 'circle(0 at 50% 50%)';
  return calm.matches ? Promise.resolve() : f.animate([{ clipPath: on ? small : big }, { clipPath: on ? big : small }], { duration: on ? 950 : 850, easing: on ? 'cubic-bezier(.6,0,.15,1)' : OUT }).finished;
}
/* the finish: the white has filled the room, the number flies out of focus, and the pictures come into it */
async function rise() {
  const f = $('flood'), n = $('pct-odo'); $('go-label').textContent = ''; retext($('sub'), ''); f.getAnimations().forEach(a => a.cancel()); f.style.clipPath = 'inset(0 0 100% 0)';
  if (!calm.matches) {
    const parts = [...n.children].filter(c => c.offsetWidth > 4); parts.forEach((c, i) => c.animate([{ filter: 'blur(0px)', opacity: 1 }, { transform: 'translateY(-26%)', filter: 'blur(28px)', opacity: 0 }], { duration: 300, delay: i * 45, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }));
    await wait(200 + parts.length * 45);
  }
  Painter.stop();
  body.remove('dark'); n.hidden = $('now').hidden = true; n.getAnimations({ subtree: true }).forEach(a => a.cancel()); f.style.clipPath = ''; Gallery.set('row'); if (room === '8') { eightRoom(true); Home.eightIn(); }
  if (!calm.matches && room !== '8') {                                     // a whip-pan through all of them, landing on one
    const end = Gallery.goal, last = Gallery.items.length - 1; panning = true; setTimeout(() => { panning = false; }, 1500);
    Gallery.pos = end > last / 2 ? Math.max(0, end - 8) : Math.min(last, end + 8); Gallery.go(end); $('gl').animate([{ scale: 1.16 }, { scale: 1 }], { duration: 1000, easing: 'cubic-bezier(.2,.8,.1,1)' });
  }
  const g = $('go'); if (!calm.matches) g.animate([{ scale: 0 }, { scale: 1 }], { duration: S.bouncy.duration, easing: S.bouncy.easing, delay: 160, fill: 'backwards' }); await wait(160);
}
/* the notice's words rush past while the slab behind them grows */
function leave(from) {
  noteRun++; const n = $('note'), gone = () => { n.hidden = true; n.classList.remove('off'); body.remove('noted'); };
  if (n.hidden || from !== n || calm.matches) return gone();
  n.classList.add('off'); $('note-text').animate([{ transform: 'none', filter: 'blur(0px)', opacity: 1 }, { transform: 'translateY(30vh) scale(5)', filter: 'blur(9px)', opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.6,0,.6,1)', fill: 'forwards' }).finished.then(a => { gone(); a.cancel(); });
}
async function work(job, done, stoppable, from, start = 0) {
  working = true; const began = performance.now(); span = [start, 1]; target = drawn = start; part = phase = ''; const go = $('go');
  $('remove').hidden = $('repair').hidden = $('names').hidden = true; $('sum').innerHTML = ''; go.disabled = true; leave(from);
  if (room === 'home') toRoom('9'); if (mode !== 'row') enter('row'); eightRoom(false);
  parts('run'); Gallery.set('core'); body.add('dark'); go.classList.add('busy'); $('cancel').hidden = !stoppable; cursorTo(cx, cy, 0); stage.style.cursor = 'default'; say('Getting ready'); $('now').replaceChildren(); cutName = ''; cut('Starting', true);
  pctOdo.put(Math.floor(start * 100 + .2)); flood(true, from); focus($('gl'), [0, 1], [34, 1.08], 420, 'cubic-bezier(.4,0,.8,.6)');
  move($('pct-odo'), [{ transform: 'scale(2.1)', filter: 'blur(40px)', opacity: 0 }, { filter: 'blur(0px)', opacity: 1, offset: .45 }, { transform: 'none', filter: 'blur(0px)', opacity: 1 }], S.soft, { delay: 170 });
  raf = requestAnimationFrame(tick); if (stoppable) { Flow.start(); move($('flow'), [{ opacity: 0, transform: 'translateY(60px)' }, { opacity: 1, transform: 'none' }], S.soft, { delay: 420 }); }
  let error = null, result;
  try { result = await job(); } catch (e) { error = String(e?.message || e); }
  lampDue = false; if (error) { Bulb.stop(); Painter.leave(); } else await Bulb.busy;
  if (!error) { target = 1; await Promise.all([wait(720), Painter.finish()]); punch($('pct-odo'), 1.12, 520); echo($('pct-odo')); await wait(430); }
  if (!error && typeof done === 'function') done = done(result);
  const took = Math.round((performance.now() - began) / 1000);
  cancelAnimationFrame(raf); $('cancel').hidden = true; Flow.stop();
  clearTimeout(cutNext); for (const o of $('now').children) carry(o, {}, { x: -innerWidth * 1.1 }, 300, EASE.in);
  if (!error) await rise(); else {
    if (!calm.matches) await $('pct-odo').animate([{ filter: 'blur(0px)', opacity: 1 }, { filter: 'blur(30px)', opacity: 0 }], { duration: 240, easing: 'ease-in' }).finished;
    $('pct-odo').hidden = $('now').hidden = true; $('sub').textContent = ''; Gallery.set('row'); focus($('gl'), [30, 1.06, 0], [0, 1], 800); $('go-label').textContent = ''; body.remove('dark'); if (room === '8') eightRoom(true); await flood(false); Painter.stop();
  }
  go.classList.remove('busy'); if (!error) go.classList.add('done'); stage.style.cursor = ''; working = false;
  if (!error) {
    if (room !== '8') parts('ring'); else told = true; const big = room === '8' ? $('eight-title') : $('title'), under = room === '8' ? $('eight-sub') : $('sub'); big.replaceChildren(); big.dataset.text = ''; roll(big, done.title); under.textContent = ''; retext(under, done.text + (done.ring ? ` Done in ${took < 60 ? took + ' seconds' : Math.floor(took / 60) + ' min ' + took % 60 + ' s'}.` : '')); $('live').textContent = done.title;
    go.querySelector('.tick').animate([{ opacity: 1, strokeDashoffset: 22 }, { opacity: 1, strokeDashoffset: 0, offset: .3 }, { opacity: 1, strokeDashoffset: 0, offset: .88 }, { opacity: 0, strokeDashoffset: 0 }], { duration: calm.matches ? 500 : 1500, easing: 'ease-out' });
    await wait(1450);
  }
  go.classList.remove('done');
  await scan(false, !error);
  if (error && error !== 'Cancelled') { const [a, ...b] = error.split('\n'); await ask({ title: 'That didn’t work', body: a + (b.length ? `\n\n${b.join('\n')}` : ''), yes: 'Close' }); }
}
$('go').onclick = () => {
  if ($('go').dataset.act === 'scan') return scan(true);
  if ($('go').dataset.act === 'fly') return fly();
  if ($('go').dataset.act === 'startup') return fixStartup();
  const ids = selection(), go = () => install(ids); simOpen ? waitForSim(go) : go();
};
/* a newer installer goes first: it takes this one's place, reopens into the same black room and carries on at the same percentage */
const HALF = .1;
async function install(ids = selection(), note = false, resumed = false, from = resumed ? HALF : 0) {
  let fine = false, odd = false, plane = false; const was = note || resumed || data.items.some(i => i.state === 'outdated');
  await work(async () => {
    if (resumed) {
      await resumed; if (blocked) throw 'Cancelled';
      const mv = data.moved || []; if (ids.length) ids = [...new Set([...ids.filter(i => !mv.some(m => m.from === i)), ...mv.map(m => m.to)])];   // the installer before this one knew them by their old names
    }
    const saved = resumed && keep.get('engines'); if (saved) { engines = JSON.parse(saved); keep.set('engines', ''); }
    if (newer) {
      keep.set('engines', JSON.stringify(engines)); span = [0, ids.length ? HALF : 1];
      try { await api.renew(ids); await new Promise(() => {}); }
      catch (e) { if (!ids.length || String(e) === 'Cancelled') throw e; newer = 0; keep.set('engines', ''); span = [HALF, 1]; $('cancel').hidden = false; }
    }
    lampDue = ids.includes('lights') && data.items.some(i => i.id === 'lights' && i.state !== 'current');
    if (!ids.length) throw 'Cancelled';                      // an empty list would mean: remove everything
    plane = ids.includes('aircraft'); odd = await api.apply(ids, Object.fromEntries(Object.entries(engines).map(([r, g]) => ['livery-' + r, g]).filter(([i]) => ids.includes(i)))); engines = {}; fine = true;
  }, { title: was ? 'Updated' : 'Installed', text: room === '8' ? 'Fly your iFly MAX 8 as always.' : 'In the simulator, pick iFly 737-MAX9.', ring: true }, true, resumed ? true : note ? $('note') : undefined, from);
  if (odd) await ask({ title: 'iFly Default switches', body: 'Another add-on changed the cockpit file of your MAX 8, so its switch style couldn’t be read. The MAX 9 uses iFly Default.', yes: 'OK' });
  if (fine && plane && room === '9') await profile();
  if (!fine || !news().length) return;
  await wait(1600); showNews();
}
/* asked once, after the aircraft goes in; closing the question without an answer leaves it for the next time */
async function profile() {
  if (keep.get('simbrief')) return;
  const a = await ask({ title: 'Got the SimBrief profile?', body: 'It gives your flight plans the MAX 9’s weights. No opens it in your browser, where you can add it to your SimBrief account.', yes: 'Yes, I have it', no: 'No, get it', esc: null });
  if (a === null) return; keep.set('simbrief', '1'); if (!a) api.openSimbrief();
}
function showNews() { const n = news(); if (n.length && !working && !waiting && $('tour').hidden && !$('ask').open) { keep.set('seen-launch', data.version); present(n); } }
/* the simulator is open: be quiet, and begin when it has really gone */
async function waitForSim(then = install) {
  waiting = true; summary();
  for (let clear = 0; waiting && clear < 2;) { await new Promise(r => setTimeout(r, 2000)); clear = await api.simRunning().catch(() => true) ? 0 : clear + 1; }
  if (!waiting) return;
  waiting = false; await scan(false); if (!blocked && !simOpen) then();
}
async function fixStartup() {
  const go = $('go'); go.disabled = true; retext($('go-label'), 'Fixing');
  try { await api.fixStartup(); await wait(500); await scan(false, true); } catch (e) { await ask({ title: 'That didn’t work', body: String(e), yes: 'Close' }); summary(); }
}
async function fly() {
  const go = $('go'); go.disabled = true; retext($('go-label'), 'Starting');
  try { await api.startSim(); await wait(1500); api.minimise(); } catch (e) { await ask({ title: 'That didn’t work', body: String(e), yes: 'Close' }); summary(); }
}
$('repair').onclick = () => work(() => { lampDue = data.items.some(i => i.id === 'lights' && i.state !== 'absent'); return api.repair(); }, r => r.fixed.length
  ? { title: 'Repaired', text: `${r.fixed.length} of ${r.checked.toLocaleString('en')} files ${r.fixed.length === 1 ? 'was' : 'were'} broken and ${r.fixed.length === 1 ? 'has' : 'have'} been made again.`, ring: true }
  : { title: 'All good', text: `Checked ${r.checked.toLocaleString('en')} files and nothing was wrong.`, ring: true }, true);
// back from the simulator: see whether it is still open
addEventListener('focus', async () => { if (data && !working && !waiting && !blocked && (simOpen || $('go-label').textContent === 'Starting')) scan(false, true); });
$('cancel').onclick = () => {
  if (waiting) { waiting = false; return summary(); }
  $('cancel').hidden = true; say('Stopping'); api.cancel(); };
/* other people's MAX 8 liveries the simulator lists as a plane of their own */
$('names').onclick = async () => {
  const packs = [...new Set(misnamed.map(w => w.package))], n = misnamed.length, more = packs.length - 4, jets = n === 1 ? '1 livery' : n + ' liveries', it = n === 1 ? 'It' : 'They';
  const list = packs.slice(0, 4).map(p => { const k = misnamed.filter(w => w.package === p).length; return `${p}${k > 1 ? ` (${k})` : ''}`; }).join('\n') + (more > 0 ? `\nand ${more} more` : '');
  if (!await ask({ title: `Fix ${jets}?`, body: `${list}\n\n${it} will move from a separate plane to your iFly MAX 8 in the simulator’s menu. The menu will show iFly as the maker instead of the painter. The original files are kept.`, yes: n === 1 ? 'Fix it' : 'Fix them', no: 'Leave them' })) return;
  let r; try { r = await api.fixLiveryNames(); } catch (e) { r = { fixed: 0, failed: [String(e)] }; }
  await ask(r.failed.length ? { title: r.fixed ? `Fixed ${r.fixed} of ${n}` : 'That didn’t work', body: r.failed.slice(0, 4).join('\n'), yes: 'Close' } : { title: 'Fixed', body: `${it === 'It' ? 'The livery is' : 'The liveries are'} listed under your iFly MAX 8 the next time the simulator starts.`, yes: 'OK' });
  scan(false, true);
};
$('remove').onclick = async () => {
  if (room === '8') {
    const rest = owned().filter(i => i !== max8().id);
    if (await ask({ title: 'Remove MAX 8 Renewed?', body: 'Your iFly MAX 8 goes back to how iFly made it. The MAX 9 stays as it is.', yes: 'Remove', no: 'Keep it' })) work(() => rest.length ? api.apply(rest, {}) : api.remove(), { title: 'Removed', text: 'Your iFly MAX 8 is as iFly made it.' });
    return;
  }
  if (has(max8())) {
    if (await ask({ title: 'Remove the MAX 9?', body: 'This takes out the aircraft, its lighting and all its liveries. MAX 8 Renewed and your other add-ons stay as they are.', yes: 'Remove', no: 'Keep it' })) work(() => api.apply([max8().id], {}), { title: 'Removed', text: 'MAX 8 Renewed is still installed.' });
    return;
  }
  if (await ask({ title: 'Remove the MAX 9?', body: 'This takes out the aircraft, its lighting and all its liveries. Your iFly MAX 8 and other add-ons stay as they are.', yes: 'Remove', no: 'Keep it' }))
    work(() => api.remove(), { title: 'Removed', text: 'Your iFly MAX 8 is unchanged.' });
};

/* ---------- the family, and the way in and out of a room ---------- */
let told = false;                                            // the MAX 8's page shows how the work ended
const brand = () => room === '8' ? '737 MAX 8' : room === '9' ? '737 MAX 9' : '737 MAX';
function eightRoom(on) { body.toggle('eight', on); $('eight').hidden = !on; if (on) { $('sum').style.visibility = ''; } }
function eightFacts() {
  const m = max8(), t = $('eight-title'); if (t.dataset.text !== 'MAX 8 Renewed') { t.replaceChildren(); t.dataset.text = ''; roll(t, 'MAX 8 Renewed'); }
  retext($('eight-sub'), !m ? 'Works with every version of the iFly MAX 8' : m.state === 'current' ? 'Installed, on every version of your iFly MAX 8' : m.state === 'outdated' ? 'Installed, update ready' : 'Works with every version of the iFly MAX 8');
}
function homeFacts() {
  const l = data?.items.filter(i => i.kind === 'livery') || [], n = l.filter(has).length, m = max8(), up = i => i?.state === 'outdated' ? ', update ready' : '';
  Home.say(9, data?.installed ? `Installed with ${n === 1 ? '1 livery' : n + ' liveries'}${up(data.items.find(i => i.kind === 'aircraft'))}` : `${FLEETS.reduce((a, f) => a + f.regs.length, 0)} liveries from ${FLEETS.length} airlines`);
  Home.say(8, has(m) ? 'Installed' + up(m) : 'Everything the MAX 9 got, for your iFly MAX 8');
}
function toRoom(r) {
  room = r; told = false; body.remove('family'); $('home').hidden = true; $('main').inert = false; $('brand').textContent = brand(); eightRoom(r === '8'); if (r !== '8') return;
  $('eight-title').replaceChildren(); $('eight-title').dataset.text = ''; if (blocked) { const b = data.checks.find(c => c.blocking && !c.ok && c.id !== 'closed'); roll($('eight-title'), 'No MAX 8'); retext($('eight-sub'), b?.detail || data.release_error || ''); } else eightFacts();
}
Home.onOpen = n => Home.open(n, () => {
  toRoom(String(n)); if (n === 8) { Home.eightIn(); $('go').focus({ preventScroll: true }); return summary(); }
  if (!keep.get('toured')) { openTour(); if (data?.version) keep.set('seen-launch', data.version); return summary(); }
  data && blocked ? problem() : enter('row'); focus($('gl'), [40, 1.14], [0, 1], 1000); summary();
});
function family() {
  if (mode !== 'row') enter('row'); if (waiting) { waiting = false; } const from = room; room = 'home'; body.add('family'); eightRoom(false); $('main').inert = true; $('brand').textContent = brand(); homeFacts(); cursorTo(cx, cy, 0); return from;
}
async function goHome() { if (working || Home.busy || $('ask').open) return; let from = room; await Home.back(() => { from = family(); }); if (keys) Home.row(+from || 9).focus(); }
$('home-open').onclick = goHome;

/* ---------- questions ---------- */
function ask({ title, body: text, yes, no, esc = !no }) {
  const d = $('ask'); $('ask-title').textContent = title; $('ask-body').textContent = text; $('ask-yes').firstElementChild.textContent = yes; $('ask-no').textContent = no || ''; $('ask-no').hidden = !no;
  cursorTo(cx, cy, 0); d.showModal(); (no ? $('ask-no') : $('ask-yes')).focus();
  move(d, [{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.2,.9,.1,1)' });
  [...d.children].forEach((c, i) => move(c, [{ transform: 'translateY(60px)', opacity: 0 }, { transform: 'none', opacity: 1 }], S.soft, { delay: 110 + i * 60 }));
  return new Promise(done => {
    let over = false;
    const end = async v => { if (over) return; over = true; d.classList.add('out'); if (!calm.matches) await d.animate([{}, { transform: 'translateY(100%)' }], { duration: 300, easing: 'cubic-bezier(.6,0,.9,.4)' }).finished; d.close(); d.classList.remove('out'); done(v); };
    $('ask-yes').onclick = () => end(true); $('ask-no').onclick = () => end(false); d.oncancel = e => { e.preventDefault(); end(esc); };
  });
}

/* ---------- tour ---------- */
const photo = src => () => { const i = new Image(); i.src = `img/${src}.webp`; i.alt = ''; return i; };
const pair = (a, b) => () => {
  const d = document.createElement('div'), x = photo(a)(), y = photo(b)(); for (const i of [x, y]) i.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; d.append(x, y);
  y.animate([{ clipPath: 'circle(0 at 50% 60%)' }, { clipPath: 'circle(120% at 50% 60%)' }], { duration: calm.matches ? 1 : 1100, delay: 3200, fill: 'both', easing: 'cubic-bezier(.6,0,.1,1)' }); return d;
};
// The real aircraft, cut at the two joints: it comes apart, the new sections drop in, and it closes up.
// Places are in pixels of the original 1919 x 1079 picture.
const CUT = { nose: [192, 368, 274, 163], plug1: [415, 378, 101, 163], mid: [454, 290, 940, 445], plug2: [992, 476, 90, 172], tail: [1029, 236, 698, 425] };
function pieces() {
  const d = document.createElement('div'), pc = (v, t) => (v / t * 100).toFixed(3) + '%', el = {}; d.className = 'cut';
  d.innerHTML = '<img src="img/s-sky.webp" alt="">' + Object.entries(CUT).map(([n, [x, y, w, h]]) => `<div class="piece" data-n="${n}" style="left:${pc(x, 1919)};top:${pc(y, 1079)};width:${pc(w, 1919)};height:${pc(h, 1079)}"><img src="img/s-${n}.webp" alt=""></div>`).join('') + `<b style="left:${pc(455, 1919)};top:${pc(268, 1079)}">+1.68 m</b><b style="left:${pc(1030, 1919)};top:${pc(690, 1079)}">+1.02 m</b>`;
  d.querySelectorAll('.piece').forEach(p => { el[p.dataset.n] = p; });
  if (calm.matches) return d;
  const to = (x, y) => `translate(${(x / 19.19).toFixed(3)}cqw,${(y / 19.19).toFixed(3)}cqw)`, away = { nose: [-60, -7], plug1: [-24, -150], plug2: [36, -150], tail: [78, 9] }, OPEN = 800, SHUT = 2600, END = 5200;
  for (const [n, [x, y]] of Object.entries(away)) {
    const plug = n.startsWith('plug'), sp = plug ? S.soft : S.snappy, shut = SHUT + (n === 'plug2' ? 130 : plug ? 0 : 420), out = to(x, y);
    el[n].animate([{ transform: 'none', offset: 0, easing: 'linear' }, { transform: 'none', offset: OPEN / END, easing: 'cubic-bezier(.6,0,.15,1)' }, { transform: out, offset: (OPEN + 900) / END, easing: 'linear' }, { transform: out, offset: shut / END, easing: sp.easing }, { transform: 'none', offset: (shut + sp.duration) / END }, { transform: 'none', offset: 1 }], { duration: END });
  }
  d.querySelectorAll('b').forEach((b, i) => b.animate([{ opacity: 0, transform: 'translate(-50%,16px) scale(.8)' }, { opacity: 1, transform: 'translate(-50%,0)' }], { duration: S.bouncy.duration, easing: S.bouncy.easing, delay: SHUT + 620 + i * 110, fill: 'backwards' }));
  return d;
}
// One photo, two aircraft: the line turns the MAX 8 into the MAX 9. Holding it opens the picture to the whole window.
const compare = () => {
  const d = document.createElement('div'); let x = 1, goal = 1, v = 0, raf = 0, held = false, back = 0; d.className = 'cmp'; d.tabIndex = 0;
  for (const [k, n] of Object.entries({ role: 'slider', 'aria-label': 'From MAX 8 to MAX 9', 'aria-valuemin': 0, 'aria-valuemax': 100 })) d.setAttribute(k, n);
  d.innerHTML = '<img src="img/b-8.webp" alt=""><img class="nine" src="img/b-9.webp" alt=""><i></i><svg viewBox="0 0 24 24"><path d="m8 7-5 5 5 5M16 7l5 5-5 5"/></svg><b class="l">MAX 8</b><b class="r">MAX 9</b>';
  const paint = () => { d.style.setProperty('--x', (x * 100).toFixed(3) + '%'); d.setAttribute('aria-valuenow', Math.round((1 - x) * 100)); };
  const step = () => { if (held) { x += (goal - x) * .38; v = 0; } else { v += (goal - x) * .018; v *= .86; x += v; } paint(); raf = d.isConnected && (held || Math.abs(goal - x) + Math.abs(v) > .0004) ? requestAnimationFrame(step) : 0; };
  const to = g => { goal = clamp(g, .02, .98); if (calm.matches) { x = goal; paint(); } else raf ||= requestAnimationFrame(step); };
  const at = e => { const r = d.getBoundingClientRect(); to((e.clientX - r.left) / r.width); };
  d.onpointerdown = e => { d.setPointerCapture(e.pointerId); held = true; d.classList.add('held'); touched = true; timer?.pause(); clearTimeout(back); wide(true); at(e); };
  d.onpointermove = e => { if (held) at(e); };
  d.onpointerup = d.onpointercancel = () => { if (!held) return; held = false; d.classList.remove('held'); back = setTimeout(() => wide(false), 900); };
  d.onkeydown = e => { const s = { ArrowLeft: -.06, ArrowRight: .06 }[e.key]; if (s) { e.stopPropagation(); timer?.pause(); to(goal + s); } };
  let touched = false; paint();
  (async () => { if (calm.matches) return to(.5); for (const [ms, g] of [[700, .06], [1500, .9], [1300, .5]]) { await new Promise(r => setTimeout(r, ms)); if (touched || !d.isConnected) return; to(g); } })();
  return d;
};
function wide(on) { const a = $('tour-art'); a.classList.add('move'); a.classList.toggle('wide', on); frameTour(); }
const wallOf = (pics, cols) => () => wall(pics, cols);
const ALL = ['N17401', 'PH-CDP', 'TF-ICD', 'A6-FNA', 'N918AK', 'TC-LYA', 'HP-9901CMP', 'N115AM', 'TF-ICB'];
const wall = (pics = ALL, cols = 3) => { const d = document.createElement('div'); d.className = 'wall'; d.style.setProperty('--cols', cols); pics.forEach((r, i) => { const m = photo(r)(); d.append(m); move(m, [{ transform: 'translateY(120px) rotate(6deg) scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], S.soft, { delay: 260 + i * 45 }); }); return d; };
// MAX 8 against MAX 9, from the two flight models and the two bodies. One slab at a time, drawn from zero to true scale.
const VERSUS = [['Length', 39.5, 42.2, 'm'], ['Maximum takeoff weight', 82.2, 88.3, 't'], ['Empty weight, estimated', 45.1, 49.3, 't']];
const versus = () => {
  const d = document.createElement('div'); d.className = 'versus';
  if (calm.matches) { d.classList.add('still'); d.innerHTML = VERSUS.map(([n, a, b, u]) => `<p><b>${n}</b>MAX 8 ${a.toFixed(1)} ${u}, MAX 9 ${b.toFixed(1)} ${u}</p>`).join(''); return d; }
  d.innerHTML = '<div class="v-head"><b class="v-what"></b><b class="v-more"></b></div><div class="v-slab"><i class="v-a"></i><i class="v-b"></i><div class="v-text"><b></b><span></span></div></div>';
  const [what, more, slab, A, B, num, who] = ['.v-what', '.v-more', '.v-slab', '.v-a', '.v-b', '.v-text b', '.v-text span'].map(s => d.querySelector(s));
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const countTo = (a, b, u, ms) => { const t0 = performance.now(), f = now => { const t = clamp((now - t0) / ms, 0, 1); num.textContent = (a + (b - a) * (1 - (1 - t) ** 4)).toFixed(1) + ' ' + u; if (t < 1 && d.isConnected) requestAnimationFrame(f); }; requestAnimationFrame(f); };
  (async () => {
    await pause(560);
    for (let k = 0; d.isConnected; k = (k + 1) % VERSUS.length) {
      const [n, a, b, u] = VERSUS[k], cutAt = a / b * 100;
      slab.getAnimations().forEach(x => x.cancel()); B.getAnimations().forEach(x => x.cancel()); B.style.opacity = 0; more.textContent = ''; who.textContent = 'MAX 8'; what.textContent = n; num.textContent = '0.0 ' + u;
      A.style.width = cutAt + '%'; B.style.left = `calc(${cutAt}% + 5px)`;
      move(what, [{ transform: 'translateY(115%)' }, { transform: 'none' }], S.soft);
      A.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 950, easing: 'cubic-bezier(.7,0,.08,1)', fill: 'backwards' }); move(num.parentElement, [{ transform: 'translateY(60%)', opacity: 0 }, { transform: 'none', opacity: 1 }], S.soft, { delay: 180 });
      countTo(0, a, u, 1150); await pause(1500);
      // the difference comes in hard from the right, and the whole slab takes the hit
      B.style.opacity = 1; B.animate([{ transform: `translateX(${d.clientWidth * .5}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.7,0,1,.6)' });
      await pause(250); if (!d.isConnected) return;
      slab.animate([{ transform: 'none' }, { transform: 'translateX(-14px) scaleX(.985)', offset: .18 }, { transform: 'translateX(5px)', offset: .5 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
      countTo(a, b, u, 600); retext(who, 'MAX 9'); more.textContent = `+${(b - a).toFixed(1)} ${u}`; move(more, [{ transform: 'translateY(115%) rotate(12deg)' }, { transform: 'none' }], S.bouncy);
      await pause(1250); if (!d.isConnected) return;
      for (const h of [what, more]) h.animate([{}, { transform: 'translateY(-115%)' }], { duration: 300, easing: 'cubic-bezier(.6,0,.9,.4)', fill: 'forwards' }).finished.then(x => setTimeout(() => x.cancel(), 60));
      await slab.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 0 100%)' }], { duration: 340, easing: 'cubic-bezier(.7,0,.3,1)', fill: 'forwards' }).finished;
    }
  })();
  return d;
};
const TOUR = [
  ['2.7 m longer', 'One new section ahead of the wing and one behind it, outside and in.', pieces],
  ['Side by side', 'Drag across the picture to turn the MAX 8 into the MAX 9.', compare, 13000],
  ['MAX 8 vs 9', 'It’s 2.7 m longer and can take off 6.1 tonnes heavier than the MAX 8.', versus, 10400],
  ['178 seats', 'The extra rows, windows and bins line up with the rest of the cabin, and the cabin lights run its full length.', pair('cabin', 'cabin-blue')],
  ['Engine sway', 'They sway on their mounts with bumps and touchdowns. You can see it from outside and from a window seat.', photo('wobble')],
  ['New lights', 'Wing and landing lights are placed for the longer body, and the engine fin casts a shadow.', () => { const d = pair('shadow', 'shadow')(); d.firstChild.replaceWith(Bulb.page()); return d; }],
  ['737-9 inside', 'The FMC and tablet use MAX 9 weights.', photo('cockpit')],
  ['Firmer flare', 'Weights, balance and flap lift are the MAX 9’s own. Watch the tail when you rotate.', photo('PH-CDP')],
  [`${FLEETS.length} airlines`, `Their standard liveries and ${Object.values(PAINTS).reduce((n, p) => n + p.length - 1, 0)} special ones, refitted to the longer body.`, () => wall()],
  [`${FLEETS.reduce((n, f) => n + f.regs.length, 0)} jets`, 'Pick any registration of an airline, as many as you like. Sisters share their textures, so each one takes little space.', tails],
];
// What the tour leaves out, for the page that lists everything.
const MORE = [
  ['Mid-cabin doors', 'A plug, an exit door or a deactivated door, inside and out. Each jet starts with its own type.', () => plate('Door')()],
  ['GSX', 'It loads the plane, pushes you back when the beacon comes on, and lets everyone off after you park.', () => plate('GSX')()],
  ['Takeoff and landing', 'The tablet works them out for MAX 9 weights and Boeing’s MAX 9 charts.', () => plate('V1')()],
  ['Three engines', 'LEAP-1B27, 1B28 or 1B28B1. Pick one in the installer or on the tablet.', () => plate('LEAP')()],
  ['Calm steering', 'The nose wheel and rudder pedals are gentler as you speed up.', () => plate('Taxi')()],
];
// One tail, and the fleet goes past on it.
function tails() {
  const f = FLEETS[0], p = Plane(f, true), el = p.cv; p.look(true); el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover';
  let k = 0, last = performance.now(), t = 0; const step = now => { const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt; if (t > (calm.matches ? 3 : .42)) { t = 0; k = (k + 37) % f.paints[0].regs.length; p.show(f.paints[0].regs[k]); } if (!p.wait) p.step(dt); if (el.isConnected) requestAnimationFrame(step); };
  setTimeout(() => requestAnimationFrame(step), 30); return el;
}
// After an update: only what the versions since the last install brought.
const later = (a, b) => { const [x, y] = [a, b].map(v => v.split('.').map(Number)); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
// the mark on black: its halves come in along the cut and shut
const logo = () => {
  const d = document.createElement('div'), s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); d.style.cssText = 'position:absolute;inset:0;background:#000;overflow:hidden'; s.setAttribute('viewBox', '0 0 100 100'); s.style.cssText = 'position:absolute;left:0;top:19%;width:100%;height:62%;fill:#fff;overflow:visible'; drawMark(s); d.append(s);
  [...s.children].forEach((h, i) => move(h, [{ transform: i ? 'translate(-190px,84.6px)' : 'translate(190px,-84.6px)' }, { transform: 'none' }], S.snappy, { delay: 620, fill: 'backwards' })); return d;
};
const jet8 = () => { const d = document.createElement('div'); d.className = 'jet8'; d.innerHTML = `<svg viewBox="-25.4 -.2 46.8 13">${Family.draw(8)}</svg>`; move(d.firstChild, [{ transform: 'translateX(-90%)' }, { transform: 'none' }], S.soft, { delay: 200, fill: 'backwards' }); return d; };
const plate = text => () => { const d = document.createElement('div'), b = document.createElement('b'); d.className = 'plate'; b.innerHTML = [...text].map(c => `<i>${esc(c)}</i>`).join(''); d.append(b); [...b.children].forEach((c, i) => move(c, [{ transform: `translateY(${i % 2 ? -140 : 140}%) rotate(${i % 2 ? -20 : 20}deg)` }, { transform: 'none' }], S.bouncy, { delay: 240 + i * 70 })); return d; };
// 'seen-launch': numbers restarted at 1.0.0, so what a tester saw up to 1.1.7 ('seen') would hide news until 1.1.8.
const seen = () => keep.get('seen-launch') || (keep.get('toured') ? '1.0.0' : '');
function news() {
  const had = seen();
  return pagesOf((data.news || []).filter(n => had && later(n.version, had) && !later(n.version, data.version)));
}
function pagesOf(list) {
  return list.map(n => { const pics = n.items; return [n.title, n.text, !pics.length ? n.show === 'compare' ? compare : n.show === 'Bulb' ? Bulb.page : n.show === 'MAX 8' ? jet8 : n.show === 'Logo' ? logo : n.show === 'Regs' ? tails : n.show === 'Fleet' ? () => wall() : plate(n.show || n.version) : pics.length === 1 ? photo(pics[0]) : wallOf(pics, pics.length < 5 ? 2 : pics.length < 10 ? 3 : 4)]; });
}
let pages = TOUR, step = -1, playing = true, timer = null, tourDone = null;
function frameTour() { const b = Gallery.box, a = $('tour-art'); if (b && a.classList.contains('wide')) { const w = Math.min(b.vw, (b.vh - 60) * 16 / 9), h = w * 9 / 16; return Object.assign(a.style, { left: (b.vw - w) / 2 + 'px', top: 60 + (b.vh - 60 - h) / 2 + 'px', width: w + 'px', height: h + 'px' }); } if (b) Object.assign($('tour-art').style, { left: b.x + 'px', top: b.y + 'px', width: b.W + 'px', height: b.H + 'px' }); }
function slide(n) {
  if (n >= pages.length) return endTour();
  wide(false);
  const dir = n >= step ? 1 : -1, first = step < 0, [title, text, make] = pages[n], art = $('tour-art'), old = [...art.children], el = document.createElement('div');
  step = n; timer?.cancel(); el.className = 't-shot'; el.append(make()); art.append(el);
  if (!first && !calm.matches) {
    old.forEach(o => o.animate([{}, { transform: `translateX(${-125 * dir}%) translateZ(-260px) rotateY(${55 * dir}deg)` }], { duration: 820, easing: 'cubic-bezier(.65,0,.1,1)', fill: 'forwards' }).finished.then(() => o.remove()));
    el.animate([{ transform: `translateX(${130 * dir}%) translateZ(-260px) rotateY(${-55 * dir}deg)` }, { transform: 'none' }], { duration: 980, easing: 'cubic-bezier(.5,0,.05,1)' });
    el.firstElementChild.animate([{ scale: 1.28 }, { scale: 1 }], { duration: 1300, easing: 'cubic-bezier(.3,0,.05,1)' });
  } else old.forEach(o => o.remove());
  roll($('tour-title'), title, dir); retext($('tour-body'), text); $('tour-n').textContent = `${n + 1} / ${pages.length}`; retext($('tour-next').querySelector('.go-label'), n === pages.length - 1 ? pages === TOUR ? 'Start' : 'Done' : 'Next');
  timer = document.querySelector('.ringbar circle').animate([{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: pages[n][3] || 7500, fill: 'forwards' }); timer.onfinish = () => { if (step < pages.length - 1) slide(step + 1); }; if (!playing) timer.pause();
}
function play(on) { playing = on; $('tour-play').classList.toggle('on', !on); $('tour-play').setAttribute('aria-label', on ? 'Pause' : 'Play'); if (timer && timer.playState !== 'finished') on ? timer.play() : timer.pause(); }
/* The pages play over any room: the MAX 9's stage carries them, and the room comes back underneath as they leave. */
let leaving = null;
function present(list, at = 0, then) {
  const from = room; if (from !== '9') toRoom('9');
  leaving = () => { if (from === 'home') { family(); $('home').hidden = false; } else if (from === '8') { toRoom('8'); summary(); } then?.(); };
  return openTour(false, list, at);
}
function openTour(hold, show = TOUR, at = 0) {
  pages = show; $('tour-art').classList.remove('move', 'wide');
  $('tour').hidden = false; $('main').inert = true; $('low').style.visibility = document.querySelector('.act').style.visibility = 'hidden'; $('cells').hidden = true; body.add('touring'); body.remove('row', 'grid', 'ring', 'open', 'regs'); $('regs').hidden = true; for (const g of Gallery.items) if (g.ids) g.live.look(false);
  Gallery.set('stack'); frameTour(); step = -1; $('tour-title').replaceChildren(); $('tour-title').dataset.text = ''; $('tour-art').replaceChildren(); play(!calm.matches);
  if (hold !== true) { slide(at); move($('tour-art').firstElementChild, [{ transform: 'translateY(70%) translateZ(-500px) rotateX(-50deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], S.soft); (keys ? $('tour-next') : $('tour-title')).focus(); }
  return new Promise(r => { tourDone = r; });
}
// how often the installer was downloaded from GitHub; without an answer nothing is shown
async function loads() {
  const n = await Promise.resolve(api.downloads()).catch(() => null), el = $('loads'); if (!n) return;
  while (document.body.classList.contains('booting')) await new Promise(r => setTimeout(r, 120));
  const say = v => { el.textContent = `${Math.round(v).toLocaleString('en-US')} ${n === 1 ? 'download' : 'downloads'}`; };
  say(n); el.hidden = false; if (calm.matches) return;
  el.animate([{ transform: 'translateX(-14px)', filter: 'blur(6px)', opacity: 0 }, { transform: 'none', filter: 'blur(0)', opacity: 1 }], { duration: 700, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  const t0 = performance.now(), tick = t => { const k = Math.min(1, (t - t0) / 1300); say(n * (1 - (1 - k) ** 4)); if (k < 1) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
}
async function endTour() {
  const t = $('tour'); if (t.hidden || t.dataset.out) return; t.dataset.out = 1; timer?.cancel(); keep.set('toured', '1');
  const el = $('tour-art').lastElementChild; body.remove('touring');
  $('low').style.visibility = document.querySelector('.act').style.visibility = '';
  if (Gallery.items.length && !working) { blocked ? problem() : enter('row'); }
  const back = leaving; leaving = null; back?.();
  setTimeout(offer, 700);
  if (!calm.matches) { $('tour-title').querySelectorAll('i').forEach((c, i) => c.animate([{}, { transform: 'translateY(-110%)' }], { duration: 240, delay: i * 8, easing: 'ease-in', fill: 'both' })); await Promise.all([el?.animate([{}, { transform: 'translateZ(-700px) scale(.8)', opacity: 0 }], { duration: 380, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }).finished, t.animate([{ opacity: 1 }, { opacity: 1, offset: .55 }, { opacity: 0 }], { duration: 380 }).finished]); }
  t.hidden = true; delete t.dataset.out; $('tour-art').replaceChildren(); $('main').inert = room === 'home' || !$('news').hidden; tourDone?.();
  if (keys) ($('go').disabled ? stage : $('go')).focus();
}
/* ---------- what's new ---------- */
// One page with everything: what this version brought, and what the MAX 9 has that iFly's MAX 8 doesn't. A line plays its picture.
let newsAt = [innerWidth / 2, 30];
function openNews(quiet) {
  if (working || $('ask').open) return; const v = data?.version, cur = v ? (data.news || []).filter(n => n.version === v) : [], old = (data?.news || []).filter(n => n.version !== v), last = cur.length ? cur : old.filter(n => n.version === old[0]?.version), el = $('news');
  $('news-title').textContent = last.length ? `What’s new in ${last[0].version}` : 'What’s new';
  const col = (name, list, k) => list.length ? `<section><h2>${esc(name)}<button class="link" type="button" data-k="${k}" data-i="0">Play all</button></h2>${list.map(([a, b], i) => `<button class="new" type="button" data-k="${k}" data-i="${i}"><b>${esc(a)}</b><span>${esc(b)}</span></button>`).join('')}</section>` : '';
  const sets = [pagesOf(last), [...TOUR, ...MORE]];
  $('news-cols').innerHTML = col('In this version', sets[0], 0) + col('MAX 9 compared with iFly’s MAX 8', sets[1], 1); $('news-cols').classList.toggle('one', !last.length);
  $('news-cols').onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; const top = $('news-cols').scrollTop; el.hidden = true; body.remove('reading'); present(sets[b.dataset.k], +b.dataset.i, () => { openNews(true); $('news-cols').scrollTop = top; }); };
  el.hidden = false; body.add('reading'); $('main').inert = $('home').inert = true; $('tour-label').textContent = 'Close'; $('tour-open').setAttribute('aria-expanded', 'true');
  if (v) keep.set('seen-launch', v);
  if (quiet) return; $('news-title').focus({ preventScroll: true }); if (calm.matches) return;
  const [x, y] = newsAt, c = r => `circle(${r} at ${x}px ${y}px)`; el.animate([{ clipPath: c('0px') }, { clipPath: c('150vmax') }], { duration: 760, easing: 'cubic-bezier(.6,0,.1,1)' });
  $('news-title').animate([{ transform: 'translateY(60%)', filter: 'blur(14px)', opacity: 0 }, { transform: 'none', filter: 'blur(0)', opacity: 1 }], { duration: 620, delay: 200, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
  $('news-cols').querySelectorAll('section').forEach((s, k) => [...s.children].forEach((r, i) => r.animate([{ transform: 'translateY(34px)', filter: 'blur(8px)', opacity: 0 }, { transform: 'none', filter: 'blur(0)', opacity: 1 }], { duration: 520, delay: 260 + k * 90 + i * 32, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' })));
}
async function closeNews() {
  const el = $('news'); if (el.hidden || el.dataset.out) return; el.dataset.out = 1; $('tour-label').textContent = 'What\'s new'; $('tour-open').setAttribute('aria-expanded', 'false'); body.remove('reading');
  const [x, y] = newsAt; if (!calm.matches) await el.animate([{ clipPath: `circle(150vmax at ${x}px ${y}px)` }, { clipPath: `circle(0px at ${x}px ${y}px)` }], { duration: 520, easing: 'cubic-bezier(.6,0,.1,1)', fill: 'forwards' }).finished.then(a => { el.hidden = true; a.cancel(); });
  el.hidden = true; delete el.dataset.out; $('home').inert = false; $('main').inert = room === 'home';
}
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('news').hidden && $('tour').hidden) { e.stopPropagation(); closeNews(); } }, true);
$('coffee').onclick = () => api.openCoffee();
$('tour-open').onclick = () => { const r = $('tour-open').getBoundingClientRect(); newsAt = [r.left + r.width / 2, r.top + r.height / 2]; $('news').hidden ? openNews() : closeNews(); }; $('tour-skip').onclick = endTour; $('tour-next').onclick = () => slide(step + 1); $('tour-play').onclick = () => play(!playing);
addEventListener('keydown', e => { if ($('tour').hidden || $('tour').dataset.out) return; if (e.key === 'Escape') endTour(); if (e.key === 'ArrowRight') slide(step + 1); if (e.key === 'ArrowLeft' && step > 0) slide(step - 1); });

/* ---------- window ---------- */
$('win-min').onclick = () => api.minimise(); $('win-close').onclick = () => api.close();
api.on('progress', onProgress);
api.on('close-asked', async () => { if ($('ask').open || $('cancel').hidden) return; if (await ask({ title: 'Stop installing?', body: 'Nothing in the simulator has changed yet. Finished downloads are kept for next time.', yes: 'Stop', no: 'Keep going' })) api.cancel(); });
addEventListener('contextmenu', e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });

/* ---------- opening ---------- */
function boot(reveal) {
  return Boot.play(() => {
    reveal();
    $('brand').animate([{ transform: 'translateX(-46px)', filter: 'blur(9px)', opacity: 0 }, { transform: 'none', filter: 'blur(0px)', opacity: 1 }], { duration: S.soft.duration, easing: S.soft.easing, delay: 480, fill: 'backwards' });
  });
}
function chrome() {
  body.remove('booting');
  focus($('gl'), [40, 1.14], [0, 1], 1000);
  for (const x of [document.querySelector('.ruler'), document.querySelector('.tools')]) x.animate([{ translate: '0 -60px', filter: 'blur(8px)' }, { translate: '0 0', filter: 'blur(0px)' }], { duration: S.soft.duration, easing: S.soft.easing, delay: 240, fill: 'backwards' });
  for (const b of document.querySelectorAll('.go')) if (b.offsetParent) b.animate([{ scale: 0 }, { scale: 1 }], { duration: S.bouncy.duration, easing: S.bouncy.easing, delay: 330, fill: 'backwards' });
}

/* ---------- start ---------- */
function problem() {
  const bad = data.checks.filter(c => !c.ok && c.id !== 'closed'); if (data.release_error) bad.push({ id: 'net', title: 'The livery list didn’t load', detail: data.release_error });
  const first = bad.find(b => b.blocking) || bad[0], say1 = { max8: /version/i.test(first.detail) && !/not found/i.test(first.detail) ? 'Wrong version' : 'No MAX 8', closed: 'Sim is open', sim: 'No simulator', net: 'No connection' }[first.id] || 'Not ready';
  for (const c of ['grid', 'ring', 'open', 'regs']) body.remove(c); $('regs').hidden = true;
  mode = 'row'; Gallery.set('row', { show: null }); parts('bad'); $('title').replaceChildren(); $('title').dataset.text = ''; roll($('title'), say1);
  $('checks').innerHTML = bad.map(c => `<div class="check">${bad.length > 1 ? `<b>${esc(c.title)}.</b> ` : ''}${esc(c.detail)}</div>`).join('');
}
async function scan(again, after) {
  if (again) { $('go').disabled = true; retext($('go-label'), 'Checking'); }
  const first = !data, was = blocked;
  loads();
  try { data = await api.scan(); } catch (e) { data = { checks: [{ ok: false, blocking: true, title: 'Installer', detail: String(e) }], items: [], free: 0, version: '', installed: false }; }
  misnamed = await Promise.resolve(api.liveryNames()).catch(() => []);
  blocked = data.checks.some(c => c.id !== 'closed' && c.blocking && !c.ok) || !data.items.length; body.toggle('blocked', blocked);
  if (data.items.length && (first || !chosen.size || after)) { const have = data.items.filter(i => i.state !== 'absent'); if (!after) chosen = new Set((have.length ? have : data.items.filter(i => i.kind !== 'livery' && i.kind !== 'max8' || FLEETS.some(f => i.id === 'livery-' + f.first))).map(i => i.id)); }
  for (const g of Gallery.items) {
    const d = partsOf(g).map(part4).find(Boolean); if (!d) continue;
    if (!g.ids) Object.assign(g, { credit: d.credit, title: d.title }); else { g.credit = d.credit; const l = picked(g).map(regOf); if (l.length && !l.includes(g.live.reg)) g.live.show(l[0]); }
    weigh(g);
  }
  if (!$('tour').hidden || document.body.classList.contains('booting')) { /* shown when the opening or the tour ends */ }
  else if (working) { /* the progress stays on screen */ }
  else if (room !== '9') { /* the gallery waits */ } else if (blocked) problem(); else if (was) enter('row'); else if (after) { /* the result stays on screen */ } else if (working === false && $('title').dataset.text !== undefined && !$('pct-odo').hidden) enter('row');
  homeFacts(); if (room === '8' && !working && !after) toRoom('8');
  await summary();
}
/* started as a notification: wait in the corner, then grow into the installer. Resolves true once it has. */
function cornered(c) {
  const root = document.documentElement.classList, box = $('corner'), slab = $('c-slab'), go = $('c-go'), x = $('c-x'), s = c.slab, W = s.w + 30;
  root.add('cornered'); $('boot').remove(); box.hidden = false; drawMark($('c-mark')); $('c-text').textContent = `Version ${c.version}. Click to update`;
  const at = (el, r) => Object.assign(el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  at(slab, s);
  return new Promise(done => {
    let over = false, timer = 0;
    const rest = () => { clearTimeout(timer); timer = setTimeout(() => leave(), 25000); };
    const leave = async () => { if (over) return; over = true; clearTimeout(timer); if (!calm.matches) await carry(slab, {}, { x: W }, 340, EASE.in); api.cornerClose(); };
    const open = async () => {
      if (over) return; over = true; clearTimeout(timer); x.hidden = true; await api.cornerOpen();
      const a = c.app, part = (k, e) => ({ x: s.x + (a.x - s.x) * e, y: s.y + (a.y - s.y) * k, w: s.w + (a.w - s.w) * e, h: s.h + (a.h - s.h) * k });
      if (!calm.matches) {
        go.animate([{ transform: 'none', filter: 'blur(0px)', opacity: 1 }, { transform: 'scale(3.4)', filter: 'blur(10px)', opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.6,0,.7,1)', fill: 'forwards' });
        const e = (t, p) => t < .5 ? (2 * t) ** p / 2 : 1 - (2 - 2 * t) ** p / 2, blur = smear(slab);          // width and height travel at slightly different times: an arc, not a zoom
        await new Promise(end => { const t0 = performance.now(), ms = 760; let was = 0; const step = now => { const t = Math.min(1, (now - t0) / ms), k = e(Math.min(1, t * 1.06), 3.2), h = e(t, 3.6), v = Math.abs(h - was); was = h; at(slab, part(k, h)); t < 1 ? (blur(Math.min(26, v * 420), Math.min(16, v * 240)), requestAnimationFrame(step)) : (blur(0, 0), end()); }; requestAnimationFrame(step); });
      }
      at(slab, a); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); await api.cornerFill();
      Object.assign(slab.style, { left: 0, top: 0, width: '100vw', height: '100vh', clipPath: 'none' }); document.body.style.background = '#000';
      await api.cornerDone(); await wait(60); body.add('dark'); root.remove('cornered'); box.hidden = true; document.body.style.background = ''; Gallery.measure(); done(true);
    };
    go.onclick = open; x.onclick = leave; box.onpointerenter = () => clearTimeout(timer); box.onpointerleave = rest; addEventListener('keydown', e => { if (e.key === 'Escape') leave(); });
    api.cornerShow().then(() => { if (!calm.matches) { carry(slab, { x: W }, {}, 620); carry(go, { x: 150 }, {}, 700, EASE.out, 90); } rest(); });
  });
}
// A newer installer is only offered; the notice or the main button fetches it.
async function look() { newer = await api.newer().catch(() => null) || 0; if (newer) offer(); }
// Pictures ship with the installer, so the wall stands before the release list has been read.
(async () => {
  Gallery.load([...FLEETS.map(f => ({ ...f, id: 'fleet-' + f.code, kind: 'livery', reg: '', title: f.airline, credit: '', ids: f.regs.map(r => 'livery-' + r), live: Plane(f) })), { id: 'lights', kind: 'lights', airline: '', reg: '', title: 'MAX 9 lighting', credit: '', live: Bulb.card() }]);
  Gallery.items.forEach(i => chosen.add(i.ids ? 'livery-' + i.first : i.id));
  $('ruler').innerHTML = Gallery.items.map(i => `<button type="button" aria-label="${esc(i.title)}"><i></i></button>`).join('');
  let next = await api.resume().catch(() => []), from = HALF; const c = await api.corner().catch(() => null);
  if (c) { const seen = scan(false), n = api.newer().catch(() => 0); await cornered(c); newer = await n || 0; await seen; next = stale().length ? owned() : []; from = 0; }
  if (next.length || c) {
    toRoom('9'); body.add('dark');                          // straight on from the installer before this one
    drawMark($('mark')); $('boot')?.remove(); $('main').inert = false; body.remove('booting'); await install(next, false, c ? Promise.resolve() : scan(false), from); ready4note = true; return offer();
  }
  const ready = scan(false); look(); family(); $('main').inert = true;
  await boot(() => { chrome(); Home.show(); });
  await ready; homeFacts(); ready4note = true; await wait(350); offer();
  if (keep.get('toured') && !blocked && !stale().length) { await wait(900); if (!newer && room === 'home') showNews(); }
})();
