'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const gb = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB';
const keep = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

let data = null, chosen = new Set(), working = false, query = '', focusId = null;
let keys = false;                                            // was the keyboard used last?
addEventListener('keydown', () => { keys = true; }, true); addEventListener('pointerdown', () => { keys = false; }, true);
const items = kind => data.items.filter(i => i.kind === kind);

/* ---------- theme: white unless asked otherwise ---------- */
function theme() {
  const dark = keep.get('theme') === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('theme').classList.toggle('on', dark);
  $('theme').setAttribute('aria-label', dark ? 'Switch to white' : 'Switch to black');
}
$('theme').onclick = () => { keep.set('theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); theme(); };
theme();

/* ---------- opening: the 8 becomes a 9, and the black screen shrinks into the button in the corner ---------- */
async function boot(corner) {
  const b = $('boot'), big = $('boot-mark'), small = $('mark'), bg = $('boot-bg');
  drawMark(small, 1); drawMark(big, 0);
  let skip = calm.matches;
  const hurry = () => { skip = true; b.getAnimations({ subtree: true }).forEach(a => a.finish()); };
  addEventListener('keydown', hurry, { once: true }); b.addEventListener('pointerdown', hurry, { once: true });
  if (!skip) {
    const [top, low] = big.children;
    move(top, [{ transform: 'translateY(-160px)', opacity: 0 }, { transform: 'none', opacity: 1 }], S.snappy);
    await move(low, [{ transform: 'translateY(160px)', opacity: 0 }, { transform: 'none', opacity: 1 }], S.snappy, { delay: 70 });
    if (!skip) await wait(260);
    if (!skip) await morphMark(big, S.bouncy);
    if (!skip) await wait(120);
  }
  drawMark(big, 1);
  if (!skip) {
    const to = small.getBoundingClientRect(), from = big.getBoundingClientRect(), c = corner.getBoundingClientRect();
    const o = { duration: 720, easing: 'cubic-bezier(.7,0,.12,1)', fill: 'forwards' };
    big.animate([{ transform: 'none' }, { transform: `translate(${to.left + to.width / 2 - from.left - from.width / 2}px,${to.top + to.height / 2 - from.top - from.height / 2}px) scale(${to.width / from.width})` }], o);
    await bg.animate([{ clipPath: 'inset(0)' }, { clipPath: `inset(${c.top}px ${innerWidth - c.right}px ${innerHeight - c.bottom}px ${c.left}px)` }], o).finished;
  }
  removeEventListener('keydown', hurry);
  document.body.classList.remove('booting');
  b.remove();
}

/* ---------- picture: the next one slides over the last, always in full ---------- */
let shown = '';
function slideIn(box, el, dir = 1) {
  const old = [...box.children];
  box.append(el);
  return (calm.matches ? Promise.resolve() : el.animate([{ clipPath: dir > 0 ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)' }, { clipPath: 'inset(0)' }], { duration: 420, easing: 'cubic-bezier(.6,0,.1,1)' }).finished).then(() => old.forEach(o => o.remove()));
}
function show(src, title, sub) {
  retext($('cap-title'), title); retext($('cap-sub'), sub);
  if (src === shown) return;
  const first = !shown;
  shown = src;
  const img = new Image();
  img.alt = ''; img.src = `img/${src}.webp`;
  img.decode().catch(() => {}).then(() => { if (shown === src) first ? $('photo').append(img) : slideIn($('photo'), img); });
}
function showItem(i) {
  if (!i) return;
  focusId = i.id;
  if (i.kind === 'livery') show(i.reg, i.airline, `${i.reg}, painted by ${i.credit}`);
  else if (i.kind === 'lights') show('lights', 'Lighting', `By ${i.credit}`);
  else show('PH-CDP', '737 MAX 9', 'Built on this PC from your iFly 737 MAX 8');
}

/* ---------- checks and list: grey shapes hand over to the real text in the same places ---------- */
function bones() {
  $('checks').setAttribute('aria-busy', 'true');
  $('checks').innerHTML = '<div class="check"><div class="bone" style="width:42%;margin:4px 0 9px"></div><div class="bone" style="width:74%"></div></div>';
  $('list').innerHTML = Array.from({ length: 12 }, (_, i) => `<li><div class="row empty"><div class="bone" style="width:${[70, 55, 62, 80, 66, 48][i % 6]}%"></div><div class="bone" style="width:56px"></div><div class="bone" style="height:26px"></div></div></li>`).join('');
}
function checks() {
  const bad = data.checks.filter(c => !c.ok), v = data.checks.find(c => c.id === 'max8');
  if (data.release_error) bad.push({ title: 'The livery list didn’t load', detail: data.release_error });
  $('checks').setAttribute('aria-busy', 'false');
  $('checks').innerHTML = bad.length ? bad.map(c => `<div class="check bad"><b>${esc(c.title)}</b><span>${esc(c.detail)}</span></div>`).join('')
    : `<div class="check"><b>Ready</b><span>iFly 737 MAX 8 found, ${esc((v?.detail || '').toLowerCase())}</span></div>`;
  [...$('checks').children].forEach((r, i) => move(r, [{ opacity: 0, filter: 'blur(4px)' }, { opacity: 1, filter: 'blur(0)' }], S.soft, { delay: i * 60 }));
}
function list(enter) {
  const q = query.trim().toLowerCase(), all = data.items.filter(i => i.kind !== 'aircraft' && (!q || (i.title + ' ' + i.credit).toLowerCase().includes(q)));
  $('list').innerHTML = all.length ? all.map(i => `<li><button class="row" type="button" role="switch" aria-checked="${chosen.has(i.id)}" data-id="${esc(i.id)}"><b>${esc(i.kind === 'lights' ? 'Lighting' : i.airline)}</b><span class="reg">${esc(i.reg || '')}</span><span class="sw"><i></i></span></button></li>`).join('')
    : data.items.length ? `<li class="none">Nothing matches “${esc(query.trim())}”. Try an airline or a registration.</li>` : '';
  if (enter) [...$('list').children].forEach((r, i) => move(r, [{ opacity: 0, filter: 'blur(4px)' }, { opacity: 1, filter: 'blur(0)' }], S.soft, { delay: i * 18 }));
  count();
}
function count() {
  const l = items('livery'), n = l.filter(i => chosen.has(i.id)).length;
  $('pick-count').textContent = `${n} of ${l.length} liveries`;
  $('pick-toggle').textContent = n === l.length ? 'Clear all' : 'Select all';
}
function knob(row, on) {
  const b = on ? 20 : 0;
  move(row.querySelector('.sw i'), [{ transform: `translateX(${on ? 0 : 12}px)`, width: '28px' }, { transform: `translateX(${b}px) scale(.78,1.16)`, width: '20px', offset: .5 }, { transform: `translateX(${b}px)`, width: '20px' }], { duration: 400, easing: 'cubic-bezier(.3,0,.2,1)' });
  move(row.querySelector('.sw'), [{ transform: 'none' }, { transform: `translateX(${on ? 2 : -2}px) scale(1.06,.93)`, offset: .45 }, { transform: 'none' }], { duration: 400, easing: 'ease-out' });
}
$('list').addEventListener('pointerdown', e => {
  const r = e.target.closest('[role=switch]');
  if (!r || calm.matches) return;
  const on = r.getAttribute('aria-checked') === 'true';
  const a = r.querySelector('.sw i').animate([{}, { width: '28px', transform: `translateX(${on ? 12 : 0}px)` }], { duration: 130, easing: 'ease-out', fill: 'forwards' });
  addEventListener('pointerup', () => a.cancel(), { once: true }); addEventListener('pointercancel', () => a.cancel(), { once: true });
});
$('list').onclick = e => {
  const r = e.target.closest('[role=switch]');
  if (!r) return;
  const id = r.dataset.id, on = !chosen.has(id);
  on ? chosen.add(id) : chosen.delete(id);
  r.setAttribute('aria-checked', on); knob(r, on); count(); summary();
  showItem(data.items.find(i => i.id === id));
};
let hover;
const peek = e => { const r = e.target.closest?.('.row'); clearTimeout(hover); if (!r || r.dataset.id === focusId || working) return; hover = setTimeout(() => { if (!working) showItem(data.items.find(i => i.id === r.dataset.id)); }, 140); };
$('list').addEventListener('pointerover', peek); $('list').addEventListener('focusin', peek); $('list').addEventListener('pointerleave', () => clearTimeout(hover));
$('list').onkeydown = e => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const all = [...$('list').querySelectorAll('button')], n = all[all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1)];
  if (n) { e.preventDefault(); n.focus(); }
};
$('pick-toggle').onclick = () => {
  const l = items('livery'), on = !l.every(i => chosen.has(i.id));
  l.forEach(i => on ? chosen.add(i.id) : chosen.delete(i.id));
  $('list').querySelectorAll('[role=switch]').forEach((r, i) => {
    if ((r.getAttribute('aria-checked') === 'true') !== chosen.has(r.dataset.id)) setTimeout(() => { const now = chosen.has(r.dataset.id); r.setAttribute('aria-checked', now); knob(r, now); }, calm.matches ? 0 : i * 22);
  });
  count(); summary();
};

/* ---------- search grows out of its icon ---------- */
function search(open) {
  const s = $('search');
  if (s.classList.contains('open') === open) return;
  const w = $('pick-head').clientWidth;
  s.classList.toggle('open', open); $('search-open').classList.toggle('on', open);
  $('search-open').setAttribute('aria-expanded', open); $('search-open').setAttribute('aria-label', open ? 'Close search' : 'Search liveries');
  s.style.width = open ? '100%' : '';
  move(s, [{ width: (open ? 44 : w) + 'px' }, { width: (open ? w : 44) + 'px' }], S.snappy);
  $('search-in').tabIndex = open ? 0 : -1;
  if (open) $('search-in').focus(); else { $('search-in').value = query = ''; list(); $('search-open').focus(); }
}
$('search-open').onclick = () => search(!$('search').classList.contains('open'));
$('search-in').oninput = e => { query = e.target.value; list(); };
$('search-in').onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); search(false); } };

/* ---------- what will happen, in one line and one button ---------- */
const selection = () => data.items.filter(i => i.kind === 'aircraft' || chosen.has(i.id)).map(i => i.id);
let sumRun = 0;
async function summary() {
  if (!data || working) return;
  const run = ++sumRun, sel = new Set(selection()), blocked = data.checks.some(c => c.blocking && !c.ok) || !data.items.length;
  const add = data.items.filter(i => sel.has(i.id) && i.state !== 'current'), drop = data.items.filter(i => !sel.has(i.id) && i.state !== 'absent');
  const size = add.length ? await api.measure(add.map(i => i.id)) : { download: 0, disk: 0 };
  if (run !== sumRun || working) return;
  const go = $('go');
  go.classList.remove('done');
  $('remove').hidden = !data.installed || data.checks.some(c => c.id !== 'max8' && c.blocking && !c.ok);
  go.dataset.act = 'apply'; go.disabled = false;
  const need = size.disk + size.download + 1e9;
  let label, text;
  if (blocked) {
    label = 'Check again'; go.dataset.act = 'scan'; text = '';
  } else if (add.length && need > data.free) {
    label = 'Not enough space'; go.disabled = true; text = `<b>${gb(need)} needed, ${gb(data.free)} free.</b>\nTurn off some liveries.`;
  } else if (!add.length && !drop.length) {
    label = 'Up to date'; go.disabled = true; text = `<b>Version ${esc(data.version)} is installed.</b>\nIt’s in the aircraft list as iFly 737-MAX9.`;
  } else {
    label = !data.installed ? 'Install' : add.some(i => i.state === 'outdated') ? 'Update' : 'Apply changes';
    const bits = [];
    if (size.download) bits.push(`${gb(size.download)} to download`);
    if (size.disk) bits.push(`${gb(size.disk)} on disk`);
    if (drop.length) bits.push(`removes ${drop.length === 1 ? drop[0].title : drop.length + ' items'}`);
    const n = add.filter(i => i.kind === 'livery').length, p = [];
    if (add.some(i => i.kind === 'aircraft')) p.push('Aircraft');
    if (add.some(i => i.kind === 'lights')) p.push('lighting');
    if (n) p.push(n === 1 ? '1 livery' : n + ' liveries');
    const t = p.length > 1 ? p.slice(0, -1).join(', ') + ' and ' + p.at(-1) : p[0] || 'Nothing to add';
    text = `<b>${t[0].toUpperCase() + t.slice(1)}</b>\n${bits.join(', ')}`;
  }
  $('sum').innerHTML = text; retext($('go-label'), label);
}

/* ---------- button to progress: the corner button stretches along the bottom edge and fills ---------- */
let target = 0, drawn = 0, raf = 0, part = '', phase = '';
const PHASE = { download: 'Downloading', check: 'Checking files for', build: 'Building', remove: 'Removing' };
const lines = document.querySelectorAll('[data-line]'), pcts = [$('pct'), document.querySelector('[data-pct]')];
const say = t => { lines.forEach(l => { l.textContent = t; }); $('live').textContent = t; };
function tick() {
  drawn = calm.matches ? target : drawn + (target - drawn) * .09;
  $('go').style.setProperty('--p', (drawn * 100).toFixed(2) + '%');
  pcts.forEach(p => { p.textContent = Math.floor(drawn * 100 + .2) + '%'; });
  raf = requestAnimationFrame(tick);
}
function onProgress(p) {
  if (!working) return;
  target = p.fraction;
  if (p.component === part && p.phase === phase) return;
  part = p.component; phase = p.phase;
  const i = data.items.find(x => x.id === p.component);
  if (i) showItem(i);
  say(p.phase === 'place' ? 'Moving into place' : p.phase === 'done' ? 'Finishing' : `${PHASE[p.phase] || 'Working on'} ${i ? i.title : 'the MAX 9'}`);
  if (p.phase === 'place' || p.phase === 'done') { $('cancel').hidden = true; if ($('ask').open) $('ask-no').click(); }
}
function stretch(change, s) {
  const g = $('go'), at = () => ({ width: g.offsetWidth + 'px', right: getComputedStyle(g).right }), a = at();
  change();
  return move(g, [a, at()], s);
}
async function work(job, doneLabel, doneText, stoppable) {
  const go = $('go'), body = document.body.classList;
  working = true; target = drawn = 0; part = phase = '';
  $('remove').hidden = true; $('side').inert = true; clearTimeout(hover);
  say('Getting ready');
  stretch(() => { body.add('working'); body.toggle('still', !stoppable); go.classList.add('busy'); go.disabled = true; }, S.soft);
  $('cancel').hidden = !stoppable;
  raf = requestAnimationFrame(tick);
  let error = null;
  try { await job(); } catch (e) { error = String(e?.message || e); }
  if (!error) { target = 1; await wait(650); }
  cancelAnimationFrame(raf);
  $('cancel').hidden = true; $('go-label').textContent = '';
  stretch(() => { body.remove('working', 'still'); go.classList.remove('busy'); if (!error) go.classList.add('done'); }, S.snappy);
  working = false; $('side').inert = false; go.style.removeProperty('--p');
  if (!error) {
    $('sum').innerHTML = doneText; $('live').textContent = doneLabel;
    go.querySelector('.tick').animate([{ opacity: 1, strokeDashoffset: 22 }, { opacity: 1, strokeDashoffset: 0, offset: .28 }, { opacity: 1, strokeDashoffset: 0, offset: .88 }, { opacity: 0, strokeDashoffset: 0 }], { duration: calm.matches ? 600 : 1700, easing: 'ease-out' });
    await wait(1600);
  }
  await scan(false);
  if (error && error !== 'Cancelled') {
    const [a, ...b] = error.split('\n');
    await ask({ title: 'That didn’t work', body: a + (b.length ? `\n\n${b.join('\n')}` : ''), yes: 'Close' });
  } else if (!error) $('sum').innerHTML = doneText;
}
$('go').onclick = () => {
  if ($('go').dataset.act === 'scan') return scan(true);
  const ids = selection();
  work(() => api.apply(ids), 'Installed', '<b>The MAX 9 is installed.</b>\nIt’s in the aircraft list as iFly 737-MAX9.', true);
};
$('cancel').onclick = () => { $('cancel').hidden = true; say('Stopping'); api.cancel(); };
$('remove').onclick = async () => {
  if (await ask({ title: 'Remove the MAX 9?', body: 'This takes out the aircraft, its lighting and all its liveries. Your iFly MAX 8 and other add-ons stay as they are.', yes: 'Remove', no: 'Keep it' }))
    work(() => api.remove(), 'Removed', '<b>The MAX 9 is removed.</b>\nYour iFly MAX 8 is unchanged.');
};

/* ---------- questions ---------- */
function ask({ title, body, yes, no }) {
  const d = $('ask');
  $('ask-title').textContent = title; $('ask-body').textContent = body;
  $('ask-yes').firstElementChild.textContent = yes; $('ask-no').textContent = no || ''; $('ask-no').hidden = !no;
  d.showModal();
  (no ? $('ask-no') : $('ask-yes')).focus();
  move(d, [{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], S.snappy);
  return new Promise(done => {
    const end = v => { d.close(); done(v); };
    $('ask-yes').onclick = () => end(true); $('ask-no').onclick = () => end(false);
    d.oncancel = e => { e.preventDefault(); end(!no); };
  });
}

/* ---------- tour ---------- */
const photo = src => () => { const i = new Image(); i.src = `img/${src}.webp`; i.alt = ''; return i; };
const pair = (a, b) => () => {
  const d = document.createElement('div'), x = photo(a)(), y = photo(b)();
  for (const i of [x, y]) i.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  d.append(x, y);
  y.animate([{ clipPath: 'inset(0 0 0 100%)' }, { clipPath: 'inset(0)' }], { duration: calm.matches ? 1 : 700, delay: 3300, fill: 'both', easing: 'cubic-bezier(.6,0,.1,1)' });
  return d;
};
// The real aircraft, cut at the two joints: it comes apart, the new sections drop in, and it closes up.
// Places are in pixels of the original 1919 x 1079 picture.
const CUT = { nose: [122, 491, 367, 202], plug1: [444, 502, 103, 163], mid: [502, 322, 631, 476], plug2: [1087, 574, 88, 176], tail: [1129, 346, 656, 409] };
function pieces() {
  const d = document.createElement('div'), pc = (v, t) => (v / t * 100).toFixed(3) + '%', el = {};
  d.className = 'cut';
  d.innerHTML = '<img src="img/s-sky.webp" alt="">' + Object.entries(CUT).map(([n, [x, y, w, h]]) =>
    `<div class="piece" data-n="${n}" style="left:${pc(x, 1919)};top:${pc(y, 1079)};width:${pc(w, 1919)};height:${pc(h, 1079)}"><img src="img/s-${n}.webp" alt=""></div>`).join('')
    + `<b style="left:${pc(452, 1919)};top:${pc(742, 1079)}">+1.68 m</b><b style="left:${pc(1112, 1919)};top:${pc(815, 1079)}">+1.02 m</b>`;
  d.querySelectorAll('.piece').forEach(p => { el[p.dataset.n] = p; });
  if (calm.matches) return d;
  const to = (x, y) => `translate(${(x / 19.19).toFixed(3)}cqw,${(y / 19.19).toFixed(3)}cqw)`, away = { nose: [-60, -7], plug1: [-24, -150], plug2: [36, -150], tail: [78, 9] };
  const OPEN = 700, SHUT = 2500, END = 5000;
  for (const [n, [x, y]] of Object.entries(away)) {
    const plug = n.startsWith('plug'), sp = plug ? S.soft : S.snappy, shut = SHUT + (n === 'plug2' ? 130 : plug ? 0 : 420), out = to(x, y);
    el[n].animate([
      { transform: 'none', offset: 0, easing: 'linear' }, { transform: 'none', offset: OPEN / END, easing: 'cubic-bezier(.6,0,.15,1)' },
      { transform: out, offset: (OPEN + 900) / END, easing: 'linear' }, { transform: out, offset: shut / END, easing: sp.easing },
      { transform: 'none', offset: (shut + sp.duration) / END }, { transform: 'none', offset: 1 }], { duration: END });
  }
  d.querySelectorAll('b').forEach((b, i) => b.animate([{ opacity: 0, transform: 'translate(-50%,12px)' }, { opacity: 1, transform: 'translate(-50%,0)' }], { duration: S.snappy.duration, easing: S.snappy.easing, delay: SHUT + 620 + i * 110, fill: 'backwards' }));
  return d;
}
const wall = () => {
  const d = document.createElement('div'); d.className = 'wall';
  ['N17401', 'PH-CDP', 'TF-ICD', 'N913AK', 'TC-LYA', 'HP-9901CMP', 'N115AM', 'TF-ICB', 'PH-CDQ', 'N17423', 'TC-LYB'].forEach(r => d.append(photo(r)()));
  return d;
};
const TOUR = [
  ['2.7 metres longer', 'One new section ahead of the wing and one behind it, outside and in.', pieces],
  ['178 seats', 'The extra rows, windows and bins line up with the rest of the cabin, and the cabin lights run its full length.', pair('cabin', 'cabin-blue')],
  ['Engines that move', 'They sway on their mounts with bumps and touchdowns. You can see it from outside and from a window seat.', photo('wobble')],
  ['Refitted lights', 'Wing and landing lights are placed for the longer body, and the engine fin casts a shadow.', pair('lights', 'shadow')],
  ['Set up as a 737-9', 'The FMC and tablet use MAX 9 weights. Left-click the speed and altitude knobs to push them.', photo('cockpit')],
  ['Its own flight model', 'Weights, balance and flap lift give MAX 9 approach speeds and a firmer flare. Watch the tail when you rotate.', photo('PH-CDP')],
  ['11 liveries', 'From seven airlines, refitted to the longer body with their painters’ permission.', wall],
];
let step = -1, playing = true, timer = null, tourDone = null;
$('dots').innerHTML = TOUR.map((t, i) => `<button type="button" aria-label="${i + 1} of ${TOUR.length}: ${esc(t[0])}"><i></i></button>`).join('');
function slide(n) {
  if (n >= TOUR.length) return endTour();
  const dir = n >= step ? 1 : -1, first = step < 0, [title, body, make] = TOUR[n];
  step = n; timer?.cancel();
  if (first) $('tour-art').replaceChildren(make()); else slideIn($('tour-art'), make(), dir);
  retext($('tour-title'), title); retext($('tour-body'), body);
  [...$('dots').children].forEach((d, i) => { d.classList.toggle('seen', i < n); d.toggleAttribute('aria-current', i === n); });
  retext($('tour-next').firstElementChild, n === TOUR.length - 1 ? 'Continue' : 'Next');
  timer = $('dots').children[n].firstElementChild.animate([{ transform: 'translateX(-101%)' }, { transform: 'none' }], { duration: 7500, pseudoElement: '::after', fill: 'forwards' });
  timer.onfinish = () => { if (step < TOUR.length - 1) slide(step + 1); };
  if (!playing) timer.pause();
}
function play(on) {
  playing = on; $('tour-play').classList.toggle('on', !on); $('tour-play').setAttribute('aria-label', on ? 'Pause' : 'Play');
  if (timer && timer.playState !== 'finished') on ? timer.play() : timer.pause();
}
function openTour(hold) {
  $('tour').hidden = false; $('main').inert = true; step = -1;
  play(!calm.matches); slide(0);
  if (hold === true) timer.pause();
  else move($('tour'), [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0)' }], { duration: 420, easing: 'cubic-bezier(.6,0,.1,1)' });
  keys ? $('tour-next').focus() : $('tour-title').focus();
  return new Promise(r => { tourDone = r; });
}
async function endTour() {
  const t = $('tour');
  if (t.hidden || t.dataset.out) return;
  t.dataset.out = 1; timer?.cancel(); keep.set('toured', '1');
  $('main').inert = false;
  if (!calm.matches) await t.animate([{ clipPath: 'inset(0)' }, { clipPath: 'inset(0 0 100% 0)' }], { duration: 420, easing: 'cubic-bezier(.6,0,.1,1)' }).finished;
  t.hidden = true; delete t.dataset.out; $('tour-art').innerHTML = '';
  tourDone?.();
  if (keys) ($('go').disabled ? $('tour-open') : $('go')).focus();
}
$('tour-open').onclick = openTour; $('tour-skip').onclick = endTour; $('tour-next').onclick = () => slide(step + 1);
$('tour-play').onclick = () => play(!playing);
$('dots').onclick = e => { const b = e.target.closest('button'); if (b) slide([...$('dots').children].indexOf(b)); };
$('tour').onkeydown = e => {
  if (e.key === 'Escape') endTour();
  if (e.key === 'ArrowRight') slide(step + 1);
  if (e.key === 'ArrowLeft' && step) slide(step - 1);
};

/* ---------- window ---------- */
$('win-min').onclick = () => api.minimise();
$('win-close').onclick = () => api.close();
api.on('progress', onProgress);
api.on('close-asked', async () => {
  if ($('ask').open || $('cancel').hidden) return;           // the last moments can't be interrupted, and are over in seconds
  if (await ask({ title: 'Stop installing?', body: 'Nothing in the simulator has changed yet. Finished downloads are kept for next time.', yes: 'Stop', no: 'Keep going' })) api.cancel();
});
addEventListener('contextmenu', e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });

/* ---------- start ---------- */
async function scan(shapes) {
  if (shapes) { bones(); $('go').disabled = true; retext($('go-label'), 'Checking'); }
  const first = !data;
  try { data = await api.scan(); } catch (e) { data = { checks: [{ ok: false, blocking: true, title: 'Installer', detail: String(e) }], items: [], free: 0, version: '', installed: false }; }
  if (data.items.length && (first || !chosen.size)) {
    const have = data.items.filter(i => i.state !== 'absent');
    chosen = new Set((have.length ? have : data.items).map(i => i.id));
  }
  checks(); list(first || shapes);
  $('pick-head').style.visibility = data.items.length ? '' : 'hidden';
  await summary();
}
(async () => {
  const tour = !keep.get('toured');
  showItem({ id: 'aircraft', kind: 'aircraft' });
  bones();
  const ready = scan(false);
  const toured = tour ? openTour(true) : null;                // already in place behind the black screen
  if (!tour) await Promise.race([ready, wait(1500)]);
  await boot($(tour ? 'tour-next' : 'go'));
  if (tour) { if (step === 0) slide(0); await toured; } else $('main').inert = false;
  await ready;
})();
