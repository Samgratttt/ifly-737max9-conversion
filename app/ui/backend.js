'use strict';
// The installer's engine, or a stand-in when the page is opened in a normal browser (for working on the design).
const api = window.__TAURI__ ? (() => {
  const { invoke } = window.__TAURI__.core, win = window.__TAURI__.window.getCurrentWindow();
  return {
    newer: () => invoke('newer'), downloads: () => invoke('downloads'), renew: then => invoke('renew_self', { then }), resume: () => invoke('resume'), corner: () => invoke('corner'), cornerShow: () => invoke('corner_show'), cornerOpen: () => invoke('corner_open'), cornerFill: () => invoke('corner_fill'), cornerDone: () => invoke('corner_done'), cornerClose: () => invoke('corner_close'), scan: () => invoke('scan'), measure: ids => invoke('measure', { ids }), apply: (ids, engines) => invoke('apply', { ids, engines }),
    cancel: () => invoke('cancel'), remove: () => invoke('remove'), repair: () => invoke('repair'), fixStartup: () => invoke('fix_startup'), liveryNames: () => invoke('livery_names'), fixLiveryNames: () => invoke('fix_livery_names'), simRunning: () => invoke('sim_running'), startSim: () => invoke('start_sim'), openCommunity: () => invoke('open_community'), openProject: () => invoke('open_project'), openSimbrief: () => invoke('open_simbrief'), openCoffee: () => invoke('open_coffee'),
    minimise: () => win.minimize(), close: () => win.close(), on: (n, f) => window.__TAURI__.event.listen(n, e => f(e.payload)),
  };
})() : (() => {
  const q = new URLSearchParams(location.search), on = {}, pause = ms => new Promise(r => setTimeout(r, ms));
  const L = FLEETS.flatMap(f => f.regs.map(r => [f.airline, r, 'Painter', f.first === r]));
  const NEWS = [{ version: '1.1.0', title: 'Repair', text: 'It checks every installed file and makes only the broken ones again.', items: [], show: '100%' }, { version: '1.1.0', title: 'Waits for you', text: 'Press Install with the simulator open, and it starts by itself once you close it.', items: [], show: 'Zzz' }, { version: '1.1.0', title: 'Icelandair', text: 'Two liveries with every window outline in place.', items: ['livery-TF-ICB', 'livery-TF-ICD'] }, { version: '1.0.0', title: 'Old', text: 'Never shown.', items: [] }];
  const born = performance.now(), simOpen = () => q.has('sim') && performance.now() - born < +(q.get('sim') || 9000);
  let state = q.get('state') || 'absent', stop = false, manual = q.has('manual');
  return {
    downloads: async () => { await pause(700); return q.has('nocount') ? null : +(q.get('count') || 219); },
    newer: async () => { await pause(500); return q.has('renew') ? 14e6 : null; }, resume: async () => (q.get('go') || '').split(',').filter(Boolean),
    corner: async () => q.has('corner') ? { version: '1.0.0', slab: { x: innerWidth - 420, y: innerHeight - 136, w: 400, h: 116 }, app: { x: 90, y: 40, w: innerWidth - 180, h: innerHeight - 80 } } : null,
    cornerShow: async () => {}, cornerOpen: async () => {}, cornerFill: async () => {}, cornerDone: async () => {}, cornerClose() { document.title = 'closed'; },
    async renew(then) {
      for (let i = 0; i <= 40; i++) { on.progress?.({ phase: 'download', fraction: i / 40, component: 'installer', label: '', bytes: i * 35e4, total: 14e6 }); await pause(+q.get('step') || 60); }
      if (q.get('renew') === 'fail') throw 'no'; location.search = `state=outdated&step=${q.get('step') || ''}${then.length ? '&go=' + then : ''}`; await pause(1e6);
    },
    async scan() {
      await pause(900);
      const bad = q.has('bad');
      return {
        checks: [{ id: 'sim', ok: true, blocking: true, title: 'Flight Simulator 2024', detail: 'D:\\MSFS mods\\Community' }, { id: 'max8', ok: !bad, blocking: true, title: 'iFly 737 MAX 8', detail: bad ? 'Not found in your Community folder. This conversion is built from your own copy of the iFly 737 MAX 8, so install that first.' : 'Version 1.1.0.3' }, { id: 'closed', ok: !simOpen(), blocking: true, title: 'Simulator closed', detail: simOpen() ? 'Close Flight Simulator before installing.' : 'Ready' }],
        free: 220e9, version: '1.1.0', news: q.has('news') ? NEWS : [], installed: window.have ? have.has('aircraft') : state !== 'absent', startup: { plugin: !manual, tablet: true, helper: true }, release_error: q.has('offline') ? "Couldn't reach GitHub. Check your internet connection, then try again." : null,
        items: q.has('offline') ? [] : [{ id: 'aircraft', kind: 'aircraft', title: '737 MAX 9', credit: 'Samgratttt', state }, { id: 'max8', kind: 'max8', title: 'MAX 8 Renewed', credit: 'Samgratttt', state: (window.have ? have.has('max8') : q.has('renewed')) ? 'current' : 'absent' }, { id: 'lights', kind: 'lights', title: 'MAX 9 lighting', credit: 'xhvxuvx and Ashton Sweet', state }, ...L.map(l => ({ id: 'livery-' + l[1], kind: 'livery', title: l[0] + ' ' + l[1], airline: l[0], reg: l[1], credit: l[2], state: (window.have ? have.has('livery-' + l[1]) : l[3]) ? state : 'absent', engine: (window.have ? have.has('livery-' + l[1]) : l[3]) && state === 'current' ? (window.noted?.['livery-' + l[1]] || '1B28') : null }))],
      };
    },
    measure: async ids => ({ download: ids.length * 160e6, disk: ids.length * 51e6 + (ids.some(i => i.startsWith('livery')) ? 9e8 : 0) }),
    async apply(ids, engines) { window.noted = { ...window.noted, ...engines };
      stop = false;
      for (let i = 0; i <= 100; i++) {
        if (stop) throw 'Cancelled';
        if (q.has('fail') && i > 40) throw 'The download kept stopping. Check your connection, then start again: it continues where it left off.';
        on.progress?.({ phase: i < 50 ? 'download' : i < 96 ? 'build' : 'place', fraction: i / 100, component: ids[Math.floor(i / 101 * ids.length)], label: '', bytes: (i < 50 ? i : i - 50) * 96e6 * (1 + .12 * Math.sin(i / 3)), total: i < 96 ? 4.8e9 : 0 });
        await pause(+q.get('step') || 60);
      }
      state = 'current'; window.have = new Set(ids);
    },
    async repair() {
      stop = false;
      for (let i = 0; i <= 60; i++) { if (stop) throw 'Cancelled'; on.progress?.({ phase: 'verify', fraction: i / 60, component: 'livery-N17401', label: '', bytes: i * 170e6, total: 10.2e9 }); await pause(+q.get('step') || 60); }
      return { checked: 2214, fixed: q.has('broken') ? ['a', 'b', 'c'] : [] };
    },
    liveryNames: async () => q.has('misnamed') && !window.namesFixed ? ['SCAT UP-B3720', 'SCAT UP-B3737', 'AeroMexico XA-GQS (178Seat)'].map((l, i) => ({ package: i < 2 ? 'SCAT - B38M PACK' : 'aeromexico-b38m-kukulcan', file: '', livery: l, has: '737-MAX8', should: '737-MAX8 (178Seats)' })) : [],
    async fixLiveryNames() { await pause(700); window.namesFixed = true; return { fixed: 3, failed: [] }; },
    async fixStartup() { await pause(400); manual = false; },
    simRunning: async () => simOpen(), startSim: async () => {},
    cancel: async () => { stop = true; }, async remove() { await pause(900); state = 'absent'; },
    openCommunity() {}, openProject() {}, openCoffee() { window.wentToCoffee = (window.wentToCoffee || 0) + 1; }, openSimbrief() { window.wentToSimbrief = (window.wentToSimbrief || 0) + 1; }, minimise() {}, close() {}, on: (n, f) => { on[n] = f; },
  };
})();
