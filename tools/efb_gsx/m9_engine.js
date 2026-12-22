/* MAX 9 mod: the engine choice is LEAP-1B27, 1B28 and 1B28B1. iFly knows three ratings (0 = 1B25, 1 = 1B27, 2 = 1B28) and keeps
   the chosen one per aircraft. The 1B28B1 has the 1B28's sea level rating (EASA E.115), so it runs on iFly's 1B28; that it is a B1
   is kept here per aircraft, and in L:MAX9_ENGINE, which both cockpit tablets share. */
window.M9ENG = (function () {
  /* listed as "LEAP-1B28B" in the FAA registry of December 2026 */
  var B1 = /\b(N27515|N37521|N37531|N37532|N37535|N37540|N37567|N47517|N47524|N716AL|N720AL|N722AL|N935AK|N956AK|N958AK|N976AK|N499AM|N804AM|N891AM)\b/;
  var KEY = 'max9_engine_b1', plane = '', b1 = false, put = null, hold = 0, low = 0, asked = 0;

  function all() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function keep() { if (!plane) return; var o = all(); o[plane] = b1 ? 1 : 0; try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
  /* which aircraft, and B1 or not, in one number: what another aircraft left in the variable doesn't count */
  function id(s) { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 999983; return h + 1; }
  function word() { return id(plane) * 10 + (b1 ? 2 : 1); }
  /* iFly's rating -> which button */
  function show(rate) { rate = Number(rate); return rate === 1 ? 0 : rate === 2 && b1 ? 2 : 1; }
  /* button -> iFly's rating */
  function pick(button) {
    b1 = button === 2; keep(); hold = Date.now() + 1500; if (put && plane) put('MAX9_ENGINE', word());
    return button === 0 ? 1 : 2;
  }
  function sync(vars, set, panel, send) {
    var name = String(vars.TITLE || ''), now = Date.now(); put = set;
    if (!name) return;
    if (name !== plane) { plane = name; low = asked = hold = 0; var o = all(); b1 = o[name] === undefined ? B1.test(name) : !!o[name]; }
    var n = Number(vars.MAX9_ENGINE) || 0;
    if (Math.floor(n / 10) !== id(plane)) set('MAX9_ENGINE', word());
    else if (n !== word() && now > hold) { b1 = n % 10 === 2; keep(); }
    /* an aircraft still on the 1B25 gets the 1B28: parked, engines off, and only when iFly's settings have really been read */
    var read = panel && panel.EngineRate === 0 && Object.keys(panel).some(function (k) { return typeof panel[k] === 'number' && panel[k] > 0; });
    if (!read || !vars.ON_GROUND || vars.ENG1 || vars.ENG2) low = 0;
    else if (!low) low = now;
    else if (now - low > 10000 && now - asked > 10000) { asked = now; send('JS2WASM_PNL_EngineRate', { value1: 2, value2: 0 }); }
  }
  return { show: show, pick: pick, sync: sync };
})();
