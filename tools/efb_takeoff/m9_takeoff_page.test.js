// The page glue with a fake tablet page and a fake iFly calculation (no browser, no sim).
const t = require('node:test'), a = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

function setup({ refuseAbove = 1e9, simbrief = null, units = 'kg', accept = null } = {}) {
    const lines = [], shown = [], popups = [], sent = [], flapsSent = [], notes = [];
    // the result card: iFly keeps it as is when the same result is drawn again, so our box can still be in it
    const area = { boxes: [],
        appendChild(box) { this.boxes.push(box); lines.length = 0; this.boxes.forEach(b => b.children.forEach(r => lines.push(r.textContent))); },
        querySelector(sel) { return sel === '.m9-takeoff-source' ? this.boxes[0] || null : null; },
        removeChild(box) { this.boxes = this.boxes.filter(b => b !== box); } };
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
    // like iFly: getErrorDescription returns the given text trimmed, and showCalculationErrorPopup swaps in its own
    // default text when that equals the text it was given
    listener.getErrorDescription = (code, m) => (m && m.trim() !== '') ? m.trim() : 'DEFAULT';
    ctx.Toast = { info: m => notes.push(m) };
    ctx.window = ctx; ctx.globalThis = ctx; ctx.perfResultListener = listener;
    for (const f of ['m9_takeoff.js', 'm9_takeoff_page.js']) vm.runInNewContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), ctx);
    ctx.M9TO_ACAP = require('./acap_max9.json');
    const page = {
        currentTab: 'takeOff',
        _m9cmd: { type: 'JS2WASM_PERF_TAKEOFF', values: [118, 2620, 0, 0, 0, 32, 1013, 0, 0, 25, 1, 0, 20, 80266, 0, 0] },
        isNullPerfError: e => e === 0 || e === null || e === undefined,
        getUserUnitText: () => units,
        showCalculationErrorPopup: (code, msg) => {
            let f = listener.getErrorDescription(code, msg);
            if (!f || f === msg) f = 'DEFAULT';
            popups.push([code, f]);
        },
        displayTakeoffResults: r => shown.push(r),
        calculator: { sendCommand: async c => {
            sent.push(c.values[13]); flapsSent.push(c.values[9]);
            const w = c.values[13], ok = accept ? accept(c.values) : w <= refuseAbove;
            setTimeout(() => { listener.currentPerfData.takeoff = ok ? { lastError: 0, v1: 140, vr: 142, v2: 148, n1: 97.2 } : { lastError: 25, lastErrorMessage: 'x' }; }, 20);
            return true;
        } },
    };
    const done = () => new Promise(r => { const k = setInterval(() => { if (shown.length || popups.length) { clearInterval(k); r(); } }, 20); });
    return { M: ctx.M9TO, page, lines, shown, popups, sent, flapsSent, notes, done };
}

t.test('too heavy shows the most weight iFly accepts', async () => {
    const s = setup({ refuseAbove: 76400 });
    a.ok(s.M.page.handle(s.page, { lastError: 25, lastErrorMessage: 'x' }));
    await s.done();
    a.strictEqual(s.shown.length, 0);
    a.strictEqual(s.popups.length, 1); a.strictEqual(s.popups[0][0], 25);
    const m = s.popups[0][1].match(/^Too heavy for this runway today\. Most you can take with flaps 25: ([\d,]+) kg\./);
    a.ok(m, s.popups[0][1]);
    const kg = Number(m[1].replace(/,/g, ''));
    a.ok(kg <= 76400 && kg >= 76100, String(kg));
    a.ok(s.popups[0][1].includes('No other flap setting works at this weight'), s.popups[0][1]);
    a.ok(s.sent.length <= 14 && s.sent.every(w => w <= 80266), JSON.stringify(s.sent));
    a.deepStrictEqual(s.notes, ['Too heavy as entered. Working out the heaviest weight that works…']);
});

t.test('a flap setting that works at this weight is named', async () => {
    const s = setup({ accept: v => v[9] === 5 || v[13] <= 70000 });
    s.M.page.handle(s.page, { lastError: 25, lastErrorMessage: 'x' });
    await s.done();
    a.ok(s.popups[0][1].includes('Flaps 5 works at 80,266 kg.'), s.popups[0][1]);
    a.ok(s.flapsSent.every(f => [1, 5, 10, 15, 25].includes(f)));
});

t.test('nothing accepted shows the original error', async () => {
    const s = setup({ refuseAbove: 0 });
    s.M.page.handle(s.page, { lastError: 25, lastErrorMessage: 'orig' });
    await s.done();
    a.deepStrictEqual(s.popups, [[25, 'DEFAULT']]);
    a.strictEqual(s.shown.length, 0);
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
    a.ok(s.lines.some(l => /^Too heavy for this runway\. Max takeoff weight today: [\d,]+00 kg$/.test(l)), s.lines.join('|'));
});

t.test('other errors stay with iFly', () => {
    const s = setup();
    a.strictEqual(s.M.page.handle(s.page, { lastError: 27 }), false);
});

t.test('too light (code 26) is not retried', async () => {
    const s = setup();
    s.page._m9cmd.values[13] = 45000;
    s.M.page.handle(s.page, { lastError: 26, lastErrorMessage: 'light' });
    await s.done();
    a.deepStrictEqual(s.sent, []); a.deepStrictEqual(s.popups, [[26, 'DEFAULT']]);
});

t.test('calculating the same thing twice shows the source line once', async () => {
    const s = setup();
    s.M.page.handle(s.page, { lastError: 0, v1: 150, vr: 152, v2: 158, n1: 98 });
    await s.done(); s.shown.length = 0;
    s.M.page.handle(s.page, { lastError: 0, v1: 150, vr: 152, v2: 158, n1: 98 });
    await s.done();
    a.strictEqual(s.lines.filter(l => l.startsWith('Speeds:')).length, 1, s.lines.join('|'));
});
