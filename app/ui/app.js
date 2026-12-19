'use strict';
const $ = id => document.getElementById(id);
const icon = n => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const gb = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB';
const keep = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

let data = null, mode = 'all', chosen = new Set(), working = false, query = '', focusId = null;
let keys = false;                                            // was the keyboard used last?
addEventListener('keydown', () => { keys = true; }, true); addEventListener('pointerdown', () => { keys = false; }, true);
const items = kind => data.items.filter(i => i.kind === kind);

/* ---------- theme ---------- */
const sysDark = matchMedia('(prefers-color-scheme: dark)');
let dim = false;                                             // night pictures in the tour turn the lights down
function theme() {
  const dark = dim || (keep.get('theme') || (sysDark.matches ? 'dark' : 'light')) === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('theme').classList.toggle('on', dark);
  $('theme').setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
}
sysDark.addEventListener('change', theme);
$('theme').onclick = () => { keep.set('theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); theme(); };
theme();

/* ---------- colour: the app takes on the livery you look at ---------- */
const INK = { UAL: ['#0a5cad', '#39a0dc'], COR: ['#c8141e', '#f08a1c'], THY: ['#c4101c', '#e2495a'], AMX: ['#12408f', '#d32a45'], CMP: ['#0f529c', '#b58a3c'], ASA: ['#0b5a86', '#18a8a0'], ICB: ['#0b6e6e', '#1f9ed1'], ICD: ['#2a2a96', '#d92682'], night: ['#8f4a0c', '#d9541e'] };
const OF = { N17401: 'UAL', N17423: 'UAL', 'PH-CDQ': 'COR', 'TC-LYA': 'THY', 'TC-LYB': 'THY', N115AM: 'AMX', 'HP-9901CMP': 'CMP', N913AK: 'ASA', 'TF-ICB': 'ICB', 'TF-ICD': 'ICD', lights: 'night', cockpit: 'night' };
function mood(src, brand) {
  const c = !brand && INK[OF[src] || (src === 'PH-CDP' ? 'COR' : '')], st = document.documentElement.style;
  if (c) { st.setProperty('--a', c[0]); st.setProperty('--b', c[1]); } else { st.removeProperty('--a'); st.removeProperty('--b'); }
  document.documentElement.classList.toggle('night', !!c && c === INK.night);
  const i = new Image(), box = $('ambient'), old = [...box.children];
  i.alt = ''; i.src = `img/${src}-s.webp`; box.append(i);
  (calm.matches ? Promise.resolve() : i.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease-out' }).finished).then(() => old.forEach(o => o.remove()));
}

/* ---------- opening: an 8 becomes a 9, then the mark flies to its place ---------- */
async function boot() {
  $('boot-word').firstElementChild.innerHTML = [...'737 MAX'].map(l => l === ' ' ? ' ' : `<i>${l}</i>`).join('');
  const b = $('boot'), big = $('boot-mark'), small = $('mark');
  drawMark(small, 1); drawMark(big, 0);
  let skip = false;
  const hurry = () => { skip = true; b.getAnimations({ subtree: true }).forEach(a => a.finish()); };
  addEventListener('keydown', hurry, { once: true }); b.addEventListener('pointerdown', hurry, { once: true });
  const pause = async ms => { if (!skip) await wait(ms); };
  if (!calm.matches) {
    move(big, [{ transform: 'scale(.3) rotate(-25deg)', opacity: 0, filter: 'blur(14px)' }, { transform: 'none', opacity: 1, filter: 'blur(0)' }], S.bouncy);
    for (const [i, s] of [big.querySelector('.c'), big.querySelector('.t')].entries()) {
      const n = s.getTotalLength() + 1;
      s.animate([{ strokeDasharray: n, strokeDashoffset: n }, { strokeDasharray: n, strokeDashoffset: 0 }], { duration: 520, delay: 160 + i * 230, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'backwards' });
    }
    [...$('boot-word').querySelectorAll('i')].forEach((l, i) => move(l, [{ opacity: 0, transform: 'translateY(26px) scale(.8)', filter: 'blur(9px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], S.soft, { delay: 380 + i * 38 }));
    move($('boot-num'), [{ opacity: 0, transform: 'translateY(26px) scale(.8)', filter: 'blur(9px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], S.soft, { delay: 640 });
    await pause(1150);
    const m = skip ? drawMark(big, 1) : morphMark(big, S.bouncy);
    const num = $('boot-num');
    if (!skip) await num.animate([{ transform: 'none', opacity: 1, filter: 'blur(0)' }, { transform: 'translateY(-60%)', opacity: 0, filter: 'blur(6px)' }], { duration: 130, easing: 'ease-in' }).finished;
    num.textContent = '9';
    if (!skip) {
      move(num, [{ transform: 'translateY(70%)', opacity: 0 }, { transform: 'none', opacity: 1 }], S.bouncy);
      $('boot-word').animate([{ fontStretch: '75%' }, { fontStretch: '100%' }], { duration: S.long.duration, easing: S.long.easing, fill: 'forwards' });
      $('boot-ring').animate([{ transform: 'scale(.6)', opacity: .9 }, { transform: 'scale(2.6)', opacity: 0 }], { duration: 900, easing: 'cubic-bezier(.1,.7,.2,1)' });
    }
    await m; await pause(150);
    drawMark(big, 1);
    const from = big.getBoundingClientRect(), to = small.getBoundingClientRect();
    if (!skip) {
      const k = to.width / from.width;
      for (const id of ['boot-word']) $(id).animate([{ opacity: 1 }, { opacity: 0, translate: '0 10px' }], { duration: 180, fill: 'forwards' });
      $('boot-bg').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, fill: 'forwards' });
      await big.animate([{ transform: 'none' }, { transform: `translate(${to.left + to.width / 2 - from.left - from.width / 2}px,${to.top + to.height / 2 - from.top - from.height / 2}px) scale(${k})` }], { duration: 560, easing: 'cubic-bezier(.5,0,.1,1)', fill: 'forwards' }).finished;
    }
  }
  removeEventListener('keydown', hurry);
  document.body.classList.remove('booting');
  b.remove();
  $('main').inert = false;
}

/* ---------- picture ---------- */
let shown = '';
function show(src, title, sub, brand) {
  retext($('cap-title'), title); retext($('cap-sub'), sub);
  if (src === shown) return;
  shown = src; mood(src, brand);
  for (const b of $('strip').children) b.toggleAttribute('aria-current', b.dataset.src === src && !brand);
  const img = new Image();
  img.alt = ''; img.src = `img/${src}.webp`;
  img.decode().catch(() => {}).then(() => {
    if (shown !== src) return;
    const old = [...$('shots').children];
    $('shots').append(img);
    move(img, [{ opacity: 0, transform: 'scale(1.05)', filter: 'blur(10px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], S.long).then(() => old.forEach(o => o.remove()));
  });
}
function showItem(i) {
  if (!i) return;
  focusId = i.id;
  if (i.kind === 'livery') show(i.reg, i.airline, `${i.reg}, painted by ${i.credit}`);
  else if (i.kind === 'lights') show('lights', i.title, `By ${i.credit}`);
  else show('PH-CDP', '737 MAX 9', 'Built on this PC from your iFly 737 MAX 8', true);
}

/* a strip of every livery that swells under the pointer */
function strip() {
  $('strip').innerHTML = items('livery').map(i => `<button type="button" data-id="${esc(i.id)}" data-src="${esc(i.reg)}" aria-label="${esc(i.title)}" title="${esc(i.title)}"><img src="img/${esc(i.reg)}-s.webp" alt=""></button>`).join('');
  for (const b of $('strip').children) b.toggleAttribute('aria-current', b.dataset.src === shown && focusId !== 'aircraft');
  [...$('strip').children].forEach((b, i) => move(b, [{ opacity: 0, transform: 'translateY(22px) scale(.7)' }, { opacity: 1, transform: 'none' }], S.bouncy, { delay: 120 + i * 30 }));
}
$('strip').onclick = e => { const b = e.target.closest('button'); if (b && !working) showItem(data.items.find(i => i.id === b.dataset.id)); };
$('strip').onpointermove = e => { if (calm.matches || e.pointerType === 'touch') return; for (const b of $('strip').children) { const r = b.getBoundingClientRect(), d = Math.abs(e.clientX - r.left - r.width / 2); b.style.setProperty('--k', (Math.max(0, 1 - d / 110) ** 1.5).toFixed(3)); } };
$('strip').onpointerleave = () => { for (const b of $('strip').children) b.style.removeProperty('--k'); };
/* the picture leans toward the pointer */
$('stage').onpointermove = e => { if (calm.matches || working) return; const r = $('photo').getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; if (Math.abs(x) > .5 || Math.abs(y) > .5) return $('stage').onpointerleave(); const st = $('photo').style; st.setProperty('--rx', (-y * 5).toFixed(2) + 'deg'); st.setProperty('--ry', (x * 6).toFixed(2) + 'deg'); st.setProperty('--gx', (x * 100 + 50).toFixed(0) + '%'); st.setProperty('--gy', (y * 100 + 50).toFixed(0) + '%'); st.setProperty('--g', 1); };
$('stage').onpointerleave = () => { for (const p of ['--rx', '--ry', '--g']) $('photo').style.removeProperty(p); };

/* ---------- checks: the grey shapes hand over to real rows in the same boxes ---------- */
function bones() {
  $('checks').setAttribute('aria-busy', 'true');
  $('checks').innerHTML = Array(3).fill('<div class="check"><div class="bone round"></div><div><div class="bone l1"></div><div class="bone l2"></div></div></div>').join('');
}
function checks() {
  const box = $('checks'), old = [...box.children];
  box.setAttribute('aria-busy', 'false');
  const list = [...data.checks];
  if (data.release_error) list.push({ ok: false, title: 'Livery list', detail: data.release_error });
  flip([$('segment')], () => {
    box.innerHTML = list.map(c => `<div class="check${c.ok ? '' : ' bad'}"><div class="badge">${icon(c.ok ? 'check' : 'warn')}</div><div><b>${esc(c.title)}</b><span title="${esc(c.detail)}">${esc(c.detail)}</span></div></div>`).join('');
  });
  [...box.children].forEach((row, i) => {
    move(row, [{ opacity: 0, filter: 'blur(6px)' }, { opacity: 1, filter: 'blur(0)' }], S.soft, { delay: i * 70 });
    move(row.querySelector('.badge'), [{ transform: 'scale(.2)' }, { transform: 'none' }], S.bouncy, { delay: 80 + i * 70 });
    if (old[i]?.querySelector('.bone') && !calm.matches) {                 // the grey shape dissolves on top of its row
      const g = old[i]; g.style.cssText = 'position:absolute;inset:0;pointer-events:none'; row.append(g);
      g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: i * 70, fill: 'both' }).finished.then(() => g.remove());
    }
  });
}

/* ---------- everything / choose ---------- */
function fan() {
  const f = items('livery').filter(i => ['N17401', 'TF-ICD', 'PH-CDP', 'N913AK', 'TC-LYA'].includes(i.reg));
  $('fan').innerHTML = f.map(i => `<img src="img/${i.reg}-s.webp" alt="">`).join('');
  [...$('fan').children].forEach((im, i) => {
    const r = (i - (f.length - 1) / 2);
    im.style.transform = `translateX(${r * 17}px) translateY(${Math.abs(r) * 5}px) rotate(${r * 7}deg)`;
    move(im, [{ transform: 'translateY(30px) rotate(0) scale(.8)', opacity: 0 }, { transform: im.style.transform, opacity: 1 }], S.bouncy, { delay: i * 45 });
  });
  $('all-text').textContent = `The aircraft, its lighting and all ${items('livery').length} liveries.`;
}
function setMode(m, focus) {
  if (m === mode) return;
  mode = m;
  const thumb = document.querySelector('.thumb'), from = getComputedStyle(thumb).transform;
  $('segment').classList.toggle('right', m === 'pick');
  move(thumb, [{ transform: from }, { transform: m === 'pick' ? 'translateX(100%)' : 'translateX(0)' }], S.snappy);
  for (const b of $('segment').querySelectorAll('button')) {
    const on = b.dataset.mode === m;
    b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus();
  }
  $('view-all').hidden = m !== 'all'; $('view-pick').hidden = m !== 'pick';
  if (m === 'all') fan(); else [...$('list').children].slice(0, 8).forEach((r, i) => move(r, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], S.soft, { delay: i * 28 }));
  summary();
}
$('segment').onclick = e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.mode); };
$('segment').onkeydown = e => { if (/^Arrow/.test(e.key)) { e.preventDefault(); setMode(mode === 'all' ? 'pick' : 'all', true); } };

const picture = i => i.kind === 'aircraft' ? '<div class="pic"><svg class="mark" viewBox="0 0 100 100"></svg></div>' : `<img src="img/${i.kind === 'lights' ? 'lights' : i.reg + '-s'}.webp" alt="" loading="lazy">`;
function list() {
  const q = query.trim().toLowerCase(), all = data.items.filter(i => !q || (i.title + ' ' + i.credit).toLowerCase().includes(q));
  $('list').innerHTML = all.length ? all.map(i => i.kind === 'aircraft'
    ? `<li><div class="row" data-id="${i.id}">${picture(i)}<div><b>737 MAX 9</b><span class="sub">Always included</span></div><span class="locked">${icon('lock')}</span></div></li>`
    : `<li><button class="row" type="button" role="switch" aria-checked="${chosen.has(i.id)}" data-id="${esc(i.id)}">${picture(i)}<div><b>${esc(i.kind === 'lights' ? i.title : i.airline)}</b><span class="sub">${esc(i.kind === 'lights' ? 'xhvxuvx, Ashton Sweet' : i.reg)}</span></div><span class="sw"><i></i></span></button></li>`).join('')
    : `<li class="none">No livery matches “${esc(query.trim())}”. Try an airline or a registration.</li>`;
  $('list').querySelectorAll('.mark').forEach(m => drawMark(m, 1));
  count();
}
function count() {
  const l = items('livery'), n = l.filter(i => chosen.has(i.id)).length;
  $('pick-count').textContent = `${n} of ${l.length} liveries`;
  $('pick-toggle').textContent = n === l.length ? 'Clear all' : 'Select all';
}
function knob(row, on) {
  const k = row.querySelector('.sw i'), a = on ? 0 : 20, b = on ? 20 : 0;
  move(k, [{ transform: `translateX(${on ? 0 : 12}px)`, width: '32px' }, { transform: `translateX(${b}px) scale(.82,1.14)`, width: '24px', offset: .5 }, { transform: `translateX(${b}px)`, width: '24px' }], { duration: 420, easing: 'cubic-bezier(.3,0,.2,1)' });
  move(row.querySelector('.sw'), [{ transform: 'scale(1)' }, { transform: `translateX(${(b - a) / 10}px) scale(1.05,.95)`, offset: .45 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
}
$('list').addEventListener('pointerdown', e => {
  const r = e.target.closest('[role=switch]');
  if (!r || calm.matches) return;
  const on = r.getAttribute('aria-checked') === 'true', k = r.querySelector('.sw i');
  const a = k.animate([{}, { width: '32px', transform: `translateX(${on ? 12 : 0}px)` }], { duration: 140, easing: 'ease-out', fill: 'forwards' });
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
const peek = e => { const r = e.target.closest?.('.row'); if (!r || r.dataset.id === focusId || working) return; clearTimeout(hover); hover = setTimeout(() => showItem(data.items.find(i => i.id === r.dataset.id)), 130); };
$('list').addEventListener('pointerover', peek); $('list').addEventListener('focusin', peek);
$('list').onkeydown = e => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const all = [...$('list').querySelectorAll('button')], n = all[all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1)];
  if (n) { e.preventDefault(); n.focus(); }
};
$('pick-toggle').onclick = () => {
  const l = items('livery'), on = !l.every(i => chosen.has(i.id));
  l.forEach(i => on ? chosen.add(i.id) : chosen.delete(i.id));
  $('list').querySelectorAll('[role=switch]').forEach((r, i) => {
    const want = chosen.has(r.dataset.id);
    if ((r.getAttribute('aria-checked') === 'true') !== want) setTimeout(() => { r.setAttribute('aria-checked', want); knob(r, want); }, calm.matches ? 0 : i * 22);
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
  move(s, [{ width: (open ? 40 : w) + 'px' }, { width: (open ? w : 40) + 'px' }], open ? S.soft : S.snappy);
  s.style.width = open ? '100%' : '';
  $('search-in').tabIndex = open ? 0 : -1;
  if (open) $('search-in').focus(); else { $('search-in').value = query = ''; list(); $('search-open').focus(); }
}
$('search-open').onclick = () => search(!$('search').classList.contains('open'));
$('search-in').oninput = e => { query = e.target.value; list(); };
$('search-in').onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); search(false); } };

/* ---------- what will happen, in one line and one button ---------- */
const selection = () => data.items.filter(i => i.kind === 'aircraft' || mode === 'all' || chosen.has(i.id)).map(i => i.id);
let sumRun = 0;
async function summary() {
  if (!data || working) return;
  const run = ++sumRun, sel = new Set(selection()), blocked = data.checks.some(c => c.blocking && !c.ok) || !data.items.length;
  const add = data.items.filter(i => sel.has(i.id) && i.state !== 'current'), drop = data.items.filter(i => !sel.has(i.id) && i.state !== 'absent');
  const size = add.length ? await api.measure(add.map(i => i.id)) : { download: 0, disk: 0 };
  if (run !== sumRun || working) return;
  const go = $('go'), sum = $('sum');
  sum.classList.remove('bad'); go.classList.remove('done');
  $('remove').hidden = !data.installed || data.checks.some(c => c.id !== 'max8' && c.blocking && !c.ok);
  go.dataset.act = 'apply'; go.disabled = false;
  let label, text;
  const short = size.disk + size.download + 1e9 > data.free;
  if (blocked) {
    label = 'Check again'; go.dataset.act = 'scan'; text = data.items.length ? 'Fix the marked item to continue.' : 'The list of liveries couldn’t be loaded.';
  } else if (short) {
    label = 'Not enough space'; go.disabled = true; sum.classList.add('bad'); text = `<b>${gb(size.disk + size.download + 1e9)}</b> needed, ${gb(data.free)} free. Choose fewer liveries.`;
  } else if (!add.length && !drop.length) {
    label = 'Up to date'; go.disabled = true; text = `<b>Version ${esc(data.version)} is installed.</b>\nIt’s in the aircraft list as iFly 737-MAX9.`;
  } else {
    label = !data.installed ? 'Install' : add.some(i => i.state === 'outdated') ? 'Update' : 'Apply changes';
    const bits = [];
    if (size.download) bits.push(`${gb(size.download)} to download`);
    if (size.disk) bits.push(`${gb(size.disk)} on disk`);
    if (drop.length) bits.push(`removes ${drop.length === 1 ? drop[0].title : drop.length + ' items'}`);
    text = `<b>${add.length ? (add.some(i => i.kind === 'aircraft') ? 'Aircraft' : '') + extras(add) : 'Remove only'}</b>\n${bits.join(', ')}`;
  }
  sum.innerHTML = text; retext($('go-label'), label);
}
function extras(add) {
  const p = [], n = add.filter(i => i.kind === 'livery').length, plane = add.some(i => i.kind === 'aircraft');
  if (add.some(i => i.kind === 'lights')) p.push('lighting');
  if (n) p.push(n === 1 ? '1 livery' : n + ' liveries');
  const t = p.join(' and ');
  return plane ? (t ? (p.length > 1 ? `, ${t}` : ` and ${t}`) : '') : t[0].toUpperCase() + t.slice(1);
}

/* ---------- button to progress: the button flattens into the bar while the picture fills with colour ---------- */
let target = 0, drawn = 0, raf = 0, part = '', phase = '';
const PHASE = { download: 'Downloading', check: 'Checking the files for', build: 'Building', place: 'Moving into place', remove: 'Removing' };
function tick() {
  drawn = calm.matches ? target : drawn + (target - drawn) * .09;
  document.documentElement.style.setProperty('--p', (drawn * 100).toFixed(2) + '%');
  $('pct').textContent = Math.floor(drawn * 100 + .2) + '%';
  raf = requestAnimationFrame(tick);
}
function onProgress(p) {
  if (!working) return;
  target = p.fraction;
  if (p.component !== part || p.phase !== phase) {
    part = p.component; phase = p.phase;
    const i = data.items.find(x => x.id === p.component);
    if (i) showItem(i);
    const line = p.phase === 'place' ? 'Moving into place' : p.phase === 'done' ? 'Finishing' : `${PHASE[p.phase] || 'Working on'} ${i ? i.title : 'the MAX 9'}`;
    retext($('sum'), line); $('live').textContent = line;
    if (p.phase === 'place' || p.phase === 'done') $('cancel').hidden = true;
    if (p.phase === 'place' && $('ask').open) $('ask-no').click();
  }
}
async function work(job, doneLabel, doneText, stoppable) {
  const go = $('go');
  working = true; target = drawn = 0; part = phase = '';
  $('remove').hidden = true;
  flip([go], () => { document.body.classList.add('working'); document.body.classList.toggle('painting', !!stoppable); go.classList.add('busy'); go.disabled = true; $('cancel').hidden = !stoppable; }, S.soft);
  $('side').inert = true;
  $('pct').hidden = false; move($('pct'), [{ opacity: 0, filter: 'blur(8px)', transform: 'translateY(14px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], S.soft);
  retext($('sum'), 'Getting ready');
  raf = requestAnimationFrame(tick);
  let error = null;
  try { await job(); } catch (e) { error = String(e?.message || e); }
  if (!error) { target = 1; await wait(650); }
  cancelAnimationFrame(raf);
  working = false;
  flip([go], () => { document.body.classList.remove('working', 'painting'); $('pct').hidden = true; go.classList.remove('busy'); $('cancel').hidden = true; $('go-label').textContent = ''; if (!error) go.classList.add('done'); }, S.snappy);
  document.documentElement.style.removeProperty('--p');
  $('side').inert = false;
  if (!error) {
    const t = go.querySelector('.tick');
    t.animate([{ opacity: 1, strokeDashoffset: 22 }, { opacity: 1, strokeDashoffset: 0, offset: .28 }, { opacity: 1, strokeDashoffset: 0, offset: .85 }, { opacity: 0, strokeDashoffset: 0 }], { duration: calm.matches ? 600 : 1700, easing: 'ease-out' });
    move(go, [{ transform: 'scale(.94,1.08)' }, { transform: 'none' }], S.bouncy);
    $('live').textContent = doneLabel;
    $('sum').innerHTML = doneText;
    await wait(1500);
  }
  await scan(false);
  if (error && error !== 'Cancelled') {
    const [a, ...b] = error.split('\n');
    await ask({ title: 'That didn’t work', body: a + (b.length ? `\n\n${b.join('\n')}` : ''), yes: 'Close' });
  } else if (!error) { $('sum').innerHTML = doneText; }
}
$('go').onclick = () => {
  if ($('go').dataset.act === 'scan') return scan(true);
  const ids = selection();
  work(() => api.apply(ids), 'Installed', '<b>The MAX 9 is ready to fly.</b>\nStart the simulator and pick iFly 737-MAX9.', true);
};
$('cancel').onclick = async () => { $('cancel').hidden = true; retext($('sum'), 'Stopping. Nothing in the simulator has changed.'); await api.cancel(); };
$('remove').onclick = async () => {
  if (await ask({ title: 'Remove the MAX 9?', body: 'This takes out the aircraft, its lighting and all its liveries. Your iFly MAX 8 and other add-ons stay as they are.', yes: 'Remove', no: 'Keep it', danger: true }))
    work(() => api.remove(), 'Removed', '<b>The MAX 9 is removed.</b>\nYour iFly MAX 8 is unchanged.');
};

/* ---------- questions ---------- */
function ask({ title, body, yes, no, danger }) {
  const d = $('ask');
  $('ask-title').textContent = title; $('ask-body').textContent = body;
  $('ask-yes').firstElementChild.textContent = yes; $('ask-no').textContent = no || ''; $('ask-no').hidden = !no;
  d.classList.toggle('danger', !!danger);
  d.showModal();
  (no ? $('ask-no') : $('ask-yes')).focus();
  move(d, [{ opacity: 0, transform: 'translateY(26px) scale(.94)' }, { opacity: 1, transform: 'none' }], S.snappy);
  return new Promise(done => {
    const end = v => { d.close(); done(v); };
    $('ask-yes').onclick = () => end(true); $('ask-no').onclick = () => end(false);
    d.oncancel = e => { e.preventDefault(); end(!no); };
  });
}

/* ---------- tour ---------- */
const photo = (src, zoom = 1.03) => () => { const i = new Image(); i.src = `img/${src}.webp`; i.alt = ''; if (!calm.matches) i.animate([{ transform: 'scale(1)' }, { transform: `scale(${zoom})` }], { duration: 9000, easing: 'ease-out', fill: 'forwards' }); return i; };
const pair = (a, b) => () => {
  const d = document.createElement('div'), x = photo(a)(), y = photo(b)();
  for (const i of [x, y]) i.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  d.append(x, y);
  y.animate([{ opacity: 0 }, { opacity: 1 }], { duration: calm.matches ? 1 : 900, delay: 3200, fill: 'both', easing: 'ease-in-out' });
  return d;
};
// The real aircraft, cut at the two joints: it comes apart, the new sections drop in, and it closes up.
// Places are in pixels of the original 1919 x 1079 picture.
const CUT = { nose: [122, 491, 367, 202], plug1: [444, 502, 103, 163], mid: [502, 322, 631, 476], plug2: [1087, 574, 88, 176], tail: [1129, 346, 656, 409] };
function stretch() {
  const d = document.createElement('div'), pc = (v, t) => (v / t * 100).toFixed(3) + '%', el = {};
  d.className = 'cut';
  d.innerHTML = '<img src="img/s-sky.webp" alt="">' + Object.entries(CUT).map(([n, [x, y, w, h]]) =>
    `<div class="piece" data-n="${n}" style="left:${pc(x, 1919)};top:${pc(y, 1079)};width:${pc(w, 1919)};height:${pc(h, 1079)}"><img src="img/s-${n}.webp" alt="">${n.startsWith('plug') ? `<i style="mask-image:url(img/s-${n}.webp)"></i>` : ''}</div>`).join('')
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
  d.querySelectorAll('i').forEach(i => i.animate([{ opacity: 0 }, { opacity: 0, offset: .16 }, { opacity: .6, offset: .34 }, { opacity: .6, offset: .75 }, {}], { duration: END }));
  d.querySelectorAll('b').forEach((b, i) => b.animate([{ opacity: 0, transform: 'translate(-50%,12px) scale(.8)' }, { opacity: 1, transform: 'translate(-50%,0)' }], { duration: S.bouncy.duration, easing: S.bouncy.easing, delay: SHUT + 620 + i * 110, fill: 'backwards' }));
  return d;
}
const collage = () => {
  const d = document.createElement('div'); d.className = 'grid9';
  const regs = ['N17401', 'PH-CDP', 'TF-ICD', 'N913AK', 'TC-LYA', 'HP-9901CMP', 'N115AM', 'TF-ICB', 'PH-CDQ', 'N17423', 'TC-LYB'];
  regs.forEach((r, i) => { const m = new Image(); m.src = `img/${r}.webp`; m.alt = ''; d.append(m); move(m, [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], S.bouncy, { delay: 120 + i * 55 }); });
  d.insertAdjacentHTML('beforeend', '<div class="pic"><svg class="mark" viewBox="0 0 100 100"></svg></div>'); drawMark(d.querySelector('.mark'), 1);
  return d;
};
const TOUR = [
  ['A longer 737', 'Two new fuselage sections, one ahead of the wing and one behind it. The cabin grows with it, rows, windows, bins and all, to 178 seats.', stretch],
  ['A cabin that fits', 'Every window, seat row and light in the new sections lines up with the rest, and the cabin lighting runs the full length.', pair('cabin', 'cabin-blue')],
  ['Engines that move', 'Both engines sway on their pylons with bumps, taxiing and touchdown, seen from outside and from your seat.', photo('wobble', 1)],
  ['Light that lands where it should', 'Wing and landing lights reach the MAX 9’s longer nose and tail, and the engine strake throws its own shadow.', pair('lights', 'shadow')],
  ['A cockpit that knows', 'The flight computer runs as a 737-9 with its own weights, the tablet plans for a MAX 9, and the speed and altitude knobs push in.', photo('cockpit')],
  ['Flies like the longer jet', 'New weights, balance and flap lift match real approach speeds, so the flare needs a real pull. Watch the tail on rotation.', photo('PH-CDP')],
  ['Eleven aircraft', 'Seven airlines, repainted for the longer body with their painters’ permission.', collage],
];
let step = -1, playing = true, timer = null, tourDone = null;
$('dots').innerHTML = TOUR.map((t, i) => `<button type="button" aria-label="${i + 1} of ${TOUR.length}: ${esc(t[0])}"><i></i></button>`).join('');
const MOOD = ['PH-CDP', 'cabin-blue', 'wobble', 'lights', 'cockpit', 'PH-CDP', 'TF-ICD'];
function slide(n) {
  if (n >= TOUR.length) return endTour();
  mood(MOOD[n], n === 0 || n === 5); dim = n > 0 && n < 5; theme();
  const fwd = n >= step; step = n;
  timer?.cancel();
  const art = $('tour-art'), old = [...art.children], [title, body, make] = TOUR[n], el = make();
  art.append(el);
  move(el, [{ opacity: 0, transform: `translateX(${fwd ? 60 : -60}px) scale(1.02)`, filter: 'blur(8px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], S.soft, { composite: 'add' }).then(() => old.forEach(o => o.remove()));
  old.forEach(o => o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: 100, fill: 'forwards' }));
  retext($('tour-title'), title); retext($('tour-body'), body);
  [...$('dots').children].forEach((d, i) => { d.classList.toggle('seen', i < n); d.toggleAttribute('aria-current', i === n); });
  retext($('tour-next').firstElementChild, n === TOUR.length - 1 ? 'Start' : 'Next');
  timer = $('dots').children[n].firstElementChild.animate([{ transform: 'translateX(-101%)' }, { transform: 'none' }], { duration: 7500, pseudoElement: '::after', fill: 'forwards' });
  timer.onfinish = () => { if (step < TOUR.length - 1) slide(step + 1); };
  if (!playing) timer.pause();
}
function play(on) {
  playing = on; $('tour-play').classList.toggle('on', !on); $('tour-play').setAttribute('aria-label', on ? 'Pause' : 'Play');
  if (timer?.playState !== 'finished') on ? timer?.play() : timer?.pause();
}
function openTour() {
  const t = $('tour');
  t.hidden = false; $('main').inert = true; document.body.classList.add('touring'); step = -1;
  play(!calm.matches); slide(0);
  move(t, [{ opacity: 0 }, { opacity: 1 }], S.soft);
  keys ? $('tour-next').focus() : $('tour-title').focus();
  return new Promise(r => { tourDone = r; });
}
async function endTour() {
  const t = $('tour');
  if (t.hidden || t.dataset.out) return;
  t.dataset.out = 1; dim = false; theme(); if (shown) mood(shown, focusId === 'aircraft'); timer?.cancel(); keep.set('toured', '1');
  $('main').inert = false;
  if (!calm.matches) await t.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.03)' }], { duration: 190, easing: 'ease-in' }).finished;
  document.body.classList.remove('touring'); move($('main'), [{ opacity: 0, transform: 'translateY(18px) scale(.985)' }, { opacity: 1, transform: 'none' }], S.soft);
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
  if (await ask({ title: 'Stop installing?', body: 'Nothing in the simulator has changed yet. Downloads that finished are kept for next time.', yes: 'Stop', no: 'Keep going' })) api.cancel();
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
    if (have.length && have.length < data.items.length && first) setMode('pick');
  }
  checks(); list(); strip(); if (mode === 'all') fan();
  $('segment').style.visibility = $('panel').style.visibility = data.items.length ? '' : 'hidden';
  await summary();
}
(async () => {
  showItem({ id: 'aircraft', kind: 'aircraft' });
  bones();
  const ready = scan(false);
  await boot();
  if (!keep.get('toured')) await openTour();
  await ready;
})();
