/* MAX 9 mod: the mid cabin exit. Each aircraft starts with what the real one has (same list as the installer's spec.js); another
   choice is kept per aircraft here, and in L:MAX9_DOOR, which the 3D models read (last digit) and both cockpit tablets share. */
window.M9DOOR = (function () {
  var KEY = 'max9_doors', NAMES = { 1: 'Plug', 2: 'Exit door', 3: 'Deactivated', 4: 'Off' }, ORDER = [1, 2, 3, 4], plane = '', now = 1, put = null, hold = 0, changed = null;
  function real(title) {
    return /\b((PH|PK|5H)-[A-Z]{3}|UP-B\d{4})\b/.test(title) ? 2 : /\b(A6|TF|TC)-[A-Z]{3}\b/.test(title) || /\bHP-990[1-8][A-Z]{3}\b/.test(title) ? 3 : 1;
  }
  function all() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  /* only what differs from the real aircraft is stored */
  function keep() { if (!plane) return; var o = all(); if (now === real(plane)) delete o[plane]; else o[plane] = now; try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
  /* which aircraft and which door in one number: what another aircraft left in the variable doesn't count */
  function id(s) { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 999983; return h + 1; }
  /* art that crosses the door: the wall beside the plug's window then wears the livery's own small picture (5 in the models) */
  function art(title) { return /\bN(933AK|710AL|985AK)\b/.test(title); }
  function word() { return id(plane) * 10 + (now === 1 && art(plane) ? 5 : now); }
  function tell() { if (changed) changed(); }
  function pick(n) { n = Number(n); if (!NAMES[n] || !plane) return; now = n; keep(); hold = Date.now() + 1500; if (put) put('MAX9_DOOR', word()); tell(); }
  function sync(vars, set) {
    var name = String(vars.TITLE || ''); put = set;
    if (!name) return;
    if (name !== plane) { plane = name; hold = 0; var o = all()[name]; now = NAMES[o] ? o : real(name); tell(); }
    var n = Number(vars.MAX9_DOOR) || 0;
    if (Math.floor(n / 10) !== id(plane) || !NAMES[n % 10] && n !== word()) set('MAX9_DOOR', word());
    else if (n !== word() && Date.now() > hold) { now = n % 10; keep(); tell(); }
  }
  return { NAMES: NAMES, ORDER: ORDER, real: real, pick: pick, sync: sync, get: function () { return plane ? now : 0; }, own: function () { return plane ? real(plane) : 0; }, onchange: function (f) { changed = f; } };
})();
