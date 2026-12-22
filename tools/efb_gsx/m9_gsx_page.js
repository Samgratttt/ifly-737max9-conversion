/* MAX 9 mod: GSX on the tablet. Joins the turnaround (m9_gsx.js) to the page, GSX and the cockpit loader (EFB_iFly.js),
   which sends the simulator's variables here and sets the few it allows. */
(function () {
  var TEXT = {
    '1': 'Calling GSX', '2': 'Refuelling', '3': 'Catering', '4': 'Boarding', '5': 'GSX done', '6': 'Pushback', '7': 'Deboarding', '8': 'Everyone is off',
    '-1': 'GSX is not running. Start GSX, then choose Use GSX again.',
    '-2': 'GSX needs the plane parked, with both engines and the beacon off.',
    '-3': 'GSX loading stopped.',
    '-4': 'GSX refused the request. Open the GSX menu to see why.',
    '-5': 'Enter fuel and passengers first, then choose Use GSX.'
  };
  var vars = null, heard = 0, brain = null, ws = null, port = 0, ready = false, queue = [], n = 0, out = Promise.resolve(), said = null;

  function captain() { return /[?&]efb_instance=efb1\b/i.test(location.search); }
  function set(name, value) { if (window.parent !== window) window.parent.postMessage({ m9gsx: 'set', name: name, value: value }, '*'); }

  /* iFly's commands go one after the other: its page takes any answer for the answer to the latest one */
  function send(cmd, a, b) {
    out = out.then(function () {
      return window.sendMessage(cmd, { value1: a || 0, value2: b || 0 });
    }).then(null, function (e) { if (window.console) console.warn('MAX 9 GSX:', cmd, e && e.message); });
  }

  function connect() {
    var p = Number(vars && vars.FSDT_GSX_REMOTE_PORT) || 8744;
    if (ws && ws.readyState < 2 && p === port) return;
    port = p; ready = false;
    var s = ws = new WebSocket('ws://127.0.0.1:' + p);
    s.onopen = function () { ready = true; queue.splice(0).forEach(function (m) { s.send(m); }); };
    s.onclose = function () { if (ws === s) { ws = null; ready = false; } };
    s.onmessage = function (e) {
      var m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.type === 'result' && /^m9-service/.test(m.id || '') && brain) brain.answer(m.ok);
    };
  }
  function gsx(verb, args) {
    var m = JSON.stringify({ type: 'command', id: 'm9-' + verb + '-' + (++n), verb: verb, args: args });
    connect();
    if (ready) ws.send(m); else { queue.push(m); if (queue.length > 6) queue.shift(); }
  }

  var KEY = 'max9_gsx_plan';
  function save(p) { try { if (p) localStorage.setItem(KEY, JSON.stringify(p)); else localStorage.removeItem(KEY); } catch (e) {} }
  function saved() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }

  function plane() {
    return { payload: window.getIflyData('payload') || {}, ground_support: window.getIflyData('ground_support') || {} };
  }

  function show() {
    var step = vars ? Number(vars.MAX9_GSX_STEP) || 0 : 0, pct = vars ? Number(vars.MAX9_GSX_PCT) || 0 : 0, busy = window.M9GSX.busy(step);
    var b = document.getElementById('load-button'), item = document.querySelector('#load-aircraft-modal-overlay [data-action="gsx"]');
    if (item) { var w = busy ? 'Stop GSX' : 'Use GSX'; if (item.textContent !== w) item.textContent = w; }
    if (b) {
      var label = busy ? TEXT[step] + (step === 2 || step === 4 || step === 7 ? ' ' + pct + '%' : '') : null;
      if (label && b.textContent !== label) { b.textContent = label; b.setAttribute('data-m9gsx', '1'); }
      if (!label && b.getAttribute('data-m9gsx')) { b.textContent = 'Load Aircraft'; b.removeAttribute('data-m9gsx'); }
    }
    if (said !== null && step !== said && window.Toast) {
      if (step < 0) (step === -3 ? window.Toast.success : window.Toast.error || window.Toast.success).call(window.Toast, TEXT[step]);
      if (step === 8) window.Toast.success('Everyone is off. For the next flight, open MAX 9 Options.');
      if (step === 5) window.Toast.success('Loaded. Turn the beacon on when you are ready to push back.');
    }
    said = step;
    if (window.M9OPT) window.M9OPT.show(busy || step === 5 || step === 6 ? TEXT[step] + (busy && step !== 3 && step !== 1 ? ' ' + pct + '%' : '') : '');
  }

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || !e.data || e.data.m9gsx !== 'vars') return;
    vars = e.data.vars; heard = Date.now();
    window.M9OPT.sync(vars, set);
    if (window.M9DOOR) window.M9DOOR.sync(vars, set);
    if (window.M9ENG) window.M9ENG.sync(vars, set, captain() && window.getIflyData ? window.getIflyData('panel') : null, window.sendMessage);
    if (captain() && window.iflyDataFetcher && window.getIflyData) {
      if (!brain) brain = window.M9GSX.create({ plane: plane, send: send, gsx: gsx, set: set, save: save, opts: window.M9OPT.get, takeoff: window.M9OPT.takeoff }, saved());
      brain.tick(vars, Date.now());
    }
    show();
  });

  /* for MAX 9 Options */
  window.M9GSXPAGE = {
    alive: function () { return Date.now() - heard < 5000; },
    busy: function () { return !!vars && window.M9GSX.busy(Number(vars.MAX9_GSX_STEP) || 0); },
    running: function () { return !!(vars && vars.FSDT_GSX_COUATL_STARTED); },
    start: function () { set('MAX9_GSX_ASK', 1); },
    plane: plane, set: set
  };

  document.addEventListener('click', function (e) {
    var t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement, item = t && t.closest && t.closest('[data-action="gsx"]');
    if (!item) return;
    e.preventDefault(); e.stopPropagation();
    var o = document.getElementById('load-aircraft-modal-overlay');
    if (o) { o.style.opacity = '0'; setTimeout(function () { o.style.display = 'none'; }, 300); }
    if (Date.now() - heard > 5000) { if (window.Toast) (window.Toast.error || window.Toast.success).call(window.Toast, 'Use GSX works on the tablets in the MAX 9 cockpit.'); return; }
    var step = Number(vars.MAX9_GSX_STEP) || 0;
    set('MAX9_GSX_ASK', window.M9GSX.busy(step) ? 2 : 1);
  }, true);
})();
