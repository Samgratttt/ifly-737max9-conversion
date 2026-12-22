
// === MAX 9 mod: GSX. The tablet page can't read the simulator, so it gets these variables twice a second
// and may set only the ones in M9GSX_SET. ===
var M9GSX_READ = ["FSDT_GSX_COUATL_STARTED", "FSDT_GSX_REMOTE_PORT", "FSDT_GSX_REFUELING_STATE", "FSDT_GSX_CATERING_STATE", "FSDT_GSX_BOARDING_STATE", "FSDT_GSX_DEBOARDING_STATE", "FSDT_GSX_NUMPASSENGERS_DEBOARDING_TOTAL", "FSDT_GSX_DEBOARDING_CARGO_PERCENT", "FSDT_GSX_DEPARTURE_STATE",
    "FSDT_GSX_FUELHOSE_CONNECTED", "FSDT_GSX_NUMPASSENGERS_BOARDING_TOTAL", "FSDT_GSX_BOARDING_CARGO_PERCENT",
    "FSDT_GSX_AIRCRAFT_EXIT_1_TOGGLE", "FSDT_GSX_AIRCRAFT_EXIT_4_TOGGLE", "FSDT_GSX_AIRCRAFT_SERVICE_1_TOGGLE", "FSDT_GSX_AIRCRAFT_SERVICE_2_TOGGLE", "FSDT_GSX_AIRCRAFT_CARGO_1_TOGGLE", "FSDT_GSX_AIRCRAFT_CARGO_2_TOGGLE",
    "Animation_FWD_Entry_VAL", "Animation_AFT_Entry_VAL", "Animation_FWD_Service_VAL", "Animation_AFT_Service_VAL", "Animation_FWD_Cargo_VAL", "Animation_AFT_Cargo_VAL",
    "VC_Beacon_Light_SW_VAL", "VC_Parking_Brake_SW_VAL", "MAX9_GSX_STEP", "MAX9_GSX_PCT", "MAX9_GSX_ASK", "MAX9_GSX_INIT", "MAX9_OPTIONS", "MAX9_ENGINE", "MAX9_DOOR"];
var M9GSX_SET = ["MAX9_GSX_STEP", "MAX9_GSX_PCT", "MAX9_GSX_ASK", "MAX9_GSX_INIT", "MAX9_OPTIONS", "MAX9_ENGINE", "MAX9_DOOR", "FSDT_GSX_DISABLE_DOORS_MSG", "FSDT_GSX_NUMPASSENGERS"];

function m9gsxStart(instrument) {
    var turn = 0, sw = null, still = 0, seen = false, onVal = 0;
    function get(name, unit) { return SimVar.GetSimVarValue(name, unit || "number"); }
    function frame() { return instrument.querySelector("iframe"); }
    function hear(e) {
        var f = frame();
        if (!f || e.source !== f.contentWindow || !e.data || e.data.m9gsx !== "set") return;
        if (M9GSX_SET.indexOf(e.data.name) >= 0 && isFinite(e.data.value)) SimVar.SetSimVarValue("L:" + e.data.name, "number", Number(e.data.value));
    }
    window.addEventListener("message", hear);
    var timer = setInterval(function() {
        try {
            // which end of the beacon switch is on: where it has been for a second while the light flashes
            var now = get("L:VC_Beacon_Light_SW_VAL");
            if (now !== sw) { sw = now; still = Date.now(); }
            if (Date.now() - still > 1500 && get("L:Anti_Collision_Light_Flash_Display_VAL") > 0) { seen = true; onVal = sw; }
            if (++turn % 10) return;
            var f = frame(), v = {};
            if (!f || !f.contentWindow) return;
            M9GSX_READ.forEach(function(n) { v[n] = Number(get("L:" + n)) || 0; });
            v.TITLE = String(get("TITLE", "string") || "");
            v.BEACON_SEEN = seen;
            v.BEACON_ON_VAL = onVal;
            v.CHOCKS = get("L:iFly_L_MLG_Chock_Display_VAL") > 0 || get("L:iFly_R_MLG_Chock_Display_VAL") > 0 || get("L:iFly_NLG_Chock_Display_VAL") > 0;
            v.ON_GROUND = !!get("SIM ON GROUND", "bool");
            v.ON_RUNWAY = !!get("ON ANY RUNWAY", "bool");
            v.SPEED = Math.abs(get("GROUND VELOCITY", "knots"));
            v.ENG1 = !!get("GENERAL ENG COMBUSTION:1", "bool");
            v.ENG2 = !!get("GENERAL ENG COMBUSTION:2", "bool");
            f.contentWindow.postMessage({ m9gsx: "vars", vars: v }, "*");
        } catch (e) {}
    }, 50);
    return function() { clearInterval(timer); window.removeEventListener("message", hear); };
}
