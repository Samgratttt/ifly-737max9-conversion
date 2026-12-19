'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const gb = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB';
const keep = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const body = document.body.classList, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const shortName = i => i.kind === 'lights' ? 'Lighting' : i.airline.replace(/ (Dutch )?Airlines$/, '');
const OUT = 'cubic-bezier(.7,0,.1,1)';

let data = null, chosen = new Set(), working = false, query = '', mode = 'row', blocked = false;
let keys = false;                                            // was the keyboard used last?
addEventListener('keydown', () => { keys = true; }, true); addEventListener('pointerdown', () => { keys = false; }, true);
const items = kind => data.items.filter(i => i.kind === kind);

/* ---------- giant type: each letter rolls through its own slot ---------- */
function roll(el, text, dir = 1) {
  if (el.dataset.text === text) return;
  el.dataset.text = text; el.setAttribute('aria-label', text);
  const line = document.createElement('div'); line.className = 'line'; line.setAttribute('aria-hidden', 'true');
  line.innerHTML = [...text].map(c => `<span><i>${esc(c)}</i></span>`).join('');
  const old = [...el.children]; el.append(line);
  const room = el.parentElement.clientWidth, wide = line.offsetWidth; line.style.transformOrigin = '0 60%';
  if (wide > room) line.style.transform = `scale(${(room / wide).toFixed(4)})`;
  if (calm.matches) return old.forEach(o => o.remove());
  old.forEach(o => {
    const l = o.querySelectorAll('i');
    l.forEach((c, i) => c.animate([{}, { transform: `translateY(${-110 * dir}%) rotate(${-7 * dir}deg)` }], { duration: 300, delay: i * 12, easing: 'cubic-bezier(.6,0,.9,.5)', fill: 'both' }));
    setTimeout(() => o.remove(), 320 + l.length * 12);
  });
  line.querySelectorAll('i').forEach((c, i) => c.animate([{ transform: `translateY(${115 * dir}%) rotate(${9 * dir}deg)` }, { transform: 'none' }], { duration: S.soft.duration * 1.1, delay: (old.length ? 130 : 0) + i * 26, easing: S.soft.easing, fill: 'backwards' }));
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
const pctOdo = odometer($('pct-odo'), '%'), countOdo = odometer($('count-odo'));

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
const hint = e => { const t = Gallery.dragging ? 'Drag' : mode === 'ring' ? 'Spin' : mode === 'open' ? 'Close' : onPhoto(e) ? 'Open' : e.clientX > innerWidth / 2 ? 'Next' : 'Back'; if ($('cursor-text').textContent !== t) $('cursor-text').textContent = t; };
const onPhoto = e => { const b = Gallery.box; return e.clientX > b.x && e.clientX < b.x + b.W && e.clientY > b.y && e.clientY < b.y + b.H; };
stage.addEventListener('pointermove', e => {
  if (mode !== 'grid' && !blocked && !working) { hint(e); cursorTo(e.clientX, e.clientY, Gallery.dragging ? .62 : 1); }
  if (Gallery.dragging) Gallery.pull(e.clientX);
  Gallery.pointer(e.clientX, e.clientY, mode === 'row' && onPhoto(e));
});
stage.addEventListener('pointerleave', e => { cursorTo(e.clientX, e.clientY, 0); Gallery.pointer(e.clientX, e.clientY, false); });
stage.addEventListener('pointerdown', e => {
  if (working || blocked) return;
  if (mode === 'grid' || Gallery.zoomTo > 1) return;
  stage.setPointerCapture(e.pointerId); Gallery.grab(e.clientX); cursorTo(e.clientX, e.clientY, .62);
});
const drop = e => {
  if (!Gallery.dragging) { if (mode === 'open' && Gallery.zoomTo > 1 && e.type === 'pointerup') enter('row'); return; }
  if (!Gallery.release() && e.type === 'pointerup') {
    if (mode === 'ring' || mode === 'open') enter('row');
    else if (onPhoto(e)) enter('open');
    else Gallery.go(Gallery.index + (e.clientX > innerWidth / 2 ? 1 : -1));
  }
  hint(e); cursorTo(e.clientX, e.clientY, 1);
};
stage.addEventListener('pointerup', drop); stage.addEventListener('pointercancel', drop);
let wheelAt = 0;
addEventListener('wheel', e => { if ((mode !== 'row' && mode !== 'open') || blocked || working || !$('tour').hidden || $('ask').open) return; const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (Math.abs(d) < 8 || performance.now() - wheelAt < 150) return; wheelAt = performance.now(); if (mode === 'open') return Gallery.closer(d); Gallery.go(Gallery.goal + Math.sign(d)); }, { passive: true });
addEventListener('keydown', e => {
  if (working || !$('tour').hidden || $('ask').open || !data || e.target.tagName === 'INPUT') return;
  if (mode === 'grid') { if (e.key === 'Escape') enter('row'); return; }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { if (mode === 'ring') enter('row'); Gallery.go(Gallery.goal + (e.key === 'ArrowRight' ? 1 : -1)); }
  if (mode === 'open' && e.key === 'Escape') return enter('row');
  if (e.key === 'Enter' && e.target === stage && !blocked) enter(mode === 'row' ? 'open' : 'row');
  if (e.key === ' ' && e.target === stage && mode === 'row') { e.preventDefault(); $('pick').click(); }
});
Gallery.onIndex = (i, d) => { if ((mode === 'row' || mode === 'open') && !working && !blocked) tell(i, d); };
Gallery.onFrame = g => {
  [...$('ruler').children].forEach((b, i) => b.firstElementChild.style.setProperty('--k', Math.max(0, 1 - Math.abs(i - g.pos) / 1.6).toFixed(3)));
  if (mode === 'row' && !calm.matches) $('title').style.fontVariationSettings = Math.abs(g.speed) > .06 ? `"wght" ${Math.round(700 - Math.min(420, Math.abs(g.speed) * 75))}` : '';
};
Gallery.chosen = id => chosen.has(id);
function tell(i, d = 1) {
  const it = Gallery.items[i]; if (!it) return;
  if ($('pick').hidden && mode === 'row') parts('row');
  roll($('title'), shortName(it), d); retext($('sub'), it.kind === 'lights' ? `By ${it.credit}` : `${it.reg}, painted by ${it.credit}${fact(it)}`); pickState(false);
  if (mode === 'open') retext($('brand'), it.title);
}
/* what each livery costs in space, or that it's already there */
const fact = it => it.state === 'current' ? ', installed' : it.state === 'outdated' ? ', update ready' : it.disk ? ', ' + gb(it.disk) : '';
function pickState(anim) {
  const it = Gallery.items[Gallery.index]; if (!it) return;
  const on = chosen.has(it.id), was = $('pick').getAttribute('aria-checked') === 'true';
  $('pick').setAttribute('aria-checked', on); $('pick').setAttribute('aria-label', `Include ${it.title}`); $('pick-label').textContent = on ? 'Included' : 'Left out';
  if (anim || on !== was) knob($('pick').firstElementChild, on, 22);
}
/* toggle squash */
function knob(sw, on, far) {
  const k = sw.firstElementChild, b = on ? far : 0, w = k.offsetWidth || 22;
  move(k, [{ transform: `translateX(${on ? 0 : far - 9}px)`, width: w + 9 + 'px' }, { transform: `translateX(${b}px) scale(.74,1.2)`, width: w + 'px', offset: .5 }, { transform: `translateX(${b}px) scale(1.08,.94)`, width: w + 'px', offset: .75 }, { transform: `translateX(${b}px)`, width: w + 'px' }], { duration: 460, easing: 'cubic-bezier(.3,0,.2,1)' });
  move(sw, [{ transform: 'none' }, { transform: `translateX(${on ? 3 : -3}px) scale(1.07,.92)`, offset: .45 }, { transform: 'none' }], { duration: 460, easing: 'ease-out' });
}
function flip(id) { const on = !chosen.has(id); on ? chosen.add(id) : chosen.delete(id); Gallery.wake(); summary(); return on; }
$('pick').onclick = () => { const it = Gallery.items[Gallery.index]; if (it && !working) { flip(it.id); pickState(true); } };

/* ---------- views ---------- */
const UI = { row: ['title', 'meta'], open: ['title', 'meta'], grid: ['count'], ring: ['title', 'meta'], run: ['pct-odo', 'meta'], bad: ['title', 'checks'] };
function parts(name) { for (const id of ['title', 'meta', 'count', 'pct-odo', 'checks']) $(id).hidden = !UI[name].includes(id); $('pick').hidden = name !== 'row'; }
function enter(m, opt = {}) {
  const from = mode; mode = m;
  for (const c of ['row', 'grid', 'ring', 'open']) body.toggle(c, c === m);
  const shut = m === 'grid' || m === 'open', at = Gallery.items[Gallery.index]; retext($('brand'), m === 'open' ? at.title : '737 MAX 9');
  $('view').classList.toggle('on', shut); $('view').setAttribute('aria-pressed', shut); retext($('view-label'), shut ? 'Close' : 'All liveries');
  if (m !== 'row') { if (m === 'grid') cursorTo(cx, cy, 0); $('title').style.fontVariationSettings = ''; }
  if (m !== 'grid') { $('cells').hidden = true; if ($('search').classList.contains('open')) search(false, true); }
  Gallery.set(m, { show: m === 'grid' ? matches() : null, ...opt });
  if (working) return;
  parts(blocked ? 'bad' : m);
  if (m === 'row' && !blocked) { $('title').dataset.text = ''; $('title').replaceChildren(); tell(Gallery.index, 1); }
  if (m === 'grid') { cells(true); count(); move($('count'), [{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], S.soft, { delay: 120 }); }
}
$('view').onclick = () => { if (!working && data?.items.length) enter(mode === 'grid' || mode === 'open' ? 'row' : 'grid'); };
const matches = () => { const q = query.trim().toLowerCase(); return Gallery.items.filter(i => !q || (i.title + ' ' + i.credit).toLowerCase().includes(q)).map(i => i.id); };
function cells(enterNow) {
  const box = $('cells'), ids = Gallery.show, pos = Gallery.cells; box.hidden = false;
  const had = new Map([...box.querySelectorAll('.cell')].map(c => [c.dataset.id, c]));
  box.querySelector('.empty')?.remove();
  if (!ids.length) box.insertAdjacentHTML('beforeend', `<p class="empty">Nothing matches “${esc(query.trim())}”.</p>`);
  for (const [id, c] of had) if (!ids.includes(id)) { had.delete(id); c.remove(); }
  ids.forEach((id, k) => {
    const it = Gallery.items.find(i => i.id === id), p = pos[k]; let c = had.get(id); const isNew = !c;
    if (isNew) {
      c = document.createElement('button'); c.type = 'button'; c.className = 'cell row'; c.dataset.id = id; c.setAttribute('role', 'switch');
      c.innerHTML = `<span class="cap"><span><b>${esc(shortName(it))}</b><small>${esc((it.reg || 'All aircraft') + fact(it))}</small></span><span class="sw"><i></i></span></span>`;
    }
    box.append(c);
    c.setAttribute('aria-checked', chosen.has(id)); c.setAttribute('aria-label', it.title);
    const old = c.style.left ? [parseFloat(c.style.left), parseFloat(c.style.top)] : null;
    Object.assign(c.style, { left: p.x + 'px', top: p.y + 'px', width: p.w + 'px', height: p.h + p.cap + 'px' });
    if (enterNow || isNew) move(c.firstElementChild, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], S.soft, { delay: 300 + k * 34 });
    else if (old) move(c, [{ transform: `translate(${old[0] - p.x}px,${old[1] - p.y}px)` }, { transform: 'none' }], S.soft, { delay: k * 32 });
  });
}
$('cells').onclick = e => { const c = e.target.closest('.cell'); if (!c) return; const on = flip(c.dataset.id); c.setAttribute('aria-checked', on); knob(c.querySelector('.sw'), on, 18); count(); };
$('cells').addEventListener('pointermove', e => Gallery.pointer(e.clientX, e.clientY, true)); $('cells').addEventListener('pointerout', e => { if (!e.relatedTarget?.closest?.('.cell')) Gallery.pointer(e.clientX, e.clientY, false); });
$('cells').addEventListener('pointerdown', e => { const c = e.target.closest('.cell'); if (!c || calm.matches) return; const on = c.getAttribute('aria-checked') === 'true', a = c.querySelector('.sw i').animate([{}, { width: '26px', transform: `translateX(${on ? 10 : 0}px)` }], { duration: 130, easing: 'ease-out', fill: 'forwards' }); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => a.cancel(), { once: true }); });
function count() {
  const l = items('livery'), n = l.filter(i => chosen.has(i.id)).length;
  countOdo.to(n); $('pick-count').textContent = `of ${l.length} liveries`; $('count').setAttribute('aria-label', `${n} of ${l.length} liveries`); $('pick-toggle').textContent = n === l.length ? 'Clear all' : 'Select all';
}
$('pick-toggle').onclick = () => {
  const l = items('livery'), on = !l.every(i => chosen.has(i.id));
  l.forEach((i, k) => setTimeout(() => { on ? chosen.add(i.id) : chosen.delete(i.id); Gallery.wake(); const c = $('cells').querySelector(`[data-id="${i.id}"]`); if (c && (c.getAttribute('aria-checked') === 'true') !== on) { c.setAttribute('aria-checked', on); knob(c.querySelector('.sw'), on, 18); } count(); if (k === l.length - 1) summary(); }, calm.matches ? 0 : k * 30));
};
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
addEventListener('resize', () => { Gallery.measure(); if (mode === 'grid') { Gallery.set('grid'); cells(); } frameTour(); });

/* ---------- what will happen, in one line and one button ---------- */
const selection = () => data.items.filter(i => i.kind === 'aircraft' || chosen.has(i.id)).map(i => i.id);
let sumRun = 0, renewing = 0, simOpen = false, waiting = false;
async function summary() {
  if (renewing) { sumRun++; $('go').disabled = true; $('remove').hidden = $('repair').hidden = true; $('sum').innerHTML = `<b>A newer installer is out</b>\nIt reopens by itself, ${gb(renewing)}`; return retext($('go-label'), 'Updating'); }
  if (!data || working) return;
  const run = ++sumRun, sel = new Set(selection());
  const add = data.items.filter(i => sel.has(i.id) && i.state !== 'current'), gone = data.items.filter(i => !sel.has(i.id) && i.state !== 'absent');
  const size = add.length && !blocked ? await api.measure(add.map(i => i.id)) : { download: 0, disk: 0 };
  if (run !== sumRun || working) return;
  simOpen = data.checks.some(c => c.id === 'closed' && !c.ok); if (!simOpen) waiting = false;
  $('repair').hidden = simOpen || blocked || !data.items.some(i => i.state === 'current'); $('cancel').hidden = !waiting;
  const go = $('go'), need = size.disk + size.download + 1e9;
  $('remove').hidden = !data.installed || data.checks.some(c => c.id !== 'max8' && c.blocking && !c.ok);
  go.dataset.act = 'apply'; go.disabled = false;
  let label, text = '';
  if (blocked) { label = 'Check again'; go.dataset.act = 'scan'; }
  else if (add.length && need > data.free) { label = 'Not enough space'; go.disabled = true; text = `<b>${gb(need)} needed</b>\n${gb(data.free)} free`; }
  else if (!add.length && !gone.length) { label = simOpen ? 'Up to date' : 'Start simulator'; go.dataset.act = 'fly'; go.disabled = simOpen; text = `<b>Version ${esc(data.version)}</b>\ninstalled`; }
  else {
    label = !data.installed ? 'Install' : add.some(i => i.state === 'outdated') ? 'Update' : 'Apply changes';
    const n = add.filter(i => i.kind === 'livery').length, p = [], bits = [];
    if (add.some(i => i.kind === 'aircraft')) p.push('aircraft'); if (add.some(i => i.kind === 'lights')) p.push('lighting'); if (n) p.push(n === 1 ? '1 livery' : n + ' liveries');
    const t = p.length > 1 ? p.slice(0, -1).join(', ') + ' and ' + p.at(-1) : p[0] || `Removes ${gone.length === 1 ? gone[0].title : gone.length + ' items'}`;
    if (size.download) bits.push(gb(size.download) + ' download'); if (size.disk) bits.push(gb(size.disk) + ' on disk'); if (p.length && gone.length) bits.push(`removes ${gone.length}`);
    text = `<b>${t[0].toUpperCase() + t.slice(1)}</b>\n${waiting ? 'Starts when the simulator closes' : simOpen ? 'Waits until the simulator is closed' : bits.join(', ')}`;
    if (waiting) { label = 'Waiting'; go.disabled = true; }
  }
  $('sum').innerHTML = text; retext($('go-label'), label);
}

/* ---------- button to progress: the button floods the room with black, and drains back into itself ---------- */
let target = 0, drawn = 0, raf = 0, part = '', phase = '';
const PHASE = { download: 'Downloading', check: 'Checking files for', build: 'Building', remove: 'Removing', verify: 'Checking' };
const say = t => { retext($('sub'), t); $('live').textContent = t; };
function tick() {
  drawn = calm.matches ? target : drawn + (target - drawn) * .08;
  Gallery.dust.p = drawn; pctOdo.to(Math.floor(drawn * 100 + .2)); $('track').firstElementChild.style.transform = `scaleX(${drawn})`; $('pct').textContent = Math.floor(drawn * 100 + .2) + '%';
  raf = requestAnimationFrame(tick);
}
function onProgress(p) {
  if (!working) return;
  target = p.fraction; Flow.feed(p);
  if (p.component === part && p.phase === phase) return;
  part = p.component; phase = p.phase;
  const i = data.items.find(x => x.id === p.component), k = Gallery.items.findIndex(x => x.id === p.component);
  Gallery.front = k; if (k >= 0) { Gallery.go(k); Gallery.beat(); }
  say(p.phase === 'place' ? 'Moving into place' : p.phase === 'done' ? 'Finishing' : `${PHASE[p.phase] || 'Working on'} ${i ? i.title : 'the MAX 9'}`);
  if (p.phase === 'place' || p.phase === 'done') { $('cancel').hidden = true; if ($('ask').open) $('ask-no').click(); }
}
function flood(on) {
  const r = $('go').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, small = `circle(${r.width / 2}px at ${x}px ${y}px)`, big = `circle(${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 20}px at ${x}px ${y}px)`;
  const f = $('flood'); f.getAnimations().forEach(a => a.cancel());
  f.style.clipPath = on ? big : 'circle(0 at 50% 50%)';
  return calm.matches ? Promise.resolve() : f.animate([{ clipPath: on ? small : big }, { clipPath: on ? big : small }], { duration: on ? 950 : 850, easing: on ? 'cubic-bezier(.6,0,.15,1)' : OUT }).finished;
}
/* the end of an install: the 9 takes every livery in, then bursts, and the light comes from its middle */
async function flash() {
  const f = $('flash'), b = Gallery.box, big = `circle(${Math.hypot(b.vw, b.vh)}px at 50% ${b.cy}px)`;
  if (!calm.matches) { f.style.clipPath = big; await f.animate([{ clipPath: `circle(0px at 50% ${b.cy}px)` }, { clipPath: big }], { duration: 900, easing: 'cubic-bezier(.5,0,.2,1)' }).finished; }
  $('flood').style.clipPath = f.style.clipPath = 'circle(0 at 50% 50%)';
}
async function work(job, done, stoppable) {
  working = true; const began = performance.now(); target = drawn = 0; part = phase = ''; const go = $('go');
  $('remove').hidden = $('repair').hidden = true; $('sum').innerHTML = ''; pctOdo.put(0); go.disabled = true;
  if (mode !== 'row') enter('row');
  parts('run'); body.add('dark'); go.classList.add('busy'); $('cancel').hidden = !stoppable; cursorTo(cx, cy, 0); stage.style.cursor = 'default'; say('Getting ready');
  flood(true); move($('pct-odo'), [{ transform: 'translateY(60%)', opacity: 0 }, { transform: 'none', opacity: 1 }], S.soft, { delay: 260 });
  raf = requestAnimationFrame(tick); if (stoppable) { Flow.start(); Gallery.rise(); Gallery.set('orbit', { ring: Gallery.items.filter(i => chosen.has(i.id)).map(i => i.id), delay: .15 }); move($('flow'), [{ opacity: 0, transform: 'translateY(60px)' }, { opacity: 1, transform: 'none' }], S.soft, { delay: 420 }); }
  let error = null, result;
  try { result = await job(); } catch (e) { error = String(e?.message || e); }
  if (!error) { target = 1; await wait(1000); if (stoppable) { Gallery.beat(); await wait(650); } }
  if (!error && typeof done === 'function') done = done(result);
  const burst = !error && stoppable; if (burst) { Gallery.set('core'); await wait(760); Gallery.beat(); }
  Gallery.scatter();
  const took = Math.round((performance.now() - began) / 1000);
  cancelAnimationFrame(raf); $('cancel').hidden = true; Flow.stop();
  if (!error && done.ring && chosen.size > 3) { mode = 'ring'; body.remove('row'); body.add('ring'); Gallery.set('ring', { ring: Gallery.items.filter(i => chosen.has(i.id)).map(i => i.id) }); if (!burst) await wait(350); }
  else if (stoppable) { mode = 'row'; body.remove('ring'); body.add('row'); Gallery.set('row'); }
  $('go-label').textContent = ''; body.remove('dark');
  await (burst ? flash() : flood(false));
  go.classList.remove('busy'); if (!error) go.classList.add('done'); stage.style.cursor = ''; working = false;
  if (!error) {
    parts('ring'); $('title').replaceChildren(); $('title').dataset.text = ''; roll($('title'), done.title); $('sub').textContent = ''; retext($('sub'), done.text + (done.ring ? ` Done in ${took < 60 ? took + ' seconds' : Math.floor(took / 60) + ' min ' + took % 60 + ' s'}.` : '')); $('live').textContent = done.title;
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
  simOpen ? waitForSim() : install();
};
async function install() {
  const ids = selection(); let fine = false;
  await work(async () => { await api.apply(ids); fine = true; }, { title: 'Installed', text: 'In the simulator, pick iFly 737-MAX9.', ring: true }, true);
  if (!fine || !news().length) return;
  await wait(1600); showNews();
}
function showNews() { const n = news(); if (n.length && !working && !waiting && !renewing && $('tour').hidden && !$('ask').open) { keep.set('seen', data.version); openTour(false, n); } }
/* the simulator is open: be quiet, and begin when it has really gone */
async function waitForSim() {
  waiting = true; summary();
  for (let clear = 0; waiting && clear < 2;) { await new Promise(r => setTimeout(r, 2000)); clear = await api.simRunning().catch(() => true) ? 0 : clear + 1; }
  if (!waiting) return;
  waiting = false; await scan(false); if (!blocked && !simOpen) install();
}
async function fly() {
  const go = $('go'); go.disabled = true; retext($('go-label'), 'Starting');
  try { await api.startSim(); await wait(1500); api.minimise(); } catch (e) { await ask({ title: 'That didn’t work', body: String(e), yes: 'Close' }); summary(); }
}
$('repair').onclick = () => work(() => api.repair(), r => r.fixed.length
  ? { title: 'Repaired', text: `${r.fixed.length} of ${r.checked.toLocaleString('en')} files ${r.fixed.length === 1 ? 'was' : 'were'} broken and ${r.fixed.length === 1 ? 'has' : 'have'} been made again.`, ring: true }
  : { title: 'All good', text: `Checked ${r.checked.toLocaleString('en')} files and nothing was wrong.`, ring: true }, true);
// back from the simulator: see whether it is still open
addEventListener('focus', async () => { if (data && !working && !waiting && !renewing && !blocked && (simOpen || $('go-label').textContent === 'Starting')) scan(false, true); });
$('cancel').onclick = () => {
  if (waiting) { waiting = false; return summary(); }
  $('cancel').hidden = true; say('Stopping'); api.cancel(); };
$('remove').onclick = async () => {
  if (await ask({ title: 'Remove the MAX 9?', body: 'This takes out the aircraft, its lighting and all its liveries. Your iFly MAX 8 and other add-ons stay as they are.', yes: 'Remove', no: 'Keep it' }))
    work(() => api.remove(), { title: 'Removed', text: 'Your iFly MAX 8 is unchanged.' });
};

/* ---------- questions ---------- */
function ask({ title, body: text, yes, no }) {
  const d = $('ask'); $('ask-title').textContent = title; $('ask-body').textContent = text; $('ask-yes').firstElementChild.textContent = yes; $('ask-no').textContent = no || ''; $('ask-no').hidden = !no;
  cursorTo(cx, cy, 0); d.showModal(); (no ? $('ask-no') : $('ask-yes')).focus();
  move(d, [{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.2,.9,.1,1)' });
  [...d.children].forEach((c, i) => move(c, [{ transform: 'translateY(60px)', opacity: 0 }, { transform: 'none', opacity: 1 }], S.soft, { delay: 110 + i * 60 }));
  return new Promise(done => {
    let over = false;
    const end = async v => { if (over) return; over = true; if (!calm.matches) await d.animate([{}, { transform: 'translateY(100%)' }], { duration: 300, easing: 'cubic-bezier(.6,0,.9,.4)' }).finished; d.close(); done(v); };
    $('ask-yes').onclick = () => end(true); $('ask-no').onclick = () => end(false); d.oncancel = e => { e.preventDefault(); end(!no); };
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
const CUT = { nose: [122, 491, 367, 202], plug1: [444, 502, 103, 163], mid: [502, 322, 631, 476], plug2: [1087, 574, 88, 176], tail: [1129, 346, 656, 409] };
function pieces() {
  const d = document.createElement('div'), pc = (v, t) => (v / t * 100).toFixed(3) + '%', el = {}; d.className = 'cut';
  d.innerHTML = '<img src="img/s-sky.webp" alt="">' + Object.entries(CUT).map(([n, [x, y, w, h]]) => `<div class="piece" data-n="${n}" style="left:${pc(x, 1919)};top:${pc(y, 1079)};width:${pc(w, 1919)};height:${pc(h, 1079)}"><img src="img/s-${n}.webp" alt=""></div>`).join('') + `<b style="left:${pc(452, 1919)};top:${pc(742, 1079)}">+1.68 m</b><b style="left:${pc(1112, 1919)};top:${pc(815, 1079)}">+1.02 m</b>`;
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
const wallOf = (pics, cols) => () => { const d = wall(pics); d.style.gridTemplateColumns = `repeat(${cols}, 1fr)`; return d; };
const ALL = ['N17401', 'PH-CDP', 'TF-ICD', 'N913AK', 'TC-LYA', 'HP-9901CMP', 'N115AM', 'TF-ICB', 'PH-CDQ', 'N17423', 'TC-LYB'];
const wall = (pics = ALL) => { const d = document.createElement('div'); d.className = 'wall'; pics.forEach((r, i) => { const m = photo(r)(); d.append(m); move(m, [{ transform: 'translateY(120px) rotate(6deg) scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], S.soft, { delay: 260 + i * 45 }); }); return d; };
// MAX 8 against MAX 9, from the two flight models and the two bodies. One slab at a time, drawn from zero to true scale.
const VERSUS = [['Length', 39.5, 42.2, 'm'], ['Maximum takeoff weight', 82.2, 88.3, 't'], ['Empty weight, estimated', 45.1, 48.3, 't']];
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
  ['New lights', 'Wing and landing lights are placed for the longer body, and the engine fin casts a shadow.', pair('lights', 'shadow')],
  ['737-9 inside', 'The FMC and tablet use MAX 9 weights. Left-click the speed and altitude knobs to push them.', photo('cockpit')],
  ['Firmer flare', 'Weights, balance and flap lift are the MAX 9’s own. Watch the tail when you rotate.', photo('PH-CDP')],
  ['11 liveries', 'From seven airlines, refitted to the longer body.', () => wall()],
];
// After an update: only what the versions since the last install brought.
const later = (a, b) => { const [x, y] = [a, b].map(v => v.split('.').map(Number)); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const plate = text => () => { const d = document.createElement('div'), b = document.createElement('b'); d.className = 'plate'; b.innerHTML = [...text].map(c => `<i>${esc(c)}</i>`).join(''); d.append(b); [...b.children].forEach((c, i) => move(c, [{ transform: `translateY(${i % 2 ? -140 : 140}%) rotate(${i % 2 ? -20 : 20}deg)` }, { transform: 'none' }], S.bouncy, { delay: 240 + i * 70 })); return d; };
const seen = () => keep.get('seen') || (keep.get('toured') ? '1.0.0' : '');
function news() {
  const had = seen();
  return (data.news || []).filter(n => had && later(n.version, had) && !later(n.version, data.version)).map(n => { const pics = n.items.map(id => Gallery.items.find(g => g.id === id)?.pic).filter(Boolean); return [n.title, n.text, !pics.length ? n.show === 'compare' ? compare : plate(n.show || n.version) : pics.length === 1 ? photo(pics[0]) : wallOf(pics, pics.length < 5 ? 2 : pics.length < 10 ? 3 : 4)]; });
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
function openTour(hold, show = TOUR) {
  pages = show; $('tour-art').classList.remove('move', 'wide');
  $('tour').hidden = false; $('main').inert = true; $('low').style.visibility = document.querySelector('.act').style.visibility = 'hidden'; $('cells').hidden = true; body.add('touring'); body.remove('row', 'grid', 'ring', 'open');
  Gallery.set('stack'); frameTour(); step = -1; $('tour-title').replaceChildren(); $('tour-title').dataset.text = ''; $('tour-art').replaceChildren(); play(!calm.matches);
  if (hold !== true) { slide(0); move($('tour-art').firstElementChild, [{ transform: 'translateY(70%) translateZ(-500px) rotateX(-50deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], S.soft); (keys ? $('tour-next') : $('tour-title')).focus(); }
  return new Promise(r => { tourDone = r; });
}
async function endTour() {
  const t = $('tour'); if (t.hidden || t.dataset.out) return; t.dataset.out = 1; timer?.cancel(); keep.set('toured', '1');
  const el = $('tour-art').lastElementChild; body.remove('touring');
  $('low').style.visibility = document.querySelector('.act').style.visibility = '';
  if (Gallery.items.length && !working) { blocked ? problem() : enter('row'); }
  if (!calm.matches) { $('tour-title').querySelectorAll('i').forEach((c, i) => c.animate([{}, { transform: 'translateY(-110%)' }], { duration: 240, delay: i * 8, easing: 'ease-in', fill: 'both' })); await Promise.all([el?.animate([{}, { transform: 'translateZ(-700px) scale(.8)', opacity: 0 }], { duration: 380, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }).finished, t.animate([{ opacity: 1 }, { opacity: 1, offset: .55 }, { opacity: 0 }], { duration: 380 }).finished]); }
  t.hidden = true; delete t.dataset.out; $('tour-art').replaceChildren(); $('main').inert = false; tourDone?.();
  if (keys) ($('go').disabled ? stage : $('go')).focus();
}
$('tour-open').onclick = () => { if (!working) openTour(); }; $('tour-skip').onclick = endTour; $('tour-next').onclick = () => slide(step + 1); $('tour-play').onclick = () => play(!playing);
addEventListener('keydown', e => { if ($('tour').hidden || $('tour').dataset.out) return; if (e.key === 'Escape') endTour(); if (e.key === 'ArrowRight') slide(step + 1); if (e.key === 'ArrowLeft' && step > 0) slide(step - 1); });

/* ---------- window ---------- */
$('win-min').onclick = () => api.minimise(); $('win-close').onclick = () => api.close();
api.on('progress', onProgress);
api.on('close-asked', async () => { if ($('ask').open || $('cancel').hidden) return; if (await ask({ title: 'Stop installing?', body: 'Nothing in the simulator has changed yet. Finished downloads are kept for next time.', yes: 'Stop', no: 'Keep going' })) api.cancel(); });
addEventListener('contextmenu', e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });

/* ---------- opening: the 8 becomes a 9, and the camera goes through the hole in it ---------- */
async function boot(reveal) {
  const svg = $('boot'), g = svg.firstElementChild, plate = g.firstElementChild, mark = $('boot-mark'), cx0 = innerWidth / 2, cy0 = innerHeight / 2, size = Math.min(3.6, innerHeight / 230);
  drawMark($('mark'), 1);
  const cut = k => { const r = 9 + 2.5 * k, y = 27 + 7 * k; drawMark(mark, k); plate.setAttribute('d', `M-9999 -9999H9999V9999H-9999ZM${50 - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`); };
  const look = (s, f, rot = 0) => g.setAttribute('transform', `translate(${cx0} ${cy0}) rotate(${rot}) scale(${s}) translate(-50 ${-(52 + (34 - 52) * f)})`);
  cut(0); look(size, 0);
  const run = (ms, f) => new Promise(done => { const t0 = performance.now(), s = now => { const t = Math.min(1, (now - t0) / ms); f(t); t < 1 && !skip ? requestAnimationFrame(s) : done(); }; requestAnimationFrame(s); });
  let skip = calm.matches; const hurry = () => { skip = true; }; addEventListener('keydown', hurry, { once: true }); svg.addEventListener('pointerdown', hurry, { once: true });
  if (!skip) {
    const [top, low] = mark.children;
    move(top, [{ transform: 'translateY(-130px)' }, { transform: 'none' }], S.snappy); move(low, [{ transform: 'translateY(130px)' }, { transform: 'none' }], S.snappy, { delay: 60 });
    await run(820, () => {}); await run(S.bouncy.end * 700, t => cut(S.bouncy.at(t * S.bouncy.end * .7))); cut(1);
    let told = false;
    await run(1250, t => { const e = t < .5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2, f = Math.min(1, t * 2.2); look(size * Math.exp(e * Math.log(innerWidth * .85 / 11.5 / size)), f * f * (3 - 2 * f), -14 * Math.sin(Math.PI * e)); if (t > .5 && !told) { told = true; reveal(); } });
    if (!told) reveal();
  } else reveal();
  removeEventListener('keydown', hurry); svg.remove();
}
function chrome() {
  body.remove('booting');
  move(document.querySelector('.bar'), [{ transform: 'translateY(-100%)' }, { transform: 'none' }], S.soft, { delay: 200 });
  for (const b of document.querySelectorAll('.go')) if (b.offsetParent) b.animate([{ scale: 0 }, { scale: 1 }], { duration: S.bouncy.duration, easing: S.bouncy.easing, delay: 330, fill: 'backwards' });
}

/* ---------- start ---------- */
function problem() {
  const bad = data.checks.filter(c => !c.ok && c.id !== 'closed'); if (data.release_error) bad.push({ id: 'net', title: 'The livery list didn’t load', detail: data.release_error });
  const first = bad.find(b => b.blocking) || bad[0], say1 = { max8: /version/i.test(first.detail) && !/not found/i.test(first.detail) ? 'Wrong version' : 'No MAX 8', closed: 'Sim is open', sim: 'No simulator', net: 'No connection' }[first.id] || 'Not ready';
  for (const c of ['grid', 'ring', 'open']) body.remove(c);
  mode = 'row'; Gallery.set('row', { show: null }); parts('bad'); $('title').replaceChildren(); $('title').dataset.text = ''; roll($('title'), say1);
  $('checks').innerHTML = bad.map(c => `<div class="check">${bad.length > 1 ? `<b>${esc(c.title)}.</b> ` : ''}${esc(c.detail)}</div>`).join('');
}
async function scan(again, after) {
  if (again) { $('go').disabled = true; retext($('go-label'), 'Checking'); }
  const first = !data, was = blocked;
  try { data = await api.scan(); } catch (e) { data = { checks: [{ ok: false, blocking: true, title: 'Installer', detail: String(e) }], items: [], free: 0, version: '', installed: false }; }
  blocked = data.checks.some(c => c.id !== 'closed' && c.blocking && !c.ok) || !data.items.length; body.toggle('blocked', blocked);
  if (data.items.length && (first || !chosen.size || after)) { const have = data.items.filter(i => i.state !== 'absent'); if (!after) chosen = new Set((have.length ? have : data.items.filter(i => i.kind === 'aircraft' || Gallery.items.some(g => g.id === i.id))).map(i => i.id)); }
  for (const g of Gallery.items) { const d = data.items.find(i => i.id === g.id); if (d && !g.disk) api.measure([g.id]).then(m => { g.disk = m?.disk || 0; if (mode === 'row' && !working && !blocked && !$('pick').hidden && !body.contains('booting') && g === Gallery.items[Gallery.index]) tell(Gallery.index); }).catch(() => {});
    if (d) Object.assign(g, { state: d.state, credit: d.credit, title: d.title, airline: d.airline, reg: d.reg || '' }); }
  if (!$('tour').hidden || document.body.classList.contains('booting')) { /* shown when the opening or the tour ends */ }
  else if (blocked) problem(); else if (was) enter('row'); else if (after) { /* the result stays on screen */ } else if (working === false && $('title').dataset.text !== undefined && !$('pct-odo').hidden) enter('row');
  await summary();
}
// A newer installer replaces this one and reopens. If that fails, this one simply carries on.
async function renew() {
  const size = await api.newer().catch(() => null); if (!size || working) return;
  renewing = size; summary();
  try { await api.renew(); } catch { renewing = 0; await summary(); }
}
// Pictures ship with the installer, so the wall stands before the release list has been read.
const KNOWN = [['United Airlines', 'N17401'], ['United Airlines', 'N17423'], ['Corendon Dutch Airlines', 'PH-CDP'], ['Corendon Dutch Airlines', 'PH-CDQ'], ['Turkish Airlines', 'TC-LYA'], ['Turkish Airlines', 'TC-LYB'], ['Aeromexico', 'N115AM'], ['Copa Airlines', 'HP-9901CMP'], ['Alaska Airlines', 'N913AK'], ['Icelandair', 'TF-ICB'], ['Icelandair', 'TF-ICD']];
(async () => {
  Gallery.load([...KNOWN.map(([airline, reg]) => ({ id: 'livery-' + reg, kind: 'livery', airline, reg, title: `${airline} ${reg}`, credit: '', pic: reg })), { id: 'lights', kind: 'lights', airline: '', reg: '', title: 'MAX 9 lighting', credit: '', pic: 'lights' }]);
  Gallery.items.forEach(i => chosen.add(i.id));
  $('ruler').innerHTML = Gallery.items.map(i => `<button type="button" aria-label="${esc(i.title)}"><i></i></button>`).join('');
  const tour = !keep.get('toured'), ready = scan(false); renew(); let toured = null;
  if (tour) { toured = openTour(true); await Promise.race([photo('s-sky')().decode?.().catch(() => {}), wait(400)]); }
  await boot(() => {
    chrome();
    if (tour) { slide(0); move($('tour-art').firstElementChild, [{ transform: 'translateZ(-900px) rotateX(25deg)' }, { transform: 'none' }], S.long); $('tour-title').focus(); }
    else if (data && blocked) problem(); else enter('row');
  });
  if (!tour) $('main').inert = false;
  await toured; await ready;
  if (tour && data.version) keep.set('seen', data.version);
  if ($('tour').hidden && mode === 'row' && !blocked && !working) { $('title').dataset.text ||= ''; tell(Gallery.index); } else if (blocked && $('tour').hidden && $('checks').hidden) problem();
  if (!tour && !blocked && !data.items.some(i => i.state === 'outdated')) { await wait(900); showNews(); }
})();
