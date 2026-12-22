/* MAX 9 mod: GSX. The turnaround itself, without any page or simulator in it, so it can be tested.
   The captain's tablet runs it. tick() is called twice a second with what the simulator says.
   io.plane()            iFly's tablet data {payload, ground_support}
   io.send(cmd, a, b)    one of iFly's own tablet commands
   io.gsx(verb, args)    a GSX Remote API command; the answer comes to answer(ok, code)
   io.set(name, value)   an L:var from the short list the loader allows
   io.save(plan)         kept so a tablet restart in the middle doesn't lose the load */
window.M9GSX = (function () {
  var S = { IDLE: 0, START: 1, FUEL: 2, CATERING: 3, BOARDING: 4, LOADED: 5, PUSH: 6,
            NO_GSX: -1, NOT_READY: -2, STOPPED: -3, REFUSED: -4, NO_PLAN: -5 };
  var KG_PER_SEC = 30, MIN = 60000;
  var DOORS = [
    ['FSDT_GSX_AIRCRAFT_EXIT_1_TOGGLE', 'Animation_FWD_Entry_VAL', 'JS2WASM_DOOR_L_FWD'],
    ['FSDT_GSX_AIRCRAFT_EXIT_4_TOGGLE', 'Animation_AFT_Entry_VAL', 'JS2WASM_DOOR_L_AFT'],
    ['FSDT_GSX_AIRCRAFT_SERVICE_1_TOGGLE', 'Animation_FWD_Service_VAL', 'JS2WASM_DOOR_R_FWD'],
    ['FSDT_GSX_AIRCRAFT_SERVICE_2_TOGGLE', 'Animation_AFT_Service_VAL', 'JS2WASM_DOOR_R_AFT'],
    ['FSDT_GSX_AIRCRAFT_CARGO_1_TOGGLE', 'Animation_FWD_Cargo_VAL', 'JS2WASM_DOOR_CARGO_FWD'],
    ['FSDT_GSX_AIRCRAFT_CARGO_2_TOGGLE', 'Animation_AFT_Cargo_VAL', 'JS2WASM_DOOR_CARGO_AFT']];

  function sum(a) { return (a || []).reduce(function (t, x) { return t + (Number(x) || 0); }, 0); }
  function clamp(x) { return Math.max(0, Math.min(1, x)); }

  function create(io, saved) {
    var step = S.IDLE, plan = saved || null, v = {}, t = 0, since = 0, last = 0, asked = 0, tries = 0, called = false, busy = false;
    var refused = false, shown = '', sentPax = -1, sentCargo = -1, doors = {}, beacon = false, onValue = null, gpuAt = -1e9, flown = false, share = 0;

    function go(s) { step = s; since = t; asked = 0; tries = 0; called = false; busy = false; refused = false; share = 0; tell(0); }
    function tell(pct) {
      pct = Math.round(pct);
      if (shown !== step + '/' + pct) { shown = step + '/' + pct; io.set('MAX9_GSX_STEP', step); io.set('MAX9_GSX_PCT', pct); }
    }
    function zones(p, want) {
      var out = [];
      (p.Payload_Type || []).forEach(function (type, i) {
        if (type === 0 || type === 1) out.push({ i: i, pax: true, n: Number((want ? p.Payload_PaxTarget : p.Payload_Pax)[i]) || 0 });
        if (type === 3) out.push({ i: i, pax: false, n: Number((want ? p.Payload_WeightTarget : p.Payload_Weight)[i]) || 0 });
      });
      return out;
    }
    function put(z, n) { io.send(z.pax ? 'JS2WASM_WTBL_Set_Pax' : 'JS2WASM_WTBL_Set_Cargo', Math.round(n), z.i); }
    function total(list, pax) { return sum(list.filter(function (z) { return z.pax === pax; }).map(function (z) { return z.n; })); }
    function load() { io.send('JS2WASM_WTBL_Set', 0); }

    function parked() {
      return v.ON_GROUND && v.SPEED < 0.5 && !v.ENG1 && !v.ENG2;
    }
    /* 1 connected, 0 not, -1 not possible here */
    function gpuState() { return Number((io.plane().ground_support || {}).GND_CART_ELEC_Staus); }
    /* iFly's button is a toggle: only press it when the GPU isn't already as wanted, and give it time */
    function gpu(on) {
      var s = gpuState();
      if ((s > 0) === on) return true;
      if (s >= 0 && t - gpuAt > 15000) { gpuAt = t; io.send('JS2WASM_GND_CART_ELEC', 0); }
      return false;
    }

    /* The switch's own value doesn't say which end is on, so it is learned from the light flashing. */
    function watchBeacon() {
      if (v.BEACON_SEEN) onValue = v.BEACON_ON_VAL;
      beacon = onValue !== null && v.VC_Beacon_Light_SW_VAL === onValue;
    }

    /* GSX says which door it is waiting for. A moving door is left alone, and one press gets 25 s to work. */
    function openDoors() {
      DOORS.forEach(function (d) {
        var at = Number(v[d[1]]) || 0, m = doors[d[0]] || (doors[d[0]] = { at: at, wait: 0, pressed: -1e9 }), moving = at !== m.at;
        m.at = at;
        m.wait = Number(v[d[0]]) === 1 && !moving ? m.wait + 1 : 0;
        if (m.wait >= 4 && t - m.pressed > 25000) { m.pressed = t; m.wait = 0; io.send(d[2], 0); }
      });
    }

    /* Asks for a service until GSX has taken it. True once it is on its way, false while asking, null if it can't be had. */
    function call(service, state) {
      if (state >= 4) { called = busy = true; return true; }
      if (called && t - asked < 45000) return true;
      if (tries >= 4) return null;
      if (t - asked > 8000 || !tries) {
        if (state === 1) { io.gsx('service.trigger', { service: service }); called = !refused; refused = false; asked = t; tries++; }
        else { asked = t; tries++; }
      }
      return false;
    }

    function start() {
      var p = io.plane().payload || {};
      if (!v.FSDT_GSX_COUATL_STARTED) return go(S.NO_GSX);
      if (!parked() || beacon) return go(S.NOT_READY);
      if (!p.Payload_Type || !p.Fuel_WeightTarget) return go(S.NO_PLAN);
      plan = { fuel: (p.Fuel_WeightTarget || []).map(function (x) { return Number(x) || 0; }), fuelFrom: sum(p.Fuel_Weight), want: zones(p, true), from: zones(p, false) };
      if (!sum(plan.fuel) && !total(plan.want, true)) { plan = null; return go(S.NO_PLAN); }
      io.save(plan);
      /* loading sends everything at once, so what isn't due yet is held at what is on board now */
      plan.from.forEach(function (z) { put(z, z.n); });
      sentPax = sentCargo = -1;
      io.set('FSDT_GSX_DISABLE_DOORS_MSG', 1);
      io.set('FSDT_GSX_NUMPASSENGERS', total(plan.want, true));
      io.gsx('handler.set', { target: 'aircraft', name: 'refueling', value: false });
      io.gsx('handler.set', { target: 'gate', name: 'autoSelectOperator', value: true });
      go(S.FUEL);
    }

    /* puts the plan back on the tablet's page, so the normal Load Aircraft choices work again */
    function giveBack() {
      if (!plan) return;
      plan.fuel.forEach(function (kg, i) { io.send('JS2WASM_WTBL_Set_Fuel', Math.round(kg), i); });
      plan.want.forEach(function (z) { put(z, z.n); });
      io.set('FSDT_GSX_DISABLE_DOORS_MSG', 0);
      plan = null; io.save(null);
    }
    function stop(why) { giveBack(); go(why); }

    function fuel() {
      var goal = sum(plan.fuel), now = plan.fuelNow === undefined ? plan.fuelFrom : plan.fuelNow, state = v.FSDT_GSX_REFUELING_STATE;
      if (Math.abs(goal - plan.fuelFrom) < 50) return go(S.CATERING);
      var done = Math.abs(goal - now) < 1, c = done ? true : call('Refueling', state);
      if (!done && (c === null || state === 6 || (state === 5 && (v.FSDT_GSX_FUELHOSE_CONNECTED || t - (plan.truckAt || (plan.truckAt = t)) > 4 * MIN)))) {
        if (c === null || state === 6) now = goal;                       /* no truck to be had here: fuel without one */
        else if (t - last >= 2000) { now += Math.max(-2 * KG_PER_SEC, Math.min(2 * KG_PER_SEC, goal - now)); last = t; }
        else return;
        plan.fuelNow = now;
        if (Math.abs(goal - now) < 1) { plan.fuelNow = goal; plan.fuelAt = t; plan.fuel.forEach(function (kg, i) { io.send('JS2WASM_WTBL_Set_Fuel', Math.round(kg), i); }); }
        else io.send('JS2WASM_WTBL_Set_Fuel', Math.round(now), -1);
        load(); io.save(plan);
      }
      tell(100 * clamp((now - plan.fuelFrom) / (goal - plan.fuelFrom)));
      if (done && (state !== 5 && state !== 4 || t - (plan.fuelAt || since) > 5 * MIN)) go(S.CATERING);
    }

    function catering() {
      var state = v.FSDT_GSX_CATERING_STATE, c = state === 6 || (busy && state < 4) ? null : call('Catering', state);
      if (state === 6 || c === null || t - since > 25 * MIN) go(S.BOARDING);
    }

    function boarding() {
      if (busy && v.FSDT_GSX_BOARDING_STATE < 4) return stop(S.STOPPED);   /* cancelled in GSX's own menu */
      var state = v.FSDT_GSX_BOARDING_STATE, c = state === 6 ? true : call('Boarding', state), all = total(plan.want, true);
      if (c === null) return stop(S.REFUSED);
      var over = state === 6;
      var pax = over ? 1 : all ? clamp((v.FSDT_GSX_NUMPASSENGERS_BOARDING_TOTAL || 0) / all) : 0;
      var bags = over ? 1 : state === 5 ? clamp((v.FSDT_GSX_BOARDING_CARGO_PERCENT || 0) / 100) : 0;
      if (state < 5) pax = 0;                                            /* the counters still hold the last flight */
      pax = Math.max(pax, sentPax); bags = Math.max(bags, sentCargo);
      if (pax !== sentPax || bags !== sentCargo) if (over || t - last >= 3000) {
        plan.want.forEach(function (z, k) { put(z, plan.from[k].n + (z.n - plan.from[k].n) * (z.pax ? pax : bags)); });
        load(); last = t; sentPax = pax; sentCargo = bags;
      }
      share = Math.max(share, all ? (pax + bags) / 2 : bags);
      tell(100 * share);
      if (over) { plan = null; io.save(null); go(S.LOADED); }
    }

    function loaded() {
      if (!v.ON_GROUND || v.SPEED > 3 || v.ENG1 || v.ENG2) { io.set('FSDT_GSX_DISABLE_DOORS_MSG', 0); return go(S.IDLE); }
      if (beacon) { go(S.PUSH); }
    }

    function push() {
      if (!v.ON_GROUND || v.ENG1 || v.ENG2 || v.FSDT_GSX_DEPARTURE_STATE === 6) { io.set('FSDT_GSX_DISABLE_DOORS_MSG', 0); return go(S.IDLE); }
      if (!beacon && !called) return go(S.LOADED);
      if (!gpu(false) && t - since < 40000) return;
      if (call('Departure', v.FSDT_GSX_DEPARTURE_STATE) === null) { io.set('FSDT_GSX_DISABLE_DOORS_MSG', 0); go(S.REFUSED); }
    }

    /* after a flight: parked, engines off, beacon off */
    function arrival() {
      if (!v.ON_GROUND && v.SPEED > 50) flown = true;
      if (flown && v.FSDT_GSX_COUATL_STARTED && parked() && !beacon && (v.VC_Parking_Brake_SW_VAL > 0 || v.CHOCKS) && gpu(true)) flown = false;
    }

    return {
      S: S,
      step: function () { return step; },
      answer: function (ok) { if (!ok) { refused = true; called = false; } },
      tick: function (vars, now) {
        v = vars; t = now; watchBeacon();
        var ask = v.MAX9_GSX_ASK; if (ask) io.set('MAX9_GSX_ASK', 0);
        if (ask === 2) { if (step > 0) stop(S.STOPPED); return; }
        if (ask === 1 && (step <= 0 || step === S.LOADED)) { start(); return; }
        /* this page was opened again in the middle */
        if (step === S.IDLE && plan && v.MAX9_GSX_STEP >= S.FUEL && v.MAX9_GSX_STEP <= S.BOARDING) go(v.MAX9_GSX_STEP);
        else if (step === S.IDLE && (v.MAX9_GSX_STEP === S.LOADED || v.MAX9_GSX_STEP === S.PUSH) && !shown) go(v.MAX9_GSX_STEP);
        if (step >= S.FUEL && step <= S.BOARDING && !v.FSDT_GSX_COUATL_STARTED) return stop(S.NO_GSX);
        if (step >= S.FUEL && step <= S.BOARDING && !parked()) return stop(S.NOT_READY);
        if (step >= S.FUEL) openDoors();
        if (step === S.FUEL) fuel();
        else if (step === S.CATERING) catering();
        else if (step === S.BOARDING) boarding();
        else if (step === S.LOADED) loaded();
        else if (step === S.PUSH) push();
        arrival();
      }
    };
  }
  return { create: create, S: S };
})();
