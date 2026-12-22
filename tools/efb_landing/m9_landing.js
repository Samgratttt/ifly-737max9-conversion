/* MAX 9 mod: landing calculator. iFly's distances follow Boeing's MAX 8 chart and its weight limit is the same for every
   flap setting. Here the distance is raised to Boeing's MAX 9 chart, and the limit is worked out for the flaps chosen.
   Charts: boeing_landing.json (window.M9LD_CHART). iFly's own answers: ifly_answers.json. Limits are never raised. */
window.M9LD = (function () {
  var LB = 2.20462, FT = 0.3048;
  /* iFly, dry, sea level, 15 C, max autobrake: metres at these weights */
  var IFLY = { kg: [50000, 56000, 62000, 68000, 74000], 15: [1345, 1465, 1585, 1699, 1807], 30: [1250, 1364, 1478, 1586, 1688], 40: [1170, 1272, 1374, 1482, 1596] };
  var WET = 1.15, ALT = 0.84;   /* both from the charts */

  /* straight lines between points, carried on past both ends */
  function line(xs, ys, x) {
    var i = 1; while (i < xs.length - 1 && x > xs[i]) i++;
    return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
  }
  function chart() { return window.M9LD_CHART; }
  function need(flaps, kg) { var c = chart(); return line(c.klb.max9, c.max9[flaps], kg * LB / 1000) * 1000 * FT; }
  function heaviest(flaps, m) { var c = chart(); return line(c.max9[flaps], c.klb.max9, m / FT / 1000) * 1000 / LB; }

  /* how much longer than dry, sea level, no wind. Wind as iFly answers it: 10 kt ahead 4% less, 10 kt behind 16% more */
  function factor(v) {
    var alt = Math.max(0, v[0] + (1013.25 - v[6]) * 27), sigma = Math.pow(1 - 6.8756e-6 * alt, 4.2559), w = v[4];
    return (v[2] === 1 ? WET : 1) * (1 + ALT * (1 / sigma - 1)) * (w >= 0 ? 1 - 0.0043 * Math.min(w, 40) : 1 - 0.0165 * w);
  }
  function fix(cmd, l) {
    var v = cmd && cmd.values, out = Object.assign({}, l), f = v && v[7];
    if (!v || !chart().max9[f]) return out;
    if (cmd.type === 'JS2WASM_PERF_LANDING_DISPATCH' && l.maxLandingWeight > 0 && v[1] > 0) {
      out.maxLandingWeight = Math.max(0, Math.min(l.maxLandingWeight, heaviest(f, v[1] / factor(v))));
    }
    if (cmd.type === 'JS2WASM_PERF_LANDING_ENROUTE' && l.landingDistance > 0 && v[15] <= 1) {
      out.landingDistance = l.landingDistance * Math.max(1, need(f, v[12]) / line(IFLY.kg, IFLY[f], v[12]));
    }
    return out;
  }

  /* iFly reads its answer 160 ms after asking, sometimes still the previous one: wait for three data updates */
  var ticks = 0;
  if (window.addEventListener) window.addEventListener('iflyDataUpdated', function () { ticks++; });
  function handle(page) {
    var cmd = page._m9cmd;
    if (!cmd || !/^JS2WASM_PERF_LANDING_/.test(cmd.type)) return false;
    var since = ticks, t0 = Date.now(), tab = page.currentTab;
    (function look() {
      if (ticks - since < 3 && Date.now() - t0 < 1500) return void setTimeout(look, 20);
      if (page._m9cmd !== cmd || page.currentTab !== tab) return;
      var l = window.perfResultListener.currentPerfData.landing, r = l;
      if (!page.isNullPerfError(l.lastError)) return page.showCalculationErrorPopup(l.lastError, l.lastErrorMessage || 'Calculation failed');
      try { r = fix(cmd, l); } catch (e) { if (window.console) console.error('MAX 9 landing:', e); }
      page.displayLandingResults(r);
    })();
    return true;
  }
  return { fix: fix, handle: handle, need: need, heaviest: heaviest, factor: factor };
})();
