/* MAX 9 takeoff page glue (browser only): retries iFly's calculation at lighter weights, adds SimBrief and the
   Boeing runway check, then shows the result in iFly's own result table. Needs M9TO (m9_takeoff.js) and M9TO_ACAP. */
(function () {
    const M = globalThis.M9TO;
    if (!M) return;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const WAIT_MS = 160, POLL_MS = 40, GIVE_UP_MS = 1500, SB_KEEP_MS = 60000;
    let sb = { at: 0, ofp: null }, busy = false;

    async function simbriefOfp() {
        if (Date.now() - sb.at < SB_KEEP_MS) return sb.ofp;
        let ofp = null;
        try {
            const d = await (await fetch('/api/simbrief/get-id')).json();
            const id = d && d.success && d.simbrief_id ? String(d.simbrief_id).trim() : '';
            if (id) {
                const r = await fetch('https://www.simbrief.com/api/xml.fetcher.php?json=v2&userid=' + encodeURIComponent(id));
                if (r.ok) ofp = await r.json();
            }
        } catch (e) { ofp = null; }
        sb = { at: Date.now(), ofp };
        return ofp;
    }

    async function newResult(L) {
        await sleep(WAIT_MS);
        for (let waited = WAIT_MS; waited < GIVE_UP_MS; waited += POLL_MS) {
            const t = L.currentPerfData && L.currentPerfData.takeoff;
            if (t && t.lastError !== undefined) return Object.assign({}, t);
            await sleep(POLL_MS);
        }
        return null;
    }

    /** iFly's calculation at lighter weights; first accepted answer and the weight it was for, or null. */
    async function retry(page, cmd) {
        const L = window.perfResultListener;
        for (const w of M.retryWeights(cmd.values[13])) {
            const c = Object.assign({}, cmd, { values: cmd.values.slice() });
            c.values[13] = w;
            c.values[8] = 0; c.values[15] = 0;   // full rated thrust: an assumed temperature for a lighter weight is too hot for the real one
            L.currentPerfData.takeoff.lastError = undefined;
            if (!(await page.calculator.sendCommand(c))) return null;
            const t = await newResult(L);
            if (!t) return null;
            if (page.isNullPerfError(t.lastError)) return { t, w };
            if (!M.isRefusal(t.lastError)) return null;
        }
        return null;
    }

    function addLines(page, lines) {
        const area = document.querySelector(`#${page.currentTab} .result-content .perf-result`);
        if (!area || !lines.length) return;
        const box = document.createElement('div');
        box.className = 'result-section m9-takeoff-source';
        for (const s of lines) {
            const row = document.createElement('div');
            row.className = 'result-label';
            row.textContent = s;
            box.appendChild(row);
        }
        area.appendChild(box);
    }

    function weightText(page, kg) {
        const unit = (page.getUserUnitText ? page.getUserUnitText('weight') : 'kg').toLowerCase();
        const lbs = unit.startsWith('lb');
        const v = Math.floor((lbs ? kg * 2.20462 : kg) / 100) * 100;
        return `${v} ${lbs ? 'lbs' : 'kg'}`;
    }

    async function run(page, t) {
        const cmd = page._m9cmd;
        const v = cmd && cmd.type === 'JS2WASM_PERF_TAKEOFF' ? cmd.values : null;
        let res = Object.assign({}, t), scaled = false;
        if (M.isRefusal(t.lastError)) {
            const got = v && M.shouldRetry(t.lastError, v[13]) ? await retry(page, cmd) : null;
            if (!got) { page.showCalculationErrorPopup(t.lastError, t.lastErrorMessage || 'Calculation failed'); return; }
            const s = M.scaleSpeeds(got.t, got.w, v[13]);
            res = Object.assign({}, got.t, s, { lastError: 0, takeoffATM: 0 });
            scaled = true;
            window.perfResultListener.currentPerfData.takeoff = Object.assign(window.perfResultListener.currentPerfData.takeoff, res);
        }
        const val = sel => { const e = document.querySelector(sel); return e ? String(e.value || '').trim() : ''; };
        const sbRwy = M.tlrRunway(await simbriefOfp(), val('#icao'), val('#runway-id'));
        const acapKg = v && v[1] > 0 ? M.acapMaxKg(globalThis.M9TO_ACAP, v[0], v[5], v[1]) : null;
        const cfg = v ? { flaps: v[9], rating: v[7], atm: !scaled && (v[8] > 0 || v[15] === 2) } : null;
        const c = M.choose({ ifly: res, iflyScaled: scaled, sb: v ? sbRwy : null, weightKg: v ? v[13] : 0, oatC: v ? v[5] : 15, acapKg, cfg });
        res = Object.assign(res, { v1: c.v1, vr: c.vr, v2: c.v2 });
        page.displayTakeoffResults(res);
        const lines = ['Speeds: ' + c.source];
        if (scaled && (v[8] || v[15] === 2)) lines.push('No assumed temperature at this weight: use full thrust');
        if (c.differ) lines.push('SimBrief and iFly differ by more than 5 kt');
        if (v && c.maxKg && v[13] > c.maxKg) lines.push('Too heavy for this runway. Max takeoff weight today: ' + weightText(page, c.maxKg));
        addLines(page, lines);
    }

    /** Called by the patched performance.js for every takeoff result; true when this file shows it. */
    M.page = {
        handle(page, t) {
            if (busy) return true;
            if (!(page.isNullPerfError(t.lastError) || M.isRefusal(t.lastError))) return false;
            busy = true;
            run(page, t).catch(() => page.showCalculationErrorPopup(t.lastError || -1, t.lastErrorMessage || 'Calculation failed'))
                .finally(() => { busy = false; });
            return true;
        }
    };
})();
