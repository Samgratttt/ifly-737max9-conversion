/* MAX 9 mod: the MAX 9 Options app. Its choices live in this tablet's storage and in L:MAX9_OPTIONS, which both cockpit
   tablets share. Later options (such as the AUX tank) get their own group here. */
window.M9OPT = (function () {
  var KEY = 'max9_options', FLEW = 'max9_takeoff', MARK = 4096;
  var GROUPS = [
    ['At the gate', [
      ['gpu', 8, 1, 'Ground power', 'Connected when a flight starts at a gate and after you park. Leaves when the beacon comes on.'],
      ['chocks', 32, 1, 'Chocks and cones', 'Placed after you park, removed before pushback.']]],
    ['GSX', [
      ['catering', 1, 1, 'Catering', 'Part of loading with Use GSX.'],
      ['fast', 2, 0, 'Fast fuelling', 'Four times quicker.'],
      ['tug', 16, 1, 'Beacon calls the pushback', 'After loading with Use GSX.'],
      ['deboard', 4, 1, 'Deboard on arrival', 'Starts when you are parked with the engines and beacon off.']]]];
  var ALL = [].concat.apply([], GROUPS.map(function (g) { return g[1]; })), put = null, el = null, now = null, status = '', working = false;

  function pack(o) { return ALL.reduce(function (n, x) { return n + (o[x[0]] ? x[1] : 0); }, 0); }
  function unpack(n) { var o = {}; ALL.forEach(function (x) { o[x[0]] = (n & x[1]) > 0; }); return o; }
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function write(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function get() {
    if (!now) { var n = parseInt(read(KEY), 10); now = isFinite(n) ? unpack(n) : unpack(ALL.reduce(function (s, x) { return s + (x[2] ? x[1] : 0); }, 0)); }
    return now;
  }
  /* the L:var wins once a tablet has set it in this flight */
  function sync(vars, set) {
    put = set;
    var n = Number(vars.MAX9_OPTIONS) || 0, mine = MARK + pack(get());
    if (!n) set('MAX9_OPTIONS', mine);
    else if (n !== mine && !(sync.wait > Date.now())) { now = unpack(n - MARK); write(KEY, n - MARK); draw(); }
  }
  function flip(id) {
    var o = get(); o[id] = !o[id]; write(KEY, pack(o)); sync.wait = Date.now() + 1500;
    if (put) put('MAX9_OPTIONS', MARK + pack(o));
    draw();
  }
  function say(kind, text) { if (window.Toast) (window.Toast[kind] || window.Toast.success).call(window.Toast, text); }

  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d.success) throw new Error(d.error || 'SimBrief did not answer.');
      return d;
    });
  }
  function tag(x, name) { var m = new RegExp('<' + name + '>\\s*([^<]*?)\\s*</' + name + '>').exec(x || ''); return m ? m[1] : ''; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* newest SimBrief plan into the plane, then GSX */
  function next() {
    var G = window.M9GSXPAGE;
    if (working) return;
    if (!G || !G.alive()) return say('error', 'Load next flight works on the tablets in the MAX 9 cockpit.');
    if (!G.running()) return say('error', 'GSX is not running. Start GSX first.');
    if (G.busy()) return say('error', 'GSX is still working on this flight.');
    var p = G.plane().payload, on = (p.Payload_Pax || []).reduce(function (s, n, i) { return s + (p.Payload_Type[i] === 0 || p.Payload_Type[i] === 1 ? Number(n) || 0 : 0); }, 0);
    if (on > 0) return say('error', 'Passengers are still on board. Deboard them first.');
    working = true; draw();
    var route = '';
    return fetch('/api/simbrief/get-id').then(function (r) { return r.json(); }).then(function (d) {
      if (!d.success || !d.simbrief_id) throw new Error('Enter your SimBrief ID in Navigraph first.');
      return post('/api/simbrief/import', { userid: d.simbrief_id });
    }).then(function (d) {
      var made = Number(tag(d.data, 'time_generated')) * 1000, flew = Number(read(FLEW)) || 0, ap = (d.parsed_data || {}).airports || {};
      if (made && flew && made < flew) throw new Error('SimBrief still has your last flight. Make the next plan, then try again.');
      if (!d.saved_path) throw new Error('The SimBrief plan was not saved.');
      route = ap.origin && ap.destination ? ap.origin.icao + ' to ' + ap.destination.icao : 'Next flight';
      return post('/api/simbrief/load-flightplan', { xml_file_path: d.saved_path });
    }).then(function () { return window.sendMessage('JS2WASM_LOAD_FLIGHTPLAN', { value1: 1 }); })
      .then(function () { return wait(8000); })
      .then(function () { G.start(); say('success', route + ' loaded. GSX is starting.'); })
      .then(null, function (e) { say('error', e.message || 'The next flight could not be loaded.'); })
      .then(function () { working = false; draw(); });
  }

  var CSS = '#m9opt{position:absolute;left:0;right:0;top:0;bottom:0;z-index:900;overflow-y:auto;-webkit-user-select:none;user-select:none;background:#f2f2f7;color:#000;font-family:"Segoe UI",Roboto,sans-serif;padding:4.6vw 0 6vw}' +
    '#m9opt .w{width:91vw;margin:0 auto}#m9opt .c{display:flex;align-items:flex-start}#m9opt .c>div{flex:1 1 0;min-width:0}#m9opt .c>div+div{margin-left:2vw}#m9opt h1{font-size:2.6vw;font-weight:600;margin:0}#m9opt h2{font-size:1.5vw;font-weight:600;margin:2.2vw 0 .7vw;color:#444}' +
    '#m9opt .g{background:#fff;border-radius:1vw;overflow:hidden}#m9opt .r{display:flex;align-items:center;padding:1.15vw 1.6vw;cursor:pointer}#m9opt .r+.r{border-top:1px solid #e3e3e8}' +
    '#m9opt .t{flex:1;padding-right:2vw}#m9opt b{display:block;font-size:1.65vw;font-weight:500}#m9opt small{display:block;font-size:1.25vw;color:#5c5c63;margin-top:.2vw}' +
    '#m9opt i{flex:none;position:relative;width:4.4vw;height:2.6vw;border-radius:1.3vw;background:#d1d1d6;transition:background .2s}#m9opt i:after{content:"";position:absolute;left:.2vw;top:.2vw;width:2.2vw;height:2.2vw;border-radius:50%;background:#fff;transition:transform .2s}' +
    '#m9opt i.on{background:#34c759}#m9opt i.on:after{transform:translateX(1.8vw)}#m9opt button{flex:none;border:0;border-radius:.8vw;background:#007aff;color:#fff;font:500 1.5vw "Segoe UI",Roboto,sans-serif;padding:.8vw 1.8vw;cursor:pointer}#m9opt button[disabled]{background:#b4b4bb}' +
    '#m9opt .s4{flex:none;display:flex;background:#e3e3e8;border-radius:.8vw;padding:.25vw}#m9opt .s4 span{font-size:1.3vw;padding:.7vw 1.1vw;border-radius:.6vw;cursor:pointer}#m9opt .s4 .on{background:#007aff;color:#fff}' +
    '#m9opt .x{position:fixed;left:1.4vw;bottom:1.4vw;background:#007aff}';

  function draw() {
    if (!el) return;
    var o = get(), alive = !!(window.M9GSXPAGE && window.M9GSXPAGE.alive());
    ALL.forEach(function (x) { el.querySelector('[data-o="' + x[0] + '"] i').className = o[x[0]] ? 'on' : ''; });
    if (window.M9DOOR) {
      var d = window.M9DOOR.get(), own = window.M9DOOR.own();
      window.M9DOOR.ORDER.forEach(function (n) { el.querySelector('[data-d="' + n + '"]').className = n === d ? 'on' : ''; });
      el.querySelector('.d').textContent = d ? (d === own ? 'Same as the real aircraft.' : 'The real aircraft: ' + window.M9DOOR.NAMES[own].toLowerCase() + '.') : 'Works on the tablets in the MAX 9 cockpit.';
    }
    var b = el.querySelector('.n'); b.disabled = working || !!status; b.textContent = working ? 'Loading plan' : 'Load next flight';
    var s = status || (alive ? 'Gets your newest SimBrief plan, sends it to the plane and starts Use GSX.' : 'Works on the tablets in the MAX 9 cockpit.');
    if (el.querySelector('.s').textContent !== s) el.querySelector('.s').textContent = s;
  }
  /* the cockpit tablet has no wheel and no touch scrolling: a drag moves the page, and does not press what it started on */
  function drag(box) {
    var y0 = 0, top = 0, down = false, moved = false;
    box.addEventListener('mousedown', function (e) { down = true; moved = false; y0 = e.clientY; top = box.scrollTop; });
    box.addEventListener('mousemove', function (e) {
      if (!down) return;
      if (e.buttons === 0) { down = false; return; }
      if (Math.abs(e.clientY - y0) > 8) moved = true;
      if (moved) box.scrollTop = top - (e.clientY - y0);
    });
    box.addEventListener('mouseup', function () { down = false; });
    box.addEventListener('click', function (e) { if (moved) { moved = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  }
  function open() {
    if (el) return;
    if (!document.getElementById('m9optcss')) { var c = document.createElement('style'); c.id = 'm9optcss'; c.textContent = CSS; document.head.appendChild(c); }
    el = document.createElement('div'); el.id = 'm9opt';
    var parts = GROUPS.map(function (g) {
      return '<h2>' + g[0] + '</h2><div class="g">' + g[1].map(function (x) { return '<div class="r" data-o="' + x[0] + '"><div class="t"><b>' + x[3] + '</b><small>' + x[4] + '</small></div><i></i></div>'; }).join('') + '</div>';
    });
    parts.push(window.M9DOOR ? '<h2>Aircraft</h2><div class="g"><div class="r"><div class="t"><b>Mid-cabin door</b><small class="d"></small></div><div class="s4">' + window.M9DOOR.ORDER.map(function (n) { return '<span data-d="' + n + '">' + window.M9DOOR.NAMES[n] + '</span>'; }).join('') + '</div></div></div>' : '', '<h2>Turnaround</h2><div class="g"><div class="r"><div class="t"><b>Next flight</b><small class="s"></small></div><button class="n">Load next flight</button></div></div>');
    el.innerHTML = '<div class="w"><h1>MAX 9 Options</h1><div class="c"><div>' + parts[0] + parts[2] + '</div><div>' + parts[1] + parts[3] + '</div></div></div><button class="x">Home</button>';
    drag(el);
    el.addEventListener('click', function (e) {
      var t = e.target.closest('[data-o]'), d = e.target.closest('[data-d]');
      if (d) return window.M9DOOR.pick(d.getAttribute('data-d'));
      if (t) flip(t.getAttribute('data-o')); else if (e.target.closest('.n')) next(); else if (e.target.closest('.x')) close();
    });
    document.getElementById('app').appendChild(el); draw();
  }
  if (window.M9DOOR) window.M9DOOR.onchange(draw);
  function close() { if (el) { el.parentNode.removeChild(el); el = null; } }

  /* the icon is on iFly's home screen, but iFly's code must not go looking for a module of that name */
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('.app-icon[data-module="max9options"]');
    if (!t || (typeof isSortableMode !== 'undefined' && isSortableMode)) return;
    e.stopPropagation(); e.preventDefault(); open();
  }, true);
  /* the tablet's own home key */
  document.addEventListener('DOMContentLoaded', function () {
    var home = window.returnToHomeScreen;
    if (home) window.returnToHomeScreen = function () { close(); return home.apply(this, arguments); };
  });

  return { get: get, sync: sync, open: open, close: close, next: next, pack: pack, unpack: unpack,
    takeoff: function () { write(FLEW, String(Date.now())); },
    show: function (s) { if (s !== status) { status = s; draw(); } } };
})();
