// node helper_test.js <target/release>: the helper against a pretend simulator, plugin and tablets in a throwaway folder
const fs = require('fs'), path = require('path'), os = require('os'), net = require('net'), { spawn, execSync } = require('child_process');
const rel = path.resolve(process.argv[2]), T = fs.mkdtempSync(path.join(os.tmpdir(), 'max9-helper-')), stub = rel + '/examples/stub.exe', wait = ms => new Promise(r => setTimeout(r, ms));
const C = T + '/Community', m8 = C + '/ifly-aircraft-737max8/Data/Tool', m9 = C + '/ifly-mod-737max9-stretch/Data/Tool', simExe = T + '/PretendSim2024.exe', pipe = '\\\\.\\pipe\\max9-helper-test-' + process.pid;
let bad = 0; const ok = (n, v, i = '') => { console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + i)); if (!v) bad++; };
const exes = { plugin: m8 + '/737MAX_Plugin.exe', tablet8: m8 + '/EFB/iFly-EFB.exe', tablet9: m9 + '/EFB/iFly-MAX9-EFB.exe', other: T + '/elsewhere/737MAX_Plugin.exe' };
for (const x of [...Object.values(exes), simExe]) { fs.mkdirSync(path.dirname(x), { recursive: true }); fs.copyFileSync(stub, x); }
fs.copyFileSync(rel + '/max9-helper.exe', m9 + '/MAX9-Helper.exe');
const inst = T + '/iFly 737 MAX 9 Conversion/737 MAX 9 Installer.exe'; fs.mkdirSync(path.dirname(inst), { recursive: true }); fs.copyFileSync(stub, inst);
const pids = x => { const o = execSync(`powershell -NoProfile -Command "Get-Process | ? { $_.Path -eq '${path.resolve(x)}' } | % Id"`).toString().trim(); return o ? o.split(/\s+/) : []; };
const str = (s, n) => { const b = Buffer.alloc(n); b.write(s); return b; }, u32 = (...v) => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
const msg = (kind, body) => Buffer.concat([u32(12 + body.length, 5, kind), body]), file = (id, f) => msg(6, Buffer.concat([u32(0, id, 0), str(f, 260), u32(0)]));
(async () => {
  let sock, got = Buffer.alloc(0); const srv = net.createServer(s => { sock = s; s.on('data', d => got = Buffer.concat([got, d])); s.on('error', () => {}); }).listen(pipe);
  const env = { ...process.env, MAX9_HELPER_PIPE: pipe, MAX9_HELPER_SIM: 'pretendsim2024', MAX9_HELPER_NOTES: T }, go = x => spawn(x, [], { stdio: 'ignore', env }), log = () => fs.readFileSync(T + '/iFly 737 MAX 9 Conversion/helper.log', 'utf8');
  const cfg = m9 + '/EFB/config.ini', good = '[Setting]\r\nWorkFolder=C:\\W\\ifly-mod-737max9-stretch\r\nAutoConnect=1\r\n', wrong = good.replace('stretch', 'stretch\\work'), now = () => fs.readFileSync(cfg, 'utf8'); fs.writeFileSync(cfg, wrong); fs.chmodSync(cfg, 0o444);
  const sim = go(simExe); for (const x of Object.values(exes)) go(x); let gone = false; const h = go(m9 + '/MAX9-Helper.exe'); h.on('exit', () => gone = true);
  try {
    await wait(2500); ok('connects and asks for the four events', got.length === 16 + 280 + 4 * (16 + 260) + 16 + 260 && got.readUInt32LE(8) === 0xf0000001 && got.includes('FlightLoaded'), got.length);
    ok('wrong tablet folder put right at the start', now() === good && /WorkFolder right/.test(log()), now()); fs.writeFileSync(cfg, wrong); await wait(2500); ok('and again when it is written during the flight', now() === good, now());
    const twin = go(m9 + '/MAX9-Helper.exe'); ok('a second one leaves', await new Promise(r => { twin.on('exit', () => r(true)); setTimeout(() => r(false), 2000); }));
    ok('no notification while flying', !pids(inst).length); const first = pids(exes.plugin); sock.write(file(4, 'SimObjects\\Airplanes\\iFly 737-MAX9\\aircraft.CFG')); sock.write(file(3, 'flight.FLT')); await wait(9000);
    ok('first flight: plugin left alone', pids(exes.plugin)[0] === first[0]);
    const m = file(3, 'flight.FLT'); sock.write(m.subarray(0, 50)); await wait(200); sock.write(m.subarray(50)); await wait(12000); const second = pids(exes.plugin);
    ok('restart: plugin started again, once', second.length === 1 && second[0] !== first[0], second + '\n' + log());
    ok('the rest is untouched', ['tablet8', 'tablet9', 'other'].every(k => pids(exes[k]).length === 1));
    sock.destroy(); await wait(3500); const n = got.length; ok('connects again when the line drops', n > 2 * 1600, n);
    sock.write(msg(15, Buffer.concat([u32(9, 0, 0), str('SimObjects\\Airplanes\\iFly 737-MAX9\\aircraft.CFG', 260)]))); await wait(9000); ok('and takes that for no restart', pids(exes.plugin)[0] === second[0]);
    sim.kill(); await wait(8500); ok('simulator closed: plugin and both tablets closed', ['plugin', 'tablet8', 'tablet9'].every(k => !pids(exes[k]).length), log()); ok('a program of the same name elsewhere is left alone', pids(exes.other).length === 1); ok('the helper leaves too', gone); ok('the installer is asked about updates, only now', pids(inst).length === 1 && /asked the installer/.test(log()), log());
  } catch (e) { ok('run', false, e.stack); }
  console.log(log().trim().replace(/^/gm, '      ')); srv.close();
  for (const x of [...Object.values(exes), simExe, inst]) for (const p of pids(x)) process.kill(+p); if (!gone) h.kill(); await wait(500); fs.rmSync(T, { recursive: true, force: true }); console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
})();
