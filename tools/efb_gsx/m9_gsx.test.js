// A whole turnaround against a pretend GSX and a pretend iFly plane, time running fast. node --test
const test = require('node:test'), a = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = { window: {}, Math, Number, Object, Array }; vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'm9_gsx.js'), 'utf8'), ctx); const M = ctx.window.M9GSX, S = M.S;
const DOOR = { JS2WASM_DOOR_L_FWD: 'Animation_FWD_Entry_VAL', JS2WASM_DOOR_L_AFT: 'Animation_AFT_Entry_VAL', JS2WASM_DOOR_R_FWD: 'Animation_FWD_Service_VAL', JS2WASM_DOOR_R_AFT: 'Animation_AFT_Service_VAL', JS2WASM_DOOR_CARGO_FWD: 'Animation_FWD_Cargo_VAL', JS2WASM_DOOR_CARGO_AFT: 'Animation_AFT_Cargo_VAL' };
function world(o = {}) {
  const w = { t: 1e6, log: [], saved: null, gpu: 1, sets: 0, v: { FSDT_GSX_COUATL_STARTED: 1, FSDT_GSX_REFUELING_STATE: 1, FSDT_GSX_CATERING_STATE: 1, FSDT_GSX_BOARDING_STATE: 1, FSDT_GSX_DEPARTURE_STATE: 1, VC_Beacon_Light_SW_VAL: 10, BEACON_SEEN: true, BEACON_ON_VAL: 0, ON_GROUND: true, SPEED: 0, ENG1: false, ENG2: false, VC_Parking_Brake_SW_VAL: 10, ...o.v } };
  for (const d of Object.values(DOOR)) w.v[d] = 0;
  w.p = { Payload_Type: [2, 0, 1, 1, 3, 3], Payload_Pax: [2, 0, 0, 0, 0, 0], Payload_PaxTarget: [2, 12, 70, 68, 0, 0], Payload_Weight: [170, 0, 0, 0, 0, 0], Payload_WeightTarget: [170, 0, 0, 0, 1500, 1250], Fuel_Weight: [1000, 1000, 0], Fuel_WeightTarget: [3800, 3800, 400], ...o.p };
  const move = {}, work = {};
  w.make = saved => w.b = M.create({
    plane: () => ({ payload: JSON.parse(JSON.stringify(w.p)), ground_support: { GND_CART_ELEC_Staus: w.gpu } }), save: p => w.saved = p && JSON.parse(JSON.stringify(p)), set: (n, x) => { w.v[n] = x; },
    gsx: (verb, args) => { w.log.push(verb + ' ' + (args.service || args.name)); if (verb !== 'service.trigger') return; const k = 'FSDT_GSX_' + args.service.toUpperCase() + '_STATE'; if (o.refuse === args.service) return w.b.answer(false); w.v[k] = 4; work[args.service] = { at: w.t }; w.b.answer(true); },
    send: (c, x, i) => {
      if (c === 'JS2WASM_WTBL_Set') { w.sets++; w.p.Fuel_Weight = [...w.p.Fuel_WeightTarget]; w.p.Payload_Pax = [...w.p.Payload_PaxTarget]; w.p.Payload_Weight = [...w.p.Payload_WeightTarget]; }
      else if (c === 'JS2WASM_WTBL_Set_Pax') w.p.Payload_PaxTarget[i] = x; else if (c === 'JS2WASM_WTBL_Set_Cargo') w.p.Payload_WeightTarget[i] = x;
      else if (c === 'JS2WASM_WTBL_Set_Fuel') { if (i < 0) w.p.Fuel_WeightTarget = [x / 2, x / 2, 0]; else w.p.Fuel_WeightTarget[i] = x; }
      else if (c === 'JS2WASM_GND_CART_ELEC') { w.log.push('gpu'); setTimeout0(() => w.gpu = w.gpu ? 0 : 1); } else if (DOOR[c]) { const d = DOOR[c]; w.log.push('door ' + d); move[d] = w.v[d] > 50 ? -1 : 1; } else throw Error(c); } }, saved);
  let later = []; const setTimeout0 = f => later.push([w.t + 3000, f]);
  w.fuel = () => w.p.Fuel_Weight.reduce((x, y) => x + y); w.pax = () => w.p.Payload_Pax.slice(1, 4).reduce((x, y) => x + y); w.bags = () => w.p.Payload_Weight[4] + w.p.Payload_Weight[5];
  const doors = (names, open) => names.every(([tog, d]) => { const ok = (w.v[d] > 90) === open && !move[d]; w.v[tog] = ok ? 0 : 1; return ok; });
  const D = { boardA: [['FSDT_GSX_AIRCRAFT_EXIT_1_TOGGLE', 'Animation_FWD_Entry_VAL']], cater: [['FSDT_GSX_AIRCRAFT_SERVICE_1_TOGGLE', 'Animation_FWD_Service_VAL'], ['FSDT_GSX_AIRCRAFT_SERVICE_2_TOGGLE', 'Animation_AFT_Service_VAL']], cargo: [['FSDT_GSX_AIRCRAFT_CARGO_1_TOGGLE', 'Animation_FWD_Cargo_VAL'], ['FSDT_GSX_AIRCRAFT_CARGO_2_TOGGLE', 'Animation_AFT_Cargo_VAL']] };
  function gsx() { // half a second of GSX
    const V = w.v, age = n => w.t - work[n].at;
    if (work.Refueling) { if (V.FSDT_GSX_REFUELING_STATE === 4 && age('Refueling') > 60e3) V.FSDT_GSX_REFUELING_STATE = 5; if (V.FSDT_GSX_REFUELING_STATE === 5) { if (age('Refueling') > 90e3) { if (!V.FSDT_GSX_FUELHOSE_CONNECTED) w.fAt = w.t; V.FSDT_GSX_FUELHOSE_CONNECTED = 1; } else w.early = Math.max(w.early || 0, w.fuel()); if (w.fuel() !== w.f) { w.f = w.fuel(); w.fAt = w.t; } if (V.FSDT_GSX_FUELHOSE_CONNECTED && w.t - w.fAt > 20e3) { V.FSDT_GSX_REFUELING_STATE = 6; V.FSDT_GSX_FUELHOSE_CONNECTED = 0; } } }
    if (work.Catering && V.FSDT_GSX_CATERING_STATE !== 6) { V.FSDT_GSX_CATERING_STATE = 5; if (!work.Catering.in) { if (doors(D.cater, true)) work.Catering.in = w.t; } else if (w.t - work.Catering.in > 120e3 && doors(D.cater, false)) V.FSDT_GSX_CATERING_STATE = 6; }
    if (work.Boarding && V.FSDT_GSX_BOARDING_STATE !== 6) { const q = work.Boarding; V.FSDT_GSX_BOARDING_STATE = 5; if (!q.in) { const x = doors(D.boardA, true), y = doors(D.cargo, true); if (x && y) q.in = w.t; } else { const f = Math.min(1, (w.t - q.in) / 600e3); V.FSDT_GSX_NUMPASSENGERS_BOARDING_TOTAL = Math.floor(f * V.FSDT_GSX_NUMPASSENGERS); V.FSDT_GSX_BOARDING_CARGO_PERCENT = f * 100; if (f === 1 && doors(D.cargo, false)) V.FSDT_GSX_BOARDING_STATE = 6; } }
    if (work.Departure) { V.FSDT_GSX_DEPARTURE_STATE = doors(D.boardA, false) ? 5 : 4; }
    for (const d in move) if (move[d]) { V[d] = Math.max(0, Math.min(100, V[d] + move[d] * 8)); if (V[d] === 0 || V[d] === 100) move[d] = 0; }
  }
  w.run = (sec, until) => { for (let k = 0; k < sec * 2; k++) { w.t += 500; gsx(); later = later.filter(([at, f]) => at > w.t || (f(), false)); const ask = w.v.MAX9_GSX_ASK; w.b.tick({ ...w.v, MAX9_GSX_ASK: ask }, w.t); if (until && until()) return true; } return !until; };
  w.make(null); w.run(2); return w;
}
const go = w => { w.v.MAX9_GSX_ASK = 1; }, step = w => w.v.MAX9_GSX_STEP, calls = w => w.log.filter(x => x.startsWith('service')).map(x => x.split(' ')[1]);

test('the whole turnaround, in order, with the exact plan on board', () => {
  const w = world(); go(w); a.ok(w.run(3000, () => step(w) === S.LOADED), 'step ' + step(w) + w.log);
  a.deepEqual(calls(w), ['Refueling', 'Catering', 'Boarding']); a.equal(w.early, 2000, 'no fuel before the hose'); a.equal(w.v.FSDT_GSX_NUMPASSENGERS, 150);
  a.deepEqual(w.p.Fuel_Weight, [3800, 3800, 400]); a.deepEqual(w.p.Payload_Pax, [2, 12, 70, 68, 0, 0]); a.deepEqual(w.p.Payload_Weight.slice(4), [1500, 1250]); a.equal(w.saved, null);
  for (const d of Object.values(DOOR)) a.equal(w.v[d] > 0, d === 'Animation_FWD_Entry_VAL', d); a.ok(!w.log.includes('gpu'));
  const n = w.log.length; w.run(300); a.equal(w.log.length, n, 'waits for the beacon');
  w.v.VC_Beacon_Light_SW_VAL = 0; w.run(60); a.equal(w.gpu, 0); a.equal(w.log.filter(x => x === 'gpu').length, 1); a.equal(calls(w).filter(x => x === 'Departure').length, 1); a.ok(w.log.indexOf('gpu') < w.log.indexOf('service.trigger Departure')); a.equal(w.v.Animation_FWD_Entry_VAL, 0, 'door closed for the push');
  w.v.ENG1 = w.v.ENG2 = true; w.run(5); a.equal(step(w), S.IDLE);
  w.v.ON_GROUND = false; w.v.SPEED = 300; w.run(60); w.v.ON_GROUND = true; w.v.SPEED = 0; w.run(20); a.equal(w.gpu, 0, 'engines on');
  w.v.ENG1 = w.v.ENG2 = false; w.run(20); a.equal(w.gpu, 0, 'beacon still on'); w.v.VC_Beacon_Light_SW_VAL = 10; w.run(60); a.equal(w.gpu, 1); a.equal(w.log.filter(x => x === 'gpu').length, 2);
});
test('nothing boards while fuel or catering is under way, and passengers follow GSX', () => {
  const w = world(); go(w); w.run(3000, () => step(w) === S.BOARDING); a.equal(w.pax(), 0); a.equal(w.bags(), 0); a.equal(w.fuel(), 8000);
  w.run(3000, () => w.v.FSDT_GSX_NUMPASSENGERS_BOARDING_TOTAL >= 75); w.run(4); a.ok(Math.abs(w.pax() - 75) < 6, w.pax()); a.ok(Math.abs(w.bags() - 1375) < 60, w.bags());
});
test('GSX not running, engines on, beacon on or no plan: says so and touches nothing', () => {
  for (const [v, want, p] of [[{ FSDT_GSX_COUATL_STARTED: 0 }, S.NO_GSX], [{ ENG1: true }, S.NOT_READY], [{ VC_Beacon_Light_SW_VAL: 0 }, S.NOT_READY], [{}, S.NO_PLAN, { Payload_PaxTarget: [2, 0, 0, 0, 0, 0], Fuel_WeightTarget: [0, 0, 0] }]]) { const w = world({ v, p }); go(w); w.run(20); a.equal(step(w), want); a.equal(w.sets, 0); a.deepEqual(w.log, []); }
});
test('Stop puts the plan back on the page and leaves what is on board', () => { const w = world(); go(w); w.run(200); const f = w.fuel(); a.ok(f > 2000 && f < 8000, String(f)); w.v.MAX9_GSX_ASK = 2; w.run(5); a.equal(step(w), S.STOPPED); a.deepEqual(w.p.Fuel_WeightTarget, [3800, 3800, 400]); a.deepEqual(w.p.Payload_PaxTarget, [2, 12, 70, 68, 0, 0]); const n = w.sets; w.run(60); a.equal(w.sets, n); a.equal(w.fuel(), f); });
test('a tablet restart in the middle carries on with the same load', () => { const w = world(); go(w); w.run(3000, () => w.v.FSDT_GSX_NUMPASSENGERS_BOARDING_TOTAL >= 60); w.make(w.saved); a.ok(w.run(3000, () => step(w) === S.LOADED), 'step ' + step(w)); a.deepEqual(w.p.Payload_Pax, [2, 12, 70, 68, 0, 0]); a.equal(w.fuel(), 8000); a.equal(calls(w).length, 3); });
test('no fuel truck or catering at this stand: fuelled without one, boarding still runs', () => { const w = world({ v: { FSDT_GSX_REFUELING_STATE: 2, FSDT_GSX_CATERING_STATE: 2 } }); go(w); a.ok(w.run(3000, () => step(w) === S.LOADED)); a.deepEqual(calls(w), ['Boarding']); a.equal(w.fuel(), 8000); a.equal(w.pax(), 150); });
test('boarding refused: says so and gives the plan back', () => { const w = world({ refuse: 'Boarding' }); go(w); w.run(3000, () => step(w) < 0); a.equal(step(w), S.REFUSED); a.deepEqual(w.p.Payload_PaxTarget, [2, 12, 70, 68, 0, 0]); a.equal(w.pax(), 0); });
test('less fuel wanted than on board, and a plane that already has its fuel', () => { let w = world({ p: { Fuel_Weight: [5000, 5000, 0] } }); go(w); w.run(3000, () => step(w) === S.LOADED); a.equal(w.fuel(), 8000); w = world({ p: { Fuel_Weight: [3800, 3800, 400] } }); go(w); w.run(3000, () => step(w) === S.LOADED); a.deepEqual(calls(w), ['Catering', 'Boarding']); });
test('without Use GSX the beacon does nothing at the gate', () => { const w = world(); w.v.VC_Beacon_Light_SW_VAL = 0; w.run(60); a.deepEqual(w.log, []); a.equal(w.gpu, 1); });
test('arrival leaves a GPU that is connected or not possible alone', () => { for (const g of [1, -1]) { const w = world(); w.gpu = g; w.v.ON_GROUND = false; w.v.SPEED = 200; w.run(5); w.v.ON_GROUND = true; w.v.SPEED = 0; w.run(120); a.deepEqual(w.log, []); } });
