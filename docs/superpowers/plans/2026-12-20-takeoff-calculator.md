# MAX 9 Takeoff Calculator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The MAX 9 tablet's Take Off tab gives a result for every weight up to 88,314 kg instead of iFly's code 25/26, using iFly's N1, speeds scaled to weight, SimBrief's TLR when it fits, and Boeing's public MAX 9 runway chart.

**Architecture:** One pure JS module (`m9_takeoff.js`, no DOM, unit-tested with `node --test`) holds all maths and choice rules. `efb_max9.py` prepends it to `performance.js` inside the tablet exe and patches three spots in `performance.js`: remember the sent command, intercept a refused takeoff result and retry at lighter weights, and add the source line to the result screen. A Python script measures the scaling error against iFly's real answers through the tablet's socket.io while the sim runs.

**Tech Stack:** Vanilla JS (ES2020, browser + Node 26 for tests), Python 3.14 (`efb_max9.py` patcher, `python-socketio` for the measurement script), Boeing ACAP D6-38A004 Rev K (public PDF).

**Spec:** `D:\MSFS mods\ifly-737max9-conversion\docs\superpowers\specs\2026-12-20-takeoff-calculator-design.md`

## Global Constraints

- MAX 9 MTOW 88,314 kg; weights from the tablet are in kg (command value 14).
- Never modify 737MAX_Plugin.exe; no disassembly of iFly's aircraft code; iFly files never go in the repo, only the patch script.
- Data sources: iFly's own calculation, SimBrief's OFP (`<tlr>`), Boeing ACAP Rev K. Never leaked FCOM/QRH copies.
- Same look as the existing page: no new decorations; one small text line for the source.
- N1 always from iFly. SimBrief used only when: same airport ICAO and runway is in its TLR, |weight − planned| ≤ 3,000 kg, |OAT − planned| ≤ 10 °C.
- Disagreement note when iFly-based and SimBrief speeds differ by > 5 kt on any of V1/VR/V2.
- Source line text exactly: `Speeds: SimBrief`, `Speeds: iFly`, `Speeds: iFly, adjusted to weight`; note text exactly: `SimBrief and iFly differ by more than 5 kt`.
- Too heavy for the runway: `Too heavy for this runway. Max takeoff weight today: <N> kg` (N rounded down to 100 kg).
- Check scripts finish in about a minute; sim must be closed before installing the tablet exe.

## Review Focus

- SimBrief OFP in lbs (`<params><units>lbs`) → planned/max weights converted to kg before any comparison (test in Task 2).
- No SimBrief plan, SimBrief unreachable or CORS-blocked → calculation still works from iFly alone, no error popup (test in Task 2, check in Task 4).
- Every retry weight also refused (e.g. hot-and-high where N1 itself fails) → iFly's original error popup shown unchanged, not a loop (test in Task 1, check in Task 4).
- Runway identifiers typed differently (`06R` vs `6R`, lower case) → still matched to the TLR (test in Task 2).
- Scaled V1 would exceed VR, or scaling of a result that already succeeded → V1 ≤ VR always; a weight iFly accepts is shown exactly as iFly gives it (tests in Task 1).

---

### Task 1: Speed scaling and retry weights

**Files:**
- Create: `D:\MSFS mods\ifly-737max9-tools\efb_takeoff\m9_takeoff.js`
- Test: `D:\MSFS mods\ifly-737max9-tools\efb_takeoff\m9_takeoff.test.js`

**Interfaces:**
- Produces (module works as CommonJS for Node and sets `globalThis.M9TO` in the browser):
  - `scaleSpeeds({v1, vr, v2}, fromKg: number, toKg: number) -> {v1, vr, v2}` integers; factor `sqrt(toKg/fromKg)` on all three, then `v1 = min(v1, vr)`.
  - `retryWeights(kg: number) -> number[]` descending: `kg − 4000, kg − 8000, …` stopping above 50,000 kg (never includes kg itself; empty if kg ≤ 54,000).
  - `MTOW_KG = 88314`, `isRefusal(code) -> boolean` true for 25 and 26 only.

- [ ] **Step 1: Write the failing tests**

```js
const t = require('node:test'), a = require('node:assert'), M = require('./m9_takeoff.js');
t.test('same weight is unchanged', () => a.deepStrictEqual(M.scaleSpeeds({v1:140,vr:142,v2:148},70000,70000),{v1:140,vr:142,v2:148}));
t.test('heavier raises by sqrt', () => a.deepStrictEqual(M.scaleSpeeds({v1:140,vr:142,v2:148},64000,80266),{v1:157,vr:159,v2:166}));
t.test('v1 never above vr', () => { const s = M.scaleSpeeds({v1:150,vr:149,v2:155},60000,85000); a.ok(s.v1 <= s.vr); });
t.test('retry weights', () => { a.deepStrictEqual(M.retryWeights(80266).slice(0,3),[76266,72266,68266]); a.ok(M.retryWeights(80266).every(w => w > 50000)); a.deepStrictEqual(M.retryWeights(54000),[]); });
t.test('refusal codes', () => { a.ok(M.isRefusal(25)); a.ok(M.isRefusal(26)); a.ok(!M.isRefusal(27)); a.ok(!M.isRefusal(0)); });
```

- [ ] **Step 2: Run and see it fail** — `node --test efb_takeoff/` → FAIL, cannot find module.
- [ ] **Step 3: Implement the four exports in `m9_takeoff.js`** (UMD tail: `if (typeof module !== 'undefined') module.exports = M; else globalThis.M9TO = M;`).
- [ ] **Step 4: Run** — `node --test efb_takeoff/` → all pass.
- [ ] **Step 5: Commit** — `git add efb_takeoff && git commit -m "takeoff: speed scaling and retry weights"`

### Task 2: SimBrief TLR reading and source choice

**Files:**
- Modify: `efb_takeoff/m9_takeoff.js`, `efb_takeoff/m9_takeoff.test.js`
- Create: `efb_takeoff/fixtures/ofp_kg.json`, `efb_takeoff/fixtures/ofp_lbs.json` (cut-down SimBrief `json=v2` OFPs: `params.units`, `origin.icao_code`, `tlr.takeoff.conditions`, two `tlr.takeoff.runway` entries — values from the CYUL plan: 06L v1 149 vr 151 v2 157 max_weight 80401, 06R 145/145/151 max 78268, planned 66360, temperature −2; the lbs fixture has the same in lbs)

**Interfaces:**
- Consumes: `scaleSpeeds` (Task 1).
- Produces:
  - `tlrRunway(ofp: object, icao: string, rwy: string) -> {v1, vr, v2, maxKg, plannedKg, tempC} | null` (runway match ignores case and a leading zero; null when ICAO differs, runway missing, or OFP has no `tlr`).
  - `choose({ifly: {v1,vr,v2,n1}, iflyScaled: boolean, sb: ReturnType<tlrRunway>|null, weightKg, oatC}) -> {v1, vr, v2, n1, source: 'SimBrief'|'iFly'|'iFly, adjusted to weight', differ: boolean, maxKg: number|null}`; when SimBrief is used its speeds are `scaleSpeeds(sb, sb.plannedKg, weightKg)`.

- [ ] **Step 1: Write the failing tests**

```js
const kg = require('./fixtures/ofp_kg.json'), lb = require('./fixtures/ofp_lbs.json');
t.test('reads runway', () => a.deepStrictEqual(M.tlrRunway(kg,'CYUL','06R'),{v1:145,vr:145,v2:151,maxKg:78268,plannedKg:66360,tempC:-2}));
t.test('runway spelling', () => a.ok(M.tlrRunway(kg,'cyul','6r')));
t.test('other airport', () => a.strictEqual(M.tlrRunway(kg,'KLAX','06R'),null));
t.test('lbs converted', () => a.ok(Math.abs(M.tlrRunway(lb,'CYUL','06R').plannedKg - 66360) <= 1));
t.test('simbrief used when close', () => { const r = M.choose({ifly:{v1:140,vr:141,v2:147,n1:97.1},iflyScaled:false,sb:M.tlrRunway(kg,'CYUL','06R'),weightKg:67000,oatC:2});
  a.strictEqual(r.source,'SimBrief'); a.strictEqual(r.n1,97.1); a.strictEqual(r.maxKg,78268); });
t.test('too far from plan', () => a.strictEqual(M.choose({ifly:{v1:140,vr:141,v2:147,n1:97},iflyScaled:true,sb:M.tlrRunway(kg,'CYUL','06R'),weightKg:70000,oatC:2}).source,'iFly, adjusted to weight'));
t.test('no plan', () => { const r = M.choose({ifly:{v1:140,vr:141,v2:147,n1:97},iflyScaled:false,sb:null,weightKg:70000,oatC:2}); a.strictEqual(r.source,'iFly'); a.strictEqual(r.maxKg,null); });
t.test('differ flag', () => a.ok(M.choose({ifly:{v1:130,vr:131,v2:137,n1:97},iflyScaled:false,sb:M.tlrRunway(kg,'CYUL','06R'),weightKg:66360,oatC:-2}).differ));
```

- [ ] **Step 2: Run and see it fail** — `node --test efb_takeoff/` → FAIL, `tlrRunway is not a function`.
- [ ] **Step 3: Implement `tlrRunway` and `choose`** (lbs → kg factor 1/2.20462; OFP numbers arrive as strings).
- [ ] **Step 4: Run** — all pass.
- [ ] **Step 5: Commit** — `git commit -am "takeoff: simbrief tlr and source choice"` (add fixtures).

### Task 3: Boeing ACAP runway limit

**Files:**
- Create: `efb_takeoff/acap_max9.json` (digitised MAX 9 / LEAP-1B28 takeoff runway length charts from ACAP D6-38A004 Rev K section 3.3, standard day and ISA+ variants: for each chart, curves of runway length (m) vs weight (kg) per airport elevation (ft))
- Create: `efb_takeoff/digitise_acap.py` (renders the chart pages from the PDF and records the curve points; keeps the page numbers it used in the JSON's `source` field)
- Modify: `efb_takeoff/m9_takeoff.js`, test file

**Interfaces:**
- Produces: `acapMaxKg(chart: object, elevFt: number, oatC: number, runwayM: number) -> number` — bilinear interpolation over elevation and ISA deviation (`oatC − (15 − 1.98·elevFt/1000)`), inverting length→weight; clamps to `[chart.minKg, MTOW_KG]`; above the hottest chart it extrapolates no further than the last chart (returns that chart's value).
- `choose` gains `acapKg: number` in its input; `maxKg` = SimBrief's when SimBrief is used, else `acapKg`.

- [ ] **Step 1: Download ACAP Rev K** to the scratchpad (`https://www.boeing.com/content/dam/boeing/v2/airports/acaps/737MAX_RevK.pdf`), find the 737-9 takeoff runway length pages, digitise with `digitise_acap.py`. Check: plotting the JSON over the rendered page shows the points on the curves (look at the image).
- [ ] **Step 2: Write the failing tests**

```js
const C = require('./acap_max9.json');
t.test('mtow needs a long runway at sea level ISA', () => { const w = M.acapMaxKg(C,0,15,4000); a.strictEqual(w, M.MTOW_KG); });
t.test('monotonic in runway', () => a.ok(M.acapMaxKg(C,0,15,2200) < M.acapMaxKg(C,0,15,2800)));
t.test('hotter is lower', () => a.ok(M.acapMaxKg(C,0,40,2600) < M.acapMaxKg(C,0,15,2600)));
t.test('higher is lower', () => a.ok(M.acapMaxKg(C,5000,15,2600) < M.acapMaxKg(C,0,15,2600)));
t.test('matches chart point', () => { const p = C.check; a.ok(Math.abs(M.acapMaxKg(C,p.elevFt,p.oatC,p.runwayM) - p.kg) <= 500); });
```
(`C.check` is one point read straight off the chart by eye, written into the JSON by the digitiser step.)

- [ ] **Step 3: Run and see it fail**, **Step 4: implement `acapMaxKg` and the `choose` change**, **Step 5: run → pass** (Task 2 tests updated to pass `acapKg`).
- [ ] **Step 6: Commit** — `git commit -am "takeoff: boeing acap runway limit"` (add json and digitiser).

### Task 4: Wire it into the tablet

**Files:**
- Modify: `D:\MSFS mods\ifly-737max9-tools\efb_max9.py` (`patch_js` branch for `performance.js`)
- Test: `D:\MSFS mods\ifly-737max9-tools\efb_takeoff\test_patch.py`

**Interfaces:**
- Consumes: everything above via `globalThis.M9TO`.
- Patch points in `performance.js` (each `sub_n` with an exact expected count of 1):
  1. Prepend the contents of `m9_takeoff.js`.
  2. In `handleCalculate`, after `const command = this.calculator.calculate(this.currentTab, 'normal');` add `this._m9cmd = command;`.
  3. In `applyCalculationResultFromMemoryAfterCalc`, takeoff branch: before `showCalculationErrorPopup`, if `M9TO.isRefusal(t.lastError)` and not already retrying, call `this.m9Retry(t)` and return. `m9Retry` (added as a method by the patch) resends `this._m9cmd` with value index 13 replaced by each `M9TO.retryWeights(original)` weight via `this.calculator.sendCommand`, waits 160 ms per try reading `window.perfResultListener.currentPerfData.takeoff`; first success → `scaleSpeeds` to the original weight, `choose`, then `displayTakeoffResults` with the chosen v1/vr/v2/n1; all refused → original popup with the original code.
  4. After every takeoff result (also iFly-accepted ones) run `choose` with SimBrief + ACAP and append the source line (and the note/too-heavy line when they apply) in the existing `.result-content`, in the page's normal small text style.
- SimBrief OFP: fetched once per Calculate from `https://www.simbrief.com/api/xml.fetcher.php?userid=<id>&json=v2`, id from the tablet's own `GET /api/simbrief/get-id`; any failure → `sb = null` silently. If the fetch is blocked (CORS), read it through the tablet's existing `/api/simbrief/parse-xml` instead if that carries `tlr`; otherwise ship without SimBrief and say so to the user.

- [ ] **Step 1: Write the failing test** `test_patch.py`: run `patch_js("templates/js/Performance/performance.js", original)` on the extracted original (`scratchpad\efb\src\templates\js\Performance\performance.js`) and assert the result contains `M9TO`, `this._m9cmd = command;`, `m9Retry(`, and that `node --check` on the patched file succeeds.
- [ ] **Step 2: Run** `python efb_takeoff/test_patch.py` → FAIL.
- [ ] **Step 3: Implement the patch** in `efb_max9.py`.
- [ ] **Step 4: Run** → pass; then `python efb_max9.py` build → `expect` set unchanged, exe builds.
- [ ] **Step 5: Install** (sim closed, check `tasklist`), open the tablet in a browser at `http://localhost:8085` without the sim: page loads, no console errors, Take Off tab looks unchanged.
- [ ] **Step 6: Commit** — `git commit -am "tablet: max9 takeoff calculator"`.

### Task 5: Measure accuracy in the sim

**Files:**
- Create: `efb_takeoff/measure.py` (python-socketio client to `http://localhost:8085`, same `send_message` event as `ifly-data-fetcher.js`; sends JS2WASM_PERF_TAKEOFF for weights 56–74 t in 2 t steps at sea level, 3,000 m, ISA, flaps 5/15/25; reads the result the tablet's listener reads)

- [ ] **Step 1:** Ask the user to start the sim with the MAX 9 at a gate and the tablet running. Run `measure.py` (≤ 1 min). For each pair (light weight W1 accepted, heavier W2 accepted) compare `scaleSpeeds(ifly(W1), W1, W2)` with `ifly(W2)`.
- [ ] **Step 2:** Report the max error per speed. Target VR/V2 ≤ 2 kt, V1 ≤ 4 kt. If over, fit a per-speed exponent (replace `sqrt` with `(to/from)^k`, one `k` per speed and flap) from the measurements, put the fitted `k` values in `m9_takeoff.js`, update Task 1's expected numbers, rerun tests and `measure.py`.
- [ ] **Step 3:** Ask the user to recheck the original failing case (MDST, flaps 25, TO, 80,266 kg, 32 °C, 2,620 m) and a SimBrief departure.
- [ ] **Step 4: Commit** — `git commit -am "takeoff: tuned scaling from sim measurements"`.
