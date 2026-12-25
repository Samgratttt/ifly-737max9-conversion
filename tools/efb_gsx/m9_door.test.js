const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), vm = require('vm'), src = fs.readFileSync(__dirname + '/m9_door.js', 'utf8');
const T = r => `iFly 737-MAX9 Airline ${r} (178Seats)`;
function tablet(vars, disk = {}) {
  const w = {}, c = { t: 1e6 };
  vm.runInNewContext(src, { window: w, localStorage: { getItem: k => disk[k] || null, setItem: (k, v) => { disk[k] = v; } }, Date: { now: () => c.t }, JSON, Math, Number, String });
  return { d: w.M9DOOR, disk, tick: (ms = 500) => { c.t += ms; w.M9DOOR.sync(vars, (n, v) => { vars[n] = v; }); } };
}
test('starts with what the real aircraft has, same as the installer says', () => {
  const box = {}; vm.runInNewContext(fs.readFileSync(__dirname + '/../../app/ui/spec.js', 'utf8') + '\n;this.S = typeof Spec !== "undefined" ? Spec : null;', Object.assign(box, { window: box, document: undefined }));
  const S = box.S || Object.values(box).find(x => x && typeof x.door === 'function'), regs = [...new Set(fs.readFileSync(__dirname + '/../../target/r1.9.9/index.json', 'utf8').match(/\b(N\d{2,5}[A-Z]{0,2}|XA-[A-Z]{3}|HP-99\d\d[A-Z]{3}|(?:A6|TF|TC|PH)-[A-Z]{3})\b/g))];
  assert.ok(regs.length >= 319, regs.length); for (const r of regs) assert.equal(tablet({}).d.real(T(r)), { plug: 1, exit: 2, off: 3 }[S.door(r)], r);
  assert.equal(tablet({}).d.real('iFly 737-MAX9 (178Seats)'), 1);
});
test('the model gets it in the last digit, a choice is kept for that aircraft only', () => {
  const v = { TITLE: T('PH-CDP') }, a = tablet(v); a.tick(); assert.equal(v.MAX9_DOOR % 10, 2); a.d.pick('4'); assert.equal(v.MAX9_DOOR % 10, 4); a.tick();
  v.TITLE = T('N17401'); a.tick(); assert.equal(v.MAX9_DOOR % 10, 1); v.TITLE = T('PH-CDP'); a.tick(); assert.equal(v.MAX9_DOOR % 10, 4);
  const w = { TITLE: T('PH-CDP') }, again = tablet(w, a.disk); again.tick(); assert.equal(w.MAX9_DOOR % 10, 4);
  again.d.pick(2); assert.deepEqual(JSON.parse(a.disk.max9_doors), {});
});
test('both tablets agree', () => {
  const v = { TITLE: T('N17401') }, a = tablet(v), b = tablet(v); a.tick(); b.tick(); b.d.pick(3); b.tick(); a.tick(); assert.equal(a.d.get(), 3); a.tick(2000); b.tick(2000); assert.equal(b.d.get(), 3);
});
test('nonsense is refused, and nothing happens without an aircraft', () => { const v = {}, a = tablet(v); a.tick(); a.d.pick(2); assert.equal(v.MAX9_DOOR, undefined); assert.equal(a.d.get(), 0); v.TITLE = T('N17401'); a.tick(); a.d.pick(9); assert.equal(a.d.get(), 1); });

test('a livery whose art crosses the door gets its own wall beside the plug (5), and still shows as Plug', () => {
  const { D, vars, set } = art();
  vars.TITLE = 'iFly 737-MAX9 Alaska Airlines N933AK Seattle Kraken'; D.sync(vars, set);
  assert.equal(vars.MAX9_DOOR % 10, 5); assert.equal(D.get(), 1); assert.equal(D.own(), 1);
  const before = vars.MAX9_DOOR; D.sync(vars, set); assert.equal(vars.MAX9_DOOR, before); assert.equal(D.get(), 1);
  D.pick(2); assert.equal(vars.MAX9_DOOR % 10, 2); D.pick(1); assert.equal(vars.MAX9_DOOR % 10, 5);
  vars.TITLE = 'iFly 737-MAX9 Alaska Airlines N703AL'; D.sync(vars, set); assert.equal(vars.MAX9_DOOR % 10, 1);
});
function art() {
  const store = {}, w = {}; const vars = {}; const set = (n, v) => { vars[n] = v; };
  new Function('window', 'localStorage', require('fs').readFileSync(__dirname + '/m9_door.js', 'utf8'))(w, { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } });
  return { D: w.M9DOOR, vars, set };
}

test('the Mariners jet gets its own wall too, a normal Alaska jet does not', () => {
  for (const [t, v] of [['iFly 737-MAX9 Alaska Airlines N710AL Seattle Mariners', 5], ['iFly 737-MAX9 Alaska Airlines N985AK Seattle World Cup 2026', 5], ['iFly 737-MAX9 Alaska Airlines N703AL', 1]]) {
    const { D, vars, set } = art(); vars.TITLE = t; D.sync(vars, set); assert.equal(vars.MAX9_DOOR % 10, v); assert.equal(D.get(), 1);
  }
});

test('SCAT starts with the exit door', () => { for (const r of ['UP-B3726', 'UP-B3740']) assert.equal(tablet({}).d.real(T(r)), 2); });
