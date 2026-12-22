/* MAX 9 mod: GSX. The turnaround itself, without any page or simulator in it, so it can be tested.
   The captain's tablet runs it. tick() is called twice a second with what the simulator says.
   io.plane()            iFly's tablet data {payload, ground_support}
   io.send(cmd, a, b)    one of iFly's own tablet commands
   io.gsx(verb, args)    a GSX Remote API command; the answer comes to answer(ok, code)
   io.set(name, value)   an L:var from the short list the loader allows
   io.opts()             the choices made in MAX 9 Options
   io.takeoff()          told when the plane leaves the ground
   io.save(plan)         kept so a tablet restart in the middle doesn't lose the load */
window.M9GSX = (function () {
  var S = { IDLE: 0, START: 1, FUEL: 2, CATERING: 3, BOARDING: 4, LOADED: 5, PUSH: 6, DEBOARD: 7, EMPTY: 8,
            NO_GSX: -1, NOT_READY: -2, STOPPED: -3, REFUSED: -4, NO_PLAN: -5 };
  var MIN = 60000;
  var CHOCKS = ['Chocks_L_MLG', 'Chocks_R_MLG', 'Chocks_NLG'], CONES = ['SafetyCone_ENG1', 'SafetyCone_ENG2', 'SafetyCone_WING1', 'SafetyCone_WING2', 'SafetyCone_APU'];
  function busy(s) { return s >= S.START && s <= S.BOARDING || s === S.DEBOARD; }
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
    var step = S.IDLE, plan = saved || null, v = {}, t = 0, since = 0, last = 0, asked = 0, tries = 0, called = false, taken = false;
    var refused = false, shown = '', sentPax = -1, sentCargo = -1, doors = {}, beacon = false, onValue = null, gpuAt = -1e9, flown = false, share = 0, pressed = {}, first = null;

    function go(s) { step = s; since = t; asked = 0; tries = 0; called = false; taken = false; refused = false; share = 0; tell(0); }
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

    /* chocks and cones: the same toggles, each with its own state. Chocks only leave while the parking brake holds. */
    function gear(on) {
      if (!io.opts().chocks) return true;
      var g = io.plane().ground_support || {}, brake = v.VC_Parking_Brake_SW_VAL > 0;
      return CHOCKS.concat(CONES).filter(function (n) {
        if (Number(g['GND_' + n + '_Display_Staus']) !== (on ? 0 : 1) || (!on && !brake && CHOCKS.indexOf(n) >= 0)) return false;
        if (!(t - pressed[n] < 15000)) { pressed[n] = t; io.send('JS2WASM_GND_' + n, 0); }
        return true;
      }).length === 0;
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
      if (state >= 4) { called = taken = true; return true; }
      if (called && t - asked < 45000) return true;
      if (tries >= 4) return null;
      if (t - asked > 8000 || !tries) {
        if (state === 1) { io.gsx('service.trigger', { service: service }); called = !refused; refused = false; asked = t; tries++; }
        else { asked = t; tries++; }
      }
      return false;
    }

    /* what is planned but not due yet, and the fuel on board, stay as they are when a load is sent */
    function holdFuel() { (io.plane().payload.Fuel_Weight || []).forEach(function (kg, i) { io.send('JS2WASM_WTBL_Set_Fuel', Math.round(Number(kg) || 0), i); }); }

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
      (plan.keep || plan.want).forEach(function (z) { put(z, z.n); });
      io.set('FSDT_GSX_DISABLE_DOORS_MSG', 0);
      plan = null; io.save(null);
    }
    function stop(why) { giveBack(); go(why); }

    function fuel() {
      var goal = sum(plan.fuel), rate = 2 * (io.opts().fast ? 120 : 30), now = plan.fuelNow === undefined ? plan.fuelFrom : plan.fuelNow, state = v.FSDT_GSX_REFUELING_STATE;
      if (Math.abs(goal - plan.fuelFrom) < 50) return go(S.CATERING);
      var done = Math.abs(goal - now) < 1, c = done ? true : call('Refueling', state);
      if (!done && (c === null || state === 6 || (state === 5 && (v.FSDT_GSX_FUELHOSE_CONNECTED || t - (plan.truckAt || (plan.truckAt = t)) > 4 * MIN)))) {
        if (c === null || state === 6) now = goal;                       /* no truck to be had here: fuel without one */
        else if (t - last >= 2000) { now += Math.max(-rate, Math.min(rate, goal - now)); last = t; }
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
      if (!io.opts().catering) return go(S.BOARDING);
      var state = v.FSDT_GSX_CATERING_STATE, c = state === 6 || (taken && state < 4) ? null : call('Catering', state);
      if (state === 6 || c === null || t - since > 25 * MIN) go(S.BOARDING);
    }

    function boarding() {
      if (taken && v.FSDT_GSX_BOARDING_STATE < 4) return stop(S.STOPPED);   /* cancelled in GSX's own menu */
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
      if (beacon && (io.opts().tug || io.opts().gpu)) go(S.PUSH);
    }

    function push() {
      if (!v.ON_GROUND || v.ENG1 || v.ENG2 || v.FSDT_GSX_DEPARTURE_STATE === 6) { io.set('FSDT_GSX_DISABLE_DOORS_MSG', 0); return go(S.IDLE); }
      if (!beacon && !called) return go(S.LOADED);
      var o = io.opts(), clear = gear(false), off = !o.gpu || gpu(false);
      if (!(clear && off) && t - since < 40000) return;
      if (!o.tug) return;
      if (call('Departure', v.FSDT_GSX_DEPARTURE_STATE) === null) { io.set('FSDT_GSX_DISABLE_DOORS_MSG', 0); go(S.REFUSED); }
    }

    /* a flight that begins parked at a gate begins with the GPU connected, once */
    function begin() {
      if (v.MAX9_GSX_INIT) return;
      if (first === null) first = t;
      var over = !parked() || beacon || v.ON_RUNWAY || !io.opts().gpu || t - first > 3 * MIN;
      if (over || (t - first > 10000 && gpu(true))) io.set('MAX9_GSX_INIT', 1);
    }

    /* after a flight: parked, engines off, beacon off */
    function arrival() {
      if (!v.ON_GROUND && v.SPEED > 50) { if (!flown) io.takeoff(); flown = true; if (step === S.EMPTY) go(S.IDLE); }
      if (!flown || !parked() || beacon || !(v.VC_Parking_Brake_SW_VAL > 0 || v.CHOCKS)) { first = flown ? null : first; return; }
      if (first === null) first = t;
      var o = io.opts(), ready = gear(true), on = !o.gpu || gpu(true);
      if (!(ready && on) && t - first < 40000) return;
      flown = false;
      if (o.deboard && v.FSDT_GSX_COUATL_STARTED) leave();
    }
    function leave() {
      var p = io.plane().payload || {}, from = zones(p, false), want = zones(p, true);
      if (!total(from, true) && !total(from, false)) return;
      /* a next flight already entered on the page comes back once this one is off */
      var next = want.some(function (z, k) { return Math.abs(z.n - from[k].n) > 1; });
      plan = { fuel: next ? (p.Fuel_WeightTarget || []).map(Number) : null, from: from, want: from.map(function (z) { return { i: z.i, pax: z.pax, n: 0 }; }), keep: next ? want : null };
      io.save(plan); sentPax = sentCargo = -1;
      io.set('FSDT_GSX_DISABLE_DOORS_MSG', 1);
      io.set('FSDT_GSX_NUMPASSENGERS', total(from, true));
      io.gsx('handler.set', { target: 'gate', name: 'autoSelectOperator', value: true });
      go(S.DEBOARD);
    }
    function deboarding() {
      var state = v.FSDT_GSX_DEBOARDING_STATE, over = taken && (state === 6 || state === 1);
      if (taken && (state === 2 || state === 3)) return endDeboard(S.STOPPED);
      if (state === 6 && !taken) { if (t - since > MIN) endDeboard(S.REFUSED); return; }   /* still the last flight's */
      if (!over && call('Deboarding', state) === null) return endDeboard(S.REFUSED);
      var all = total(plan.from, true), pax = over ? 1 : state === 5 && all ? clamp((v.FSDT_GSX_NUMPASSENGERS_DEBOARDING_TOTAL || 0) / all) : 0;
      var bags = over ? 1 : state === 5 ? clamp((v.FSDT_GSX_DEBOARDING_CARGO_PERCENT || 0) / 100) : 0;
      pax = Math.max(pax, sentPax); bags = Math.max(bags, sentCargo);
      if ((pax !== sentPax || bags !== sentCargo) && (pax || bags) && (over || t - last >= 3000)) {
        holdFuel();
        plan.from.forEach(function (z) { put(z, z.n * (1 - (z.pax ? pax : bags))); });
        load(); last = t; sentPax = pax; sentCargo = bags;
      }
      share = Math.max(share, all ? (pax + bags) / 2 : bags);
      tell(100 * share);
      if (over) endDeboard(S.EMPTY);
    }
    function endDeboard(s) {
      if (plan.keep) { plan.fuel.forEach(function (kg, i) { io.send('JS2WASM_WTBL_Set_Fuel', Math.round(kg), i); }); plan.keep.forEach(function (z) { put(z, z.n); }); }
      io.set('FSDT_GSX_DISABLE_DOORS_MSG', 0); plan = null; io.save(null); go(s);
    }

    return {
      S: S,
      step: function () { return step; },
      answer: function (ok) { if (!ok) { refused = true; called = false; } },
      tick: function (vars, now) {
        v = vars; t = now; watchBeacon();
        var ask = v.MAX9_GSX_ASK; if (ask) io.set('MAX9_GSX_ASK', 0);
        if (ask === 2) { if (step === S.DEBOARD) endDeboard(S.STOPPED); else if (step > 0) stop(S.STOPPED); return; }
        if (ask === 1 && (step <= 0 || step === S.LOADED || step === S.EMPTY)) { start(); return; }
        /* this page was opened again in the middle */
        if (step === S.IDLE && plan && busy(v.MAX9_GSX_STEP) && v.MAX9_GSX_STEP !== S.START) go(v.MAX9_GSX_STEP);
        else if (step === S.IDLE && (v.MAX9_GSX_STEP === S.LOADED || v.MAX9_GSX_STEP === S.PUSH) && !shown) go(v.MAX9_GSX_STEP);
        if (busy(step) && (!v.FSDT_GSX_COUATL_STARTED || !parked())) { var why = v.FSDT_GSX_COUATL_STARTED ? S.NOT_READY : S.NO_GSX; return step === S.DEBOARD ? endDeboard(why) : stop(why); }
        if (step >= S.FUEL && step <= S.DEBOARD) openDoors();
        if (step === S.FUEL) fuel();
        else if (step === S.CATERING) catering();
        else if (step === S.BOARDING) boarding();
        else if (step === S.LOADED) loaded();
        else if (step === S.PUSH) push();
        else if (step === S.DEBOARD) deboarding();
        if (!busy(step)) { begin(); arrival(); }
      }
    };
  }
  return { create: create, S: S, busy: busy };
})();
