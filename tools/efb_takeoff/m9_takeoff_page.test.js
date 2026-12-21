// The page glue with a fake tablet page and a fake iFly calculation (no browser, no sim).
// Like the real tablet, iFly's answer only arrives with a later data update (every TICK ms, the 2nd one after the
// command), and iFly's own code reads the result before that, so what it hands to handle() can be the old answer.
const t = require('node:test'), a = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const TICK = 10;

function setup({ refuseAbove = 1e9, simbrief = null, units = 'kg', accept = null } = {}) {
    const lines = [], shown = [], warned = [], popups = [], sent = [], flapsSent = [], notes = [];
    // the result card: iFly keeps it as is when the same result is drawn again, so our box can still be in it
    const area = { boxes: [],
        appendChild(box) { this.boxes.push(box); lines.length = 0; this.boxes.forEach(b => b.children.forEach(r => lines.push(r.textContent))); },
        querySelector(sel) { return sel === '.m9-takeoff-source' ? this.boxes[0] || null : null; },
        removeChild(box) { this.boxes = this.boxes.filter(b => b !== box); } };
    const fields = { '#icao': { value: 'CYUL' }, '#runway-id': { value: '06R' } };
    const listener = { currentPerfData: { takeoff: { lastError: 0, v1: 111, vr: 112, v2: 120, n1: 80 } } };   // an old answer
    const handlers = [];
    let pending = null;
    const answerLater = value => { pending = { ticks: 2, value }; };
    const ticker = setInterval(() => {
        if (pending && --pending.ticks === 0) { listener.currentPerfData.takeoff = pending.value; pending = null; }
        handlers.forEach(h => h({ detail: {} }));
    }, TICK);
    ticker.unref();
    const ctx = {
        console, setTimeout, Object, Math, String, Number, Array, JSON, Date, encodeURIComponent,
        addEventListener: (type, fn) => { if (type === 'iflyDataUpdated') handlers.push(fn); },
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
    // the sim's tablet browser has no Promise.prototype.finally (iFly's code avoids it too)
    vm.createContext(ctx);
    vm.runInContext('delete Promise.prototype.finally;', ctx);
    for (const f of ['m9_takeoff.js', 'm9_takeoff_page.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), ctx);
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
        displayTakeoffResultsWithWarning: r => warned.push(r),
        calculator: { sendCommand: async c => {
            sent.push(c.values[13]); flapsSent.push(c.values[9]);
            const w = c.values[13], ok = accept ? accept(c.values) : w <= refuseAbove;
            answerLater(ok ? { lastError: 0, v1: 140, vr: 142, v2: 148, n1: 97.2 } : { lastError: 25, lastErrorMessage: 'x' });
            return true;
        } },
    };
    let M;
    /** The user presses Calculate: iFly's answer comes later, iFly's own code hands over what it has now. */
    const calc = answer => { answerLater(answer); return M.page.handle(page, Object.assign({}, listener.currentPerfData.takeoff)); };
    const done = () => new Promise(r => { const k = setInterval(() => { if (shown.length || warned.length || popups.length) { clearInterval(k); r(); } }, 5); });
    M = ctx.M9TO;
    return { M, page, lines, shown, warned, popups, sent, flapsSent, notes, calc, done };
}

t.test('too heavy shows the most weight iFly accepts', async () => {
    const s = setup({ refuseAbove: 76400 });
    a.ok(s.calc({ lastError: 25, lastErrorMessage: 'x' }));
    await s.done();
    a.strictEqual(s.shown.length, 0);
    a.strictEqual(s.popups.length, 1); a.strictEqual(s.popups[0][0], 25);
    const m = s.popups[0][1].match(/^Too heavy for this runway today\. Most you can take with flaps 25: ([\d,]+) kg\./);
    a.ok(m, s.popups[0][1]);
    const kg = Number(m[1].replace(/,/g, ''));
    a.ok(kg <= 76400 && kg >= 75900, String(kg));
    a.ok(s.popups[0][1].includes('No other flap setting works at this weight'), s.popups[0][1]);
    a.ok(s.sent.length <= 13 && s.sent.every(w => w <= 80266), JSON.stringify(s.sent));
    a.strictEqual(s.notes.length, 1); a.ok(s.notes[0].startsWith('Too heavy as entered.'), s.notes[0]);
});

t.test('the old answer is never shown for a new calculation', async () => {
    const s = setup({ refuseAbove: 76400 });
    s.calc({ lastError: 25, lastErrorMessage: 'x' });   // iFly's own code still sees the old accepted answer
    await s.done();
    a.strictEqual(s.shown.length, 0, 'showed the old card');
    a.strictEqual(s.popups.length, 1);
});

t.test('a flap setting that works at this weight is named', async () => {
    const s = setup({ accept: v => v[9] === 5 || v[13] <= 70000 });
    s.calc({ lastError: 25, lastErrorMessage: 'x' });
    await s.done();
    a.ok(s.popups[0][1].includes('Flaps 5 works at 80,266 kg.'), s.popups[0][1]);
    a.ok(s.flapsSent.every(f => [1, 5, 10, 15, 25].includes(f)));
});

t.test('nothing accepted shows the original error', async () => {
    const s = setup({ refuseAbove: 0 });
    s.calc({ lastError: 25, lastErrorMessage: 'orig' });
    await s.done();
    a.deepStrictEqual(s.popups, [[25, 'DEFAULT']]);
    a.strictEqual(s.shown.length, 0);
});

t.test('accepted weight is shown as iFly gives it', async () => {
    const s = setup();
    s.calc({ lastError: 0, v1: 150, vr: 152, v2: 158, n1: 98 });
    await s.done();
    a.deepStrictEqual([s.shown[0].v1, s.shown[0].vr, s.shown[0].v2], [150, 152, 158]);
    a.deepStrictEqual(s.sent, []);
    a.ok(s.lines.includes('Speeds: iFly'));
});

t.test('simbrief offline still gives a result', async () => {
    const s = setup({ simbrief: 'fail' });
    s.calc({ lastError: 0, v1: 150, vr: 152, v2: 158, n1: 98 });
    await s.done();
    a.strictEqual(s.shown.length, 1); a.strictEqual(s.popups.length, 0);
});

t.test('too heavy for the runway says the limit', async () => {
    const s = setup();
    s.page._m9cmd.values[1] = 1800;   // 1,800 m at 32 °C
    s.calc({ lastError: 0, v1: 150, vr: 152, v2: 158, n1: 98 });
    await s.done();
    a.ok(s.lines.some(l => /^Too heavy for this runway\. Max takeoff weight today: [\d,]+00 kg$/.test(l)), s.lines.join('|'));
});

t.test('a warning (code 27) is shown with iFly warning card', async () => {
    const s = setup();
    s.calc({ lastError: 27, v1: 150, vr: 152, v2: 158 });
    await s.done();
    a.strictEqual(s.warned.length, 1); a.strictEqual(s.popups.length, 0);
});

t.test('other errors show iFly message', async () => {
    const s = setup();
    s.calc({ lastError: 6, lastErrorMessage: '' });
    await s.done();
    a.deepStrictEqual(s.popups, [[6, 'DEFAULT']]); a.deepStrictEqual(s.sent, []);
});

t.test('landing tabs stay with iFly', () => {
    const s = setup();
    s.page.currentTab = 'landingDispatch';
    a.strictEqual(s.M.page.handle(s.page, { lastError: 0 }), false);
});

t.test('too light (code 26) is not retried', async () => {
    const s = setup();
    s.page._m9cmd.values[13] = 45000;
    s.calc({ lastError: 26, lastErrorMessage: 'light' });
    await s.done();
    a.deepStrictEqual(s.sent, []); a.deepStrictEqual(s.popups, [[26, 'DEFAULT']]);
});

t.test('calculating the same thing twice shows the source line once', async () => {
    const s = setup();
    s.calc({ lastError: 0, v1: 150, vr: 152, v2: 158, n1: 98 });
    await s.done(); s.shown.length = 0;
    s.calc({ lastError: 0, v1: 150, vr: 152, v2: 158, n1: 98 });
    await s.done();
    a.strictEqual(s.lines.filter(l => l.startsWith('Speeds:')).length, 1, s.lines.join('|'));
});

t.test('a second calculation after a too-heavy one works', async () => {
    const s = setup({ refuseAbove: 76400 });
    s.calc({ lastError: 25, lastErrorMessage: 'x' });
    await s.done(); s.popups.length = 0;
    s.calc({ lastError: 0, v1: 150, vr: 152, v2: 158, n1: 98 });
    await s.done();
    a.strictEqual(s.shown.length, 1); a.deepStrictEqual([s.shown[0].v1, s.shown[0].vr], [150, 152]);
});
