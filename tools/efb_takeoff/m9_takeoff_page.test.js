// The page glue with a fake tablet page and a fake iFly calculation (no browser, no sim).
const t = require('node:test'), a = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

function setup({ refuseAbove = 1e9, simbrief = null, units = 'kg' } = {}) {
    const lines = [], shown = [], popups = [], sent = [];
    const area = { appendChild: box => box.children.forEach(r => lines.push(r.textContent)) };
    const fields = { '#icao': { value: 'CYUL' }, '#runway-id': { value: '06R' } };
    const listener = { currentPerfData: { takeoff: {} } };
    const ctx = {
        console, setTimeout, Promise, Object, Math, String, Number, Array, JSON, encodeURIComponent,
        document: {
            querySelector: s => s.includes('.perf-result') ? area : fields[s] || null,
            createElement: () => ({ children: [], appendChild(c) { this.children.push(c); }, set className(v) {} }),
        },
        fetch: async url => {
            if (url === '/api/simbrief/get-id') return { json: async () => ({ success: !!simbrief, simbrief_id: '1' }) };
            if (simbrief === 'fail') throw new Error('offline');
            return { ok: true, json: async () => simbrief };
        },
    };
    ctx.window = ctx; ctx.globalThis = ctx; ctx.perfResultListener = listener;
    for (const f of ['m9_takeoff.js', 'm9_takeoff_page.js']) vm.runInNewContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), ctx);
    ctx.M9TO_ACAP = require('./acap_max9.json');
    const page = {
        currentTab: 'takeOff',
        _m9cmd: { type: 'JS2WASM_PERF_TAKEOFF', values: [118, 2620, 0, 0, 0, 32, 1013, 0, 0, 25, 1, 0, 20, 80266, 0, 0] },
        isNullPerfError: e => e === 0 || e === null || e === undefined,
        getUserUnitText: () => units,
        showCalculationErrorPopup: (code, msg) => popups.push([code, msg]),
        displayTakeoffResults: r => shown.push(r),
        calculator: { sendCommand: async c => {
            sent.push(c.values[13]);
            const w = c.values[13], ok = w <= refuseAbove;
            setTimeout(() => { listener.currentPerfData.takeoff = ok ? { lastError: 0, v1: 140, vr: 142, v2: 148, n1: 97.2 } : { lastError: 25, lastErrorMessage: 'x' }; }, 20);
            return true;
        } },
    };
    const done = () => new Promise(r => { const k = setInterval(() => { if (shown.length || popups.length) { clearInterval(k); r(); } }, 20); });
    return { M: ctx.M9TO, page, lines, shown, popups, sent, done };
}

t.test('refused weight is retried lighter and scaled up', async () => {
    const s = setup({ refuseAbove: 72266 });
    a.ok(s.M.page.handle(s.page, { lastError: 25, lastErrorMessage: 'x' }));
    await s.done();
    a.deepStrictEqual(s.sent, [76266, 72266]);
    a.deepStrictEqual([s.shown[0].v1, s.shown[0].vr, s.shown[0].v2, s.shown[0].n1], [148, 150, 156, 97.2]);
    a.ok(s.lines.includes('Speeds: iFly, adjusted to weight'));
});

t.test('every retry refused shows the original error', async () => {
    const s = setup({ refuseAbove: 0 });
    s.M.page.handle(s.page, { lastError: 25, lastErrorMessage: 'orig' });
    await s.done();
    a.deepStrictEqual(s.popups, [[25, 'orig']]);
    a.strictEqual(s.shown.length, 0);
    a.ok(s.sent.length >= 6 && s.sent.every(w => w > 50000));
});

t.test('accepted weight is shown as iFly gives it', async () => {
    const s = setup();
    s.M.page.handle(s.page, { lastError: 0, v1: 150, vr: 152, v2: 158, n1: 98 });
    await s.done();
    a.deepStrictEqual([s.shown[0].v1, s.shown[0].vr, s.shown[0].v2], [150, 152, 158]);
    a.deepStrictEqual(s.sent, []);
    a.ok(s.lines.includes('Speeds: iFly'));
});

t.test('simbrief offline still gives a result', async () => {
    const s = setup({ simbrief: 'fail' });
    s.M.page.handle(s.page, { lastError: 0, v1: 150, vr: 152, v2: 158, n1: 98 });
    await s.done();
    a.strictEqual(s.shown.length, 1); a.strictEqual(s.popups.length, 0);
});

t.test('too heavy for the runway says the limit', async () => {
    const s = setup();
    s.page._m9cmd.values[1] = 1800;   // 1,800 m at 32 °C
    s.M.page.handle(s.page, { lastError: 0, v1: 150, vr: 152, v2: 158, n1: 98 });
    await s.done();
    a.ok(s.lines.some(l => /^Too heavy for this runway\. Max takeoff weight today: \d+00 kg$/.test(l)), s.lines.join('|'));
});

t.test('other errors stay with iFly', () => {
    const s = setup();
    a.strictEqual(s.M.page.handle(s.page, { lastError: 27 }), false);
});

t.test('assumed temperature is not carried to a heavier weight', async () => {
    const s = setup({ refuseAbove: 72266 });
    const sent = [];
    const send = s.page.calculator.sendCommand;
    s.page.calculator.sendCommand = async c => { sent.push([c.values[8], c.values[15]]); return send(c); };
    s.page._m9cmd.values[8] = 45; s.page._m9cmd.values[15] = 2;
    s.M.page.handle(s.page, { lastError: 25, lastErrorMessage: 'x' });
    await s.done();
    a.ok(sent.every(([atm, mode]) => atm === 0 && mode === 0), JSON.stringify(sent));
    a.strictEqual(s.shown[0].takeoffATM, 0);
    a.ok(s.lines.includes('No assumed temperature at this weight: use full thrust'), s.lines.join('|'));
});

t.test('too light (code 26) is not retried', async () => {
    const s = setup();
    s.page._m9cmd.values[13] = 45000;
    s.M.page.handle(s.page, { lastError: 26, lastErrorMessage: 'light' });
    await s.done();
    a.deepStrictEqual(s.sent, []); a.deepStrictEqual(s.popups, [[26, 'light']]);
});
