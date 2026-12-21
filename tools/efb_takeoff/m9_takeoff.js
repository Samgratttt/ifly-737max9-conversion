/* MAX 9 takeoff helper for the iFly tablet: heaviest accepted weight, SimBrief TLR and Boeing ACAP runway limit. */
(function () {
    const M = {};
    M.MTOW_KG = 88314;
    const LIGHTEST_KG = 45000, SEARCH_KG = 250;

    M.isRefusal = code => code === 25 || code === 26;
    /** iFly refused because the weight is too high: 25 (no N1) or 26 (no V-speeds) when heavy; 26 when light means "increase weight". */
    M.isHeavyRefusal = (code, kg) => kg > LIGHTEST_KG && (code === 25 || (code === 26 && kg > 65000));

    /** Heaviest weight (kg, rounded down to 100) below kg that accepts(w) says yes to; null if even the lightest is refused. */
    M.findMaxKg = async function (accepts, kg) {
        let lo = LIGHTEST_KG, hi = kg;
        if (!(await accepts(lo))) return null;
        while (hi - lo > SEARCH_KG) {
            const mid = Math.round((lo + hi) / 2);
            if (await accepts(mid)) lo = mid; else hi = mid;
        }
        return Math.floor(lo / 100) * 100;
    };

    M.scaleSpeeds = function (s, fromKg, toKg) {
        const f = Math.sqrt(toKg / fromKg);
        const vr = Math.round(s.vr * f), v2 = Math.round(s.v2 * f);
        return { v1: Math.min(Math.round(s.v1 * f), vr), vr, v2 };
    };

    const LB_PER_KG = 2.20462, SB_WEIGHT_KG = 3000, SB_TEMP_C = 10, DIFFER_KT = 5;
    const num = v => (v === undefined || v === null || typeof v === 'object' || v === '') ? NaN : Number(v);
    const rwyKey = r => String(r || '').trim().toUpperCase().replace(/^RWY?\s*/, '').replace(/^0+(?=\d)/, '');

    /** Takeoff data of one runway from a SimBrief OFP (json=v2), weights in kg; null when it doesn't apply. */
    M.tlrRunway = function (ofp, icao, rwy) {
        const to = ofp && ofp.tlr && ofp.tlr.takeoff;
        if (!to || !to.runway) return null;
        const c = to.conditions || {};
        const apt = String(c.airport_icao || (ofp.origin && ofp.origin.icao_code) || '').toUpperCase();
        if (!apt || apt !== String(icao || '').trim().toUpperCase()) return null;
        const list = Array.isArray(to.runway) ? to.runway : [to.runway];
        const r = list.find(x => rwyKey(x.identifier) === rwyKey(rwy));
        if (!r) return null;
        const k = String(ofp.params && ofp.params.units || '').toLowerCase().startsWith('lb') ? 1 / LB_PER_KG : 1;
        const out = { v1: num(r.speeds_v1), vr: num(r.speeds_vr), v2: num(r.speeds_v2),
            maxKg: Math.round(num(r.max_weight) * k), plannedKg: Math.round(num(c.planned_weight) * k), tempC: num(c.temperature),
            flaps: num(r.flap_setting) };
        if (!Object.keys(out).every(k => Number.isFinite(out[k]))) return null;
        const th = String(r.thrust_setting || '').toUpperCase();   // e.g. TO, TO1, TO-2, D-TO2
        const m = th.match(/TO-?([12])?$/);
        out.rating = m && m[1] ? Number(m[1]) : 0;
        out.assumed = th.startsWith('D-');
        return out;
    };

    /** Picks the speeds to show. N1 always from iFly. */
    M.choose = function ({ ifly, sb, weightKg, oatC, acapKg = null, cfg = null }) {
        // SimBrief's speeds only fit the same flaps and thrust (rating, assumed temperature or not)
        if (sb && cfg && (cfg.flaps !== sb.flaps || cfg.rating !== sb.rating || !!cfg.atm !== sb.assumed)) sb = null;
        const own = { v1: ifly.v1, vr: ifly.vr, v2: ifly.v2 };
        let use = own, source = 'iFly', differ = false, maxKg = acapKg;
        if (sb && Math.abs(weightKg - sb.plannedKg) <= SB_WEIGHT_KG && Math.abs(oatC - sb.tempC) <= SB_TEMP_C) {
            const s = M.scaleSpeeds(sb, sb.plannedKg, weightKg);
            differ = ['v1', 'vr', 'v2'].some(k => Math.abs(s[k] - own[k]) > DIFFER_KT);
            use = s; source = 'SimBrief'; maxKg = sb.maxKg;
        }
        return { v1: use.v1, vr: use.vr, v2: use.v2, n1: ifly.n1, source, differ, maxKg };
    };

    const lerp = (a, b, t) => a + (b - a) * t;
    function bracket(list, v) {   // index i and fraction t so that v sits between list[i] and list[i+1], clamped to the ends
        if (v <= list[0]) return [0, 0];
        for (let i = 0; i < list.length - 1; i++) if (v <= list[i + 1]) return [i, (v - list[i]) / (list[i + 1] - list[i])];
        return [list.length - 2, 1];
    }
    function curveLb(chart, lens, alt, ft) {   // heaviest weight one chart curve allows on a runway of ft
        const k = String(alt);
        if (ft >= chart.tipFt[k]) return chart.tipLb[k];
        const lb = chart.lb[k];
        let first = lb.findIndex(v => v !== null);
        if (ft <= lens[first]) return lb[first];
        const [i, t] = bracket(lens, ft);
        const a = lb[i] === null ? lb[first] : lb[i], b = lb[i + 1] === null ? chart.tipLb[k] : lb[i + 1];
        return Math.min(lerp(a, b, t), chart.tipLb[k]);
    }
    function chartLb(chart, C, elevFt, ft) {
        const [i, t] = bracket(C.alts, elevFt);
        return lerp(curveLb(chart, C.lengthsFt, C.alts[i], ft), curveLb(chart, C.lengthsFt, C.alts[i + 1], ft), t);
    }
    /** Boeing ACAP: heaviest takeoff weight (kg) for a dry runway of runwayM at this elevation and temperature. */
    M.acapMaxKg = function (C, elevFt, oatC, runwayM) {
        const ft = runwayM / 0.3048, dev = oatC - (15 - 1.98 * elevFt / 1000);
        const devs = C.charts.map(c => c.isaDev), [i, t] = bracket(devs, dev);
        const lb = lerp(chartLb(C.charts[i], C, elevFt, ft), chartLb(C.charts[i + 1], C, elevFt, ft), t);
        return Math.round(Math.min(M.MTOW_KG, Math.max(C.minKg, lb / LB_PER_KG)));
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = M; else window.M9TO = M;
})();
