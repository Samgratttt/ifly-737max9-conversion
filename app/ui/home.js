'use strict';
// The first screen: the whole family, one above the other, each as long as it really is. Pointing at one floods its band with
// black from where the pointer came in; opening one lets that black take the room, and the room behind it comes into focus.
const Home = (() => {
  const LIST = [
    { n: 7, name: 'MAX 7', text: 'Coming soon', soon: true }, { n: 8, name: 'MAX 8 Renewed', text: 'Everything the MAX 9 got, for your iFly MAX 8' },
    { n: 9, name: 'MAX 9', text: '' }, { n: 10, name: 'MAX 10', text: 'Coming soon', soon: true },
  ];
  const ICON = {
    bag: '<path d="M4 8.5h16v11H4zM9 8.5V5h6v3.5M8.5 8.5v11M15.5 8.5v11"/>', tablet: '<path d="M6 3.5h12v17H6zM10.5 17.5h3"/>', plug: '<path d="M8.5 3.5v5M15.5 3.5v5M6 8.5h12v3a6 6 0 0 1-12 0zM12 17.5v3.5"/>',
    turn: '<path d="M4.5 11a7.7 7.7 0 0 1 13.6-4L20 9M20 4.5V9h-4.5M19.5 13a7.7 7.7 0 0 1-13.6 4L4 15M4 19.5V15h4.5"/>', taxi: '<path d="M6 21V14a5 5 0 0 1 5-5h8M15 5l4.5 4-4.5 4"/>', rudder: '<path d="M4 20 8.5 4H13l2.5 16zM15.5 20 13 4l6 16z"/>',
    engine: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.2"/><path d="M12 9.8V3.5M12 20.5v-6.3M14.2 12h6.3M3.5 12h6.3"/>', wheel: '<path d="M12 3v8M8 11h8M6.2 14.6l3-1.1 2.3 6.3-3 1.1zM13.9 13.4l3-1.1 2.3 6.3-3 1.1z"/>',
  };
  const ADDS = [
    ['bag', 'GSX', 'Fuel, catering, boarding and bags, started from Load Aircraft.'], ['tablet', '737 MAX 8 app', 'Pick on the tablet what GSX does for you.'], ['turn', 'Turnaround', 'Load the next flight’s plan at the gate and GSX starts again.'], ['plug', 'Ground power', 'Connected at the gate, gone when the beacon comes on.'],
    ['taxi', 'Taxi steering', 'Sharp at the gate and calmer as you speed up.'], ['rudder', 'Rudder', 'The 45% boost at low speed is gone.'], ['engine', 'Engine wobble', 'They move on the wing, seen from outside and from the cabin.'], ['wheel', 'Nose wheel', 'Turns as far as the aircraft is really steering.'],
  ];
  const BOX = [-25.4, -.2, 46.8, 13], svg = (n, line) => `<svg class="f-jet" viewBox="${BOX.join(' ')}" aria-hidden="true">${Family.draw(n, line)}</svg>`;
  const box = document.getElementById('home'), eight = document.getElementById('eight'); let busy = false, onOpen = () => {};
  box.innerHTML = LIST.map(a => `<button class="fam${a.soon ? ' soon' : ''}" type="button" data-n="${a.n}"${a.soon ? ' disabled' : ''}><span class="fam-ink"></span><span class="fam-in"><span class="fam-text"><b>${a.name}</b><span>${a.text}</span></span>${svg(a.n, a.soon)}</span></button>`).join('');
  eight.innerHTML = `<div class="e-jet">${svg(8)}</div><ul class="e-adds">${ADDS.map(([i, a, b]) => `<li><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[i]}</svg><div><b>${a}</b><p>${b}</p></div></li>`).join('')}</ul><h1 class="big" id="eight-title"></h1><p class="e-sub" id="eight-sub"></p>`;
  const rows = [...box.children], row = n => rows.find(r => +r.dataset.n === n);
  for (const r of rows) {
    const ink = e => { const b = r.getBoundingClientRect(); r.style.setProperty('--ix', (e.clientX - b.left) / b.width * 100 + '%'); r.style.setProperty('--iy', (e.clientY - b.top) / b.height * 100 + '%'); };
    r.addEventListener('pointerenter', ink); r.addEventListener('pointerleave', e => !busy && ink(e)); r.onclick = () => !busy && onOpen(+r.dataset.n);
  }
  box.addEventListener('keydown', e => { const l = rows.filter(r => !r.disabled), i = l.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); } });
  const say = (n, text) => { retext(row(n).querySelector('.fam-text > span'), text); };
  /** The bands come in one after another, each aircraft rolling in along its line. */
  function show() {
    box.hidden = false; if (calm.matches) return;
    rows.forEach((r, i) => {
      r.querySelector('.fam-text').animate([{ transform: 'translateX(-60px)', filter: 'blur(14px)', opacity: 0 }, { transform: 'none', filter: 'blur(0px)', opacity: 1 }], { duration: S.soft.duration, easing: S.soft.easing, delay: 60 + i * 70, fill: 'backwards' });
      r.querySelector('.f-jet').animate([{ transform: 'translateX(-46vw)', filter: 'blur(16px)', opacity: 0 }, { filter: 'blur(3px)', opacity: 1, offset: .5 }, { transform: 'none', filter: 'blur(0px)' }], { duration: 1050, easing: 'cubic-bezier(.1,.8,.15,1)', delay: 60 + i * 70, fill: 'backwards' });
    });
  }
  /** The band takes the room. `behind` puts the next room there while it is black. */
  async function open(n, behind) {
    if (busy) return; busy = true; const r = row(n), b = r.getBoundingClientRect(), s = document.getElementById('sweep-home');
    if (!calm.matches) {
      r.classList.add('on'); s.style.visibility = 'visible';
      for (const o of rows) if (o !== r) o.querySelector('.fam-in').animate([{ filter: 'blur(0px)', opacity: 1 }, { transform: `translateY(${o.offsetTop < r.offsetTop ? -50 : 50}px)`, filter: 'blur(16px)', opacity: 0 }], { duration: 330, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' });
      r.querySelector('.fam-text').animate([{ filter: 'blur(0px)', opacity: 1 }, { transform: 'translateX(-90px)', filter: 'blur(14px)', opacity: 0 }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
      r.querySelector('.f-jet').animate([{ transform: 'none', filter: 'blur(0px)' }, { transform: 'translateX(70vw)', filter: 'blur(12px)' }], { duration: 560, easing: 'cubic-bezier(.7,0,.8,.4)', fill: 'forwards' });
      await s.animate([{ clipPath: `inset(${b.top}px 0px ${innerHeight - b.bottom}px 0px)` }, { clipPath: 'inset(0px 0px 0px 0px)' }], { duration: 560, easing: 'cubic-bezier(.7,0,.12,1)', fill: 'forwards' }).finished;
    }
    box.hidden = true; behind();
    if (!calm.matches) {
      await new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f)));
      const a = s.animate([{ clipPath: 'inset(0px 0px 0px 0px)' }, { clipPath: 'inset(0px 0px 0px 100%)' }], { duration: 620, easing: 'cubic-bezier(.65,0,.1,1)', fill: 'forwards' }); await a.finished; s.style.visibility = ''; s.getAnimations().forEach(x => x.cancel());
    }
    r.classList.remove('on'); box.getAnimations({ subtree: true }).forEach(x => x.cancel()); busy = false;
  }
  /** Back: the room goes white from the left and the family rolls in again. */
  async function back(behind) {
    if (busy) return; busy = true; const s = document.getElementById('sweep-home');
    if (!calm.matches) { s.style.visibility = 'visible'; await s.animate([{ clipPath: 'inset(0px 100% 0px 0px)' }, { clipPath: 'inset(0px 0px 0px 0px)' }], { duration: 430, easing: 'cubic-bezier(.65,0,.2,1)', fill: 'forwards' }).finished; }
    behind(); show();
    if (!calm.matches) { await s.animate([{ clipPath: 'inset(0px 0px 0px 0px)' }, { clipPath: 'inset(0px 0px 0px 100%)' }], { duration: 560, easing: 'cubic-bezier(.65,0,.1,1)', fill: 'forwards' }).finished; s.style.visibility = ''; s.getAnimations().forEach(x => x.cancel()); }
    busy = false;
  }
  function eightIn() {
    if (calm.matches) return;
    eight.querySelector('.f-jet').animate([{ transform: 'translateX(-60vw)', filter: 'blur(14px)' }, { transform: 'none', filter: 'blur(0px)' }], { duration: 1200, easing: 'cubic-bezier(.1,.8,.15,1)', fill: 'backwards' });
    eight.querySelectorAll('li').forEach((l, i) => l.animate([{ transform: 'translateY(34px)', filter: 'blur(9px)', opacity: 0 }, { transform: 'none', filter: 'blur(0px)', opacity: 1 }], { duration: S.soft.duration, easing: S.soft.easing, delay: 240 + i * 45, fill: 'backwards' }));
  }
  return { show, open, back, say, eightIn, row, set onOpen(f) { onOpen = f; }, get busy() { return busy; } };
})();
