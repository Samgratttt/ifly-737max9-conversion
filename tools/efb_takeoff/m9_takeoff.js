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

    if (typeof module !== 'undefined' && module.exports) module.exports = M; else globalThis.M9TO = M;
})();
