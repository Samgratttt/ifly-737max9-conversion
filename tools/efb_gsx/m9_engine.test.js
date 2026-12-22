const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), vm = require('vm'), src = fs.readFileSync(__dirname + '/m9_engine.js', 'utf8');
const T = r => `iFly 737-MAX9 United Airlines ${r} (178Seats)`;
function tablet(vars, disk = {}) {
  const w = {}, clock = { t: 1e6 }, sent = [];
  vm.runInNewContext(src, { window: w, localStorage: { getItem: k => disk[k] || null, setItem: (k, v) => { disk[k] = v; } }, Date: { now: () => clock.t }, JSON, Object, Math, Number, String });
  return { e: w.M9ENG, clock, sent, disk, tick: (panel, ms = 500) => { clock.t += ms; w.M9ENG.sync(vars, (n, v) => { vars[n] = v; }, panel, (c, v) => sent.push([c, v.value1])); } };
}
test('buttons stand for iFly ratings', () => { const a = tablet({ TITLE: T('N17401') }); a.tick(); assert.deepEqual([0, 1, 2].map(a.e.pick), [1, 2, 2]); });
test('a plane starts on the 1B28, a listed one on the 1B28B1', () => {
  const a = tablet({ TITLE: T('N17401') }); a.tick(); assert.deepEqual([1, 2].map(a.e.show), [0, 1]);
  const b = tablet({ TITLE: T('N37521') }); b.tick(); assert.deepEqual([1, 2].map(b.e.show), [0, 2]);
});
test('the choice is kept for that plane only', () => {
  const v = { TITLE: T('N17401') }, a = tablet(v); a.tick(); a.e.pick(2); a.tick(); assert.equal(a.e.show(2), 2);
  v.TITLE = T('N17402'); a.tick(); assert.equal(a.e.show(2), 1);
  const again = tablet({ TITLE: T('N17401') }, a.disk); again.tick(); assert.equal(again.e.show(2), 2);
});
test('a listed plane can be put back on the 1B28 for good', () => {
  const a = tablet({ TITLE: T('N37521') }); a.tick(); a.e.pick(1); const b = tablet({ TITLE: T('N37521') }, a.disk); b.tick(); assert.equal(b.e.show(2), 1);
});
test('both tablets agree, also when they remember different things', () => {
  const v = { TITLE: T('N17401') }, a = tablet(v), b = tablet(v, { max9_engine_b1: JSON.stringify({ [T('N17401')]: 1 }) });
  a.tick(); b.tick(); assert.equal(b.e.show(2), 1); b.e.pick(2); b.tick(); a.tick(); assert.equal(a.e.show(2), 2);
  a.tick(null, 2000); b.tick(null, 2000); assert.equal(b.e.show(2), 2);
});
test('the 1B25 becomes the 1B28, only when settings are read, parked, engines off', () => {
  const run = (panel, more = {}) => { const a = tablet({ TITLE: T('N17401'), ON_GROUND: true, ...more }); for (let i = 0; i < 30; i++) a.tick(panel); return a.sent; };
  assert.deepEqual(run({ EngineRate: 0, UNITstyle: 1 }), [['JS2WASM_PNL_EngineRate', 2]]);
  assert.equal(run({ EngineRate: 0, UNITstyle: 0 }).length, 0); assert.equal(run({ EngineRate: 1, UNITstyle: 1 }).length, 0); assert.equal(run(null).length, 0);
  assert.equal(run({ EngineRate: 0, UNITstyle: 1 }, { ENG1: true }).length, 0); assert.equal(run({ EngineRate: 0, UNITstyle: 1 }, { ON_GROUND: false }).length, 0);
});
test('works in a browser, where no plane is known', () => { const a = tablet({}); a.tick(); assert.equal(a.e.show(0), 1); assert.equal(a.e.pick(2), 2); assert.equal(a.e.show(2), 2); });
