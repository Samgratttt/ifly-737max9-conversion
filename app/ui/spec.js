'use strict';
// The engine and the mid exit of the real aircraft behind each registration.
// Engine: FAA registry, December 2026. It lists 19 jets as "LEAP-1B28B", cut off; the 1B28B1 is the only 1B28B the 737-9 is certified with
// (EASA IM.A.120). The list is also in tools/efb_gsx/m9_engine.js, and spec.test.js keeps the two the same. Where nothing is on record it starts on the
// 1B28 and could have the 1B27: it says so, and both filters show it.
// Door: airline statements and press, January 2024. Corendon from its 213 seats, Turkish from one source, Air Tanzania from Flightradar24 (no plug): "likely". Lion Air: airline and ministry.
const Spec = (() => {
  const set = s => new Set(s.split(' '));
  const B1 = set('N27515 N37521 N37531 N37532 N37535 N37540 N37567 N47517 N47524 N716AL N720AL N722AL N935AK N956AK N958AK N976AK N499AM N804AM N891AM');
  const BLANK = set('N17496 N17497 N37508 N838AM N17529 N17550 N17595 N37538 N921AK N934AK N942AK N949AK');
  const ENGINES = { '1B27': 'LEAP-1B27', '1B28': 'LEAP-1B28', '1B28B1': 'LEAP-1B28B1' }, DOORS = { plug: 'Plug', off: 'Deactivated', exit: 'Exit door' }, SAY = { plug: 'door plug', off: 'deactivated door', exit: 'exit door' };
  const engine = r => B1.has(r) ? '1B28B1' : '1B28', engineSure = r => r[0] === 'N' && !BLANK.has(r);
  const door = r => /^(PH|PK|5H|UP)-/.test(r) ? 'exit' : /^(A6|TF|TC)-/.test(r) || /^HP-990[1-8]/.test(r) ? 'off' : 'plug', doorSure = r => !/^(PH|TC|5H)-/.test(r);
  return {
    ENGINES, DOORS, engine, door,
    text: (r, on) => `${engineSure(r) ? ENGINES[engine(r)] : on ? 'Starts on the ' + ENGINES[on] : ENGINES['1B28'] + ' or 1B27'}, ${SAY[door(r)]}${doorSure(r) ? '' : ' (likely)'}`,
    fits: (r, f) => (!f.engine || engine(r) === f.engine || f.engine === '1B27' && !engineSure(r)) && (!f.door || door(r) === f.door),
  };
})();
if (typeof module !== 'undefined') module.exports = Spec;
