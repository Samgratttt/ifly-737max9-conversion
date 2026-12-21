/* MAX 9 takeoff page glue (browser only): when iFly says a weight is too heavy, finds the heaviest it accepts and any
   flap setting that works; otherwise adds SimBrief and the Boeing runway check to iFly's own result table.
   Needs window.M9TO (m9_takeoff.js) and window.M9TO_ACAP. The sim's tablet browser is old: no global-this
   object and no Promise finally (iFly's code avoids both), so neither is used here. */
(function () {
    const M = window.M9TO;
    if (!M) return;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    // iFly's answer comes with the tablet's data updates (about every 125 ms), usually the 2nd one after the command;
    // nothing in it says which command it answers. So wait for FRESH_TICKS updates after sending, then read it
    // (or MAX_WAIT_MS if no updates are seen). iFly's own code reads after 160 ms, often still the old answer.
    const FRESH_TICKS = 3, POLL_MS = 20, MAX_WAIT_MS = 1500, SB_KEEP_MS = 60000;
    let ticks = 0;
    if (window.addEventListener) window.addEventListener('iflyDataUpdated', () => { ticks++; });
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

    /** iFly's takeoff answer, read after FRESH_TICKS data updates from now. */
    async function freshResult() {
        const since = ticks, t0 = Date.now();
        while (ticks - since < FRESH_TICKS && Date.now() - t0 < MAX_WAIT_MS) await sleep(POLL_MS);
        const L = window.perfResultListener;
        const t = L && L.currentPerfData && L.currentPerfData.takeoff;
        return Object.assign({}, t || { lastError: -1 });
    }

    const FLAPS = [1, 5, 10, 15, 25];

    /** Asks iFly with the same inputs except weight and flaps; true when it gives a result. */
    async function accepts(page, cmd, kg, flaps) {
        const c = Object.assign({}, cmd, { values: cmd.values.slice() });
        c.values[13] = kg; c.values[9] = flaps;
        if (!(await page.calculator.sendCommand(c))) throw new Error('send failed');
        return page.isNullPerfError((await freshResult()).lastError);
    }

    /** The too-heavy message: heaviest weight with these flaps, and flap settings that work at this weight. */
    async function tooHeavy(page, cmd) {
        const v = cmd.values, kg = v[13], flaps = v[9];
        const maxKg = await M.findMaxKg(w => accepts(page, cmd, w, flaps), kg);
        if (maxKg === null) return null;
        const ok = [];
        for (const f of FLAPS) if (f !== flaps && await accepts(page, cmd, kg, f)) ok.push(f);
        let msg = `Too heavy for this runway today. Most you can take with flaps ${flaps}: ${weightText(page, maxKg)}.`;
        msg += ok.length ? ` Flaps ${ok.join(' or ')} ${ok.length > 1 ? 'work' : 'works'} at ${weightText(page, kg, 1)}.`
            : ' No other flap setting works at this weight: take less fuel or load, or use a longer runway.';
        return msg;
    }

    function addLines(page, lines) {
        const area = document.querySelector(`#${page.currentTab} .result-content .perf-result`);
        if (!area) return;
        // iFly leaves the card as it is when the same result is drawn again, so our earlier box may still be there
        const old = area.querySelector('.m9-takeoff-source');
        if (old) area.removeChild(old);
        if (!lines.length) return;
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

    function weightText(page, kg, step = 100) {
        const unit = (page.getUserUnitText ? page.getUserUnitText('weight') : 'kg').toLowerCase();
        const lbs = unit.startsWith('lb');
        const v = Math.floor((lbs ? kg * 2.20462 : kg) / step) * step;
        return `${String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} ${lbs ? 'lbs' : 'kg'}`;
    }

    async function run(page) {
        const t = await freshResult();
        const cmd = page._m9cmd;
        const v = cmd && cmd.type === 'JS2WASM_PERF_TAKEOFF' ? cmd.values : null;
        if (M.isRefusal(t.lastError)) {
            const heavy = v && M.isHeavyRefusal(t.lastError, v[13]);
            if (heavy && window.Toast && window.Toast.info) window.Toast.info('Too heavy as entered. Working out the heaviest weight that works (about 5 seconds)…');
            const msg = heavy ? await tooHeavy(page, cmd) : null;
            // iFly's popup swaps in its own text when the description equals the text given; the description is the
            // given text trimmed, so a trailing space keeps ours.
            page.showCalculationErrorPopup(t.lastError, msg ? msg + ' ' : (t.lastErrorMessage || 'Calculation failed'));
            return;
        }
        if (t.lastError === 27) { page.displayTakeoffResultsWithWarning(t); return; }
        if (!page.isNullPerfError(t.lastError)) { page.showCalculationErrorPopup(t.lastError, t.lastErrorMessage || 'Calculation failed'); return; }
        let res = Object.assign({}, t);
        const val = sel => { const e = document.querySelector(sel); return e ? String(e.value || '').trim() : ''; };
        const sbRwy = M.tlrRunway(await simbriefOfp(), val('#icao'), val('#runway-id'));
        const acapKg = v && v[1] > 0 ? M.acapMaxKg(window.M9TO_ACAP, v[0], v[5], v[1]) : null;
        const cfg = v ? { flaps: v[9], rating: v[7], atm: v[8] > 0 || v[15] === 2 } : null;
        const c = M.choose({ ifly: res, sb: v ? sbRwy : null, weightKg: v ? v[13] : 0, oatC: v ? v[5] : 15, acapKg, cfg });
        res = Object.assign(res, { v1: c.v1, vr: c.vr, v2: c.v2 });
        page.displayTakeoffResults(res);
        const lines = ['Speeds: ' + c.source];
        if (c.differ) lines.push('SimBrief and iFly differ by more than 5 kt');
        if (v && c.maxKg && v[13] > c.maxKg) lines.push('Too heavy for this runway. Max takeoff weight today: ' + weightText(page, c.maxKg));
        addLines(page, lines);
    }

    /** Called by the patched performance.js with the takeoff result iFly's own code read (possibly the old one);
        true when this file takes over: it waits for the fresh answer and shows it the way iFly would. */
    M.page = {
        handle(page, t) {
            if (page.currentTab !== 'takeOff') return false;
            if (busy) return true;
            busy = true;
            const free = () => { busy = false; };
            run(page).catch(() => page.showCalculationErrorPopup(-1, 'Calculation failed')).then(free, free);
            return true;
        }
    };
})();
