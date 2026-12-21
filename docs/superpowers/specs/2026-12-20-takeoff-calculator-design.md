# MAX 9 takeoff calculator on the tablet

## Why
iFly's takeoff calculation (inside the aircraft's code, which we cannot change) answers "code 25: Takeoff N1
cannot be calculated" at heavy weights, also in iFly's own MAX 8 and also on long runways (LAX). It uses MAX 8
data, so weights a MAX 9 can lift (MTOW 88,314 kg) are refused. Users get an error instead of numbers.

## Goal
The Take Off tab of the MAX 9 tablet looks and works exactly as now (same fields, same result screen), but gives a
result for every weight up to the MAX 9's MTOW, with numbers as close to real as public data allows.

Non-goals: a new page or app; changing iFly's aircraft code; Landing Dispatch / Landing Enroute tabs.
Anti-goals: invented numbers shown as if certain; leaked Boeing manuals as a data source (only public data).

## Approaches considered
1. **iFly's calculation at a lighter weight, scaled up (chosen).** The MAX 9 has the MAX 8's wing and LEAP-1B28
   engines: N1 does not depend on weight, and stall-based speeds rise with the square root of weight. So when iFly
   refuses a weight, ask again at a lighter one it accepts, keep its N1, scale V1/VR/V2 to the real weight.
2. Own calculator for everything from public data: independent of iFly, but every number an estimate. Rejected as
   less accurate.
3. SimBrief only: SimBrief's takeoff data (TLR in the OFP) is for the planned weight and forecast weather of the
   plan, has no N1, and covers only the departure airport. Used as a second source (below), not alone.

## How it decides (agreed with the user)
On Calculate:
1. Send the request to iFly's calculation unchanged. If it answers with a result, that is the iFly result.
2. If it answers code 25/26 (or another weight-related refusal), retry at lighter weights until one is accepted;
   keep that N1 and scale the speeds to the entered weight ("iFly, adjusted to weight").
3. If the tablet's airport is the latest SimBrief plan's departure and the entered runway is in its TLR, and the
   entered weight is within about 3 t and the temperature within about 10 °C of what SimBrief planned: use
   SimBrief's V1/VR/V2 (scaled to the entered weight) and SimBrief's maximum weight for the runway check.
   Otherwise use the iFly-based numbers.
4. N1 always comes from iFly.
5. Runway check: SimBrief's max weight when 3. applies, else Boeing's public MAX 9 airport planning chart (ACAP,
   D6-38A004 Rev K, takeoff runway length by weight, elevation and temperature). If too heavy: say so and show the
   most the aircraft can take off with on that runway today, instead of an error code.
6. The result screen gets one small line: which source gave the speeds ("SimBrief" / "iFly, adjusted to weight"),
   and a note when the two differ by more than 5 kt.

## Accuracy (told to the user)
N1 as iFly's; VR/V2 within about 1-2 kt; V1 about 2-4 kt (it also depends on stopping distance); the runway check
is planning-grade. Before relying on it, measure: predict weights iFly accepts from a lighter one and compare with
iFly's real answer (the user runs these in the sim); tune the scaling until the error is as small as possible.

## Constraints
- Changes live in the tablet's scripts, made by `ifly-737max9-tools/efb_max9.py` (patches, never iFly's files in
  the repo). Never modify 737MAX_Plugin.exe; no disassembly of iFly's aircraft code.
- Same look as the existing page (flat, no new decorations).
- Works offline for the iFly path; SimBrief path only when a plan was fetched.

## Left to the builder
How the result object from iFly is read and rebuilt; the retry weights (e.g. steps of 2 t down from the entered
weight, or straight to a known-good weight); the exact scaling for V1 vs VR/V2 and its minimums (VMCG, V1 <= VR);
digitising the ACAP chart; where the source line sits on the result screen.
