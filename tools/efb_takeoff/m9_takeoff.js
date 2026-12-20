/* MAX 9 takeoff helper for the iFly tablet: speeds scaled to weight, SimBrief TLR and Boeing ACAP runway limit. */
(function () {
    const M = {};
    M.MTOW_KG = 88314;
    const MIN_RETRY_KG = 50000, STEP_KG = 4000;

    M.isRefusal = code => code === 25 || code === 26;

    M.scaleSpeeds = function (s, fromKg, toKg) {
        const f = Math.sqrt(toKg / fromKg);
        const vr = Math.round(s.vr * f), v2 = Math.round(s.v2 * f);
        return { v1: Math.min(Math.round(s.v1 * f), vr), vr, v2 };
    };

    M.retryWeights = function (kg) {
        const out = [];
        for (let w = kg - STEP_KG; w > MIN_RETRY_KG; w -= STEP_KG) out.push(w);
        return out;
    };

    const LB_PER_KG = 2.20462, SB_WEIGHT_KG = 3000, SB_TEMP_C = 10, DIFFER_KT = 5;
    const num = v => (v === undefined || v === null || typeof v === 'object' || v === '') ? NaN : Number(v);
    const rwyKey = r => String(r || '').trim().toUpperCase().replace(/^0+(?=\d)/, '');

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
            maxKg: Math.round(num(r.max_weight) * k), plannedKg: Math.round(num(c.planned_weight) * k), tempC: num(c.temperature) };
        return Object.values(out).every(Number.isFinite) ? out : null;
    };

    /** Picks the speeds to show. N1 always from iFly. */
    M.choose = function ({ ifly, iflyScaled, sb, weightKg, oatC, acapKg = null }) {
        const own = { v1: ifly.v1, vr: ifly.vr, v2: ifly.v2 };
        let use = own, source = iflyScaled ? 'iFly, adjusted to weight' : 'iFly', differ = false, maxKg = acapKg;
        if (sb && Math.abs(weightKg - sb.plannedKg) <= SB_WEIGHT_KG && Math.abs(oatC - sb.tempC) <= SB_TEMP_C) {
            const s = M.scaleSpeeds(sb, sb.plannedKg, weightKg);
            differ = ['v1', 'vr', 'v2'].some(k => Math.abs(s[k] - own[k]) > DIFFER_KT);
            use = s; source = 'SimBrief'; maxKg = sb.maxKg;
        }
        return { v1: use.v1, vr: use.vr, v2: use.v2, n1: ifly.n1, source, differ, maxKg };
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = M; else globalThis.M9TO = M;
})();
