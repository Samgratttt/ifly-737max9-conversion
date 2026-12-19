'use strict';
// Speed and time left, from the engine's own byte counts. The speed also drives how fast the dust swirls.
const Flow = (() => {
  const box = document.getElementById('flow'), rate = document.getElementById('rate'), left = document.getElementById('left'), STEP = 300;
  let bytes = 0, total = 0, seen = 0, at = 0, start = 0, from = 0, phase = '', speed = 0, shown = 0, timer = 0, beats = 0;
  const size = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.round(n / 1e6) + ' MB';
  const time = s => s < 5 ? 'a few seconds left' : s < 90 ? Math.ceil(s / 5) * 5 + ' seconds left' : Math.round(s / 60) + ' minutes left';
  function step() {
    const now = performance.now(); if (!total) { Gallery.dust.energy *= .8; return; }
    const v = Math.max(0, (bytes - seen) / (now - at) * 1000); speed = speed ? speed + (v - speed) * .35 : v; seen = bytes; at = now;
    Gallery.dust.energy += (Math.min(1, Math.log10(speed / 1e6 + 1) / 3.2) - Gallery.dust.energy) * .5;
    shown += (speed / 1e6 - shown) * .5; rate.textContent = (shown >= 10 ? Math.round(shown) : shown.toFixed(1)) + ' MB/s';
    if (beats++ % 3 === 0) { const mean = (bytes - from) / Math.max(100, now - start) * 1000; left.textContent = `${size(bytes)} of ${size(total)}` + (now - start > 2000 && mean > 0 ? `, ${time((total - bytes) / mean)}` : ''); }
  }
  return {
    start() { bytes = total = speed = shown = beats = 0; phase = ''; rate.textContent = left.textContent = ''; box.hidden = false; clearInterval(timer); timer = setInterval(step, STEP); },
    feed(p) {
      if (!p.total) { total = 0; rate.textContent = left.textContent = ''; return; }
      if (p.phase !== phase) { phase = p.phase; speed = beats = 0; seen = from = p.bytes; at = start = performance.now(); }
      bytes = p.bytes; total = p.total;
    },
    stop() { clearInterval(timer); box.hidden = true; },
  };
})();
