//! Decides when iFly's plugin has to be started again.
//! The plugin links up with the aircraft once. When a flight is restarted the aircraft's systems begin anew, the plugin
//! doesn't notice, and the cockpit stays dead until someone closes and opens it. So: one flight per plugin start.
use crate::link::Said;
use std::time::{Duration, Instant};

/// The aircraft needs a moment after loading before the plugin can find it.
pub const SETTLE: Duration = Duration::from_secs(6);

#[derive(Default)]
pub struct Flights {
    ours: bool,
    /// the running plugin has already been given a flight
    used: bool,
    /// a flight with an iFly MAX has loaded, not dealt with yet
    due: Option<Instant>,
}

impl Flights {
    pub fn hear(&mut self, s: &Said, now: Instant) {
        match s {
            Said::Aircraft(f) => {
                let f = f.to_lowercase();
                self.ours = f.contains("ifly 737-max") || f.contains("ifly-aircraft-737max") || f.contains("ifly-mod-737max");
            }
            Said::Flight(f) => {
                let f = f.to_lowercase();
                // the menus are "flights" too
                if self.ours && !f.contains("mainmenu") && !f.contains("worldmap") {
                    self.due = Some(now)
                }
            }
            _ => {}
        }
    }

    /// True once, when the plugin has to be started again now.
    pub fn reconnect(&mut self, now: Instant) -> bool {
        if self.due.is_none_or(|t| now.duration_since(t) < SETTLE) {
            return false;
        }
        self.due = None;
        std::mem::replace(&mut self.used, true)
    }

    /// Someone else started the plugin again: it can take the next flight, and one that just loaded.
    pub fn fresh_plugin(&mut self) {
        self.used = self.ours;
        self.due = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_second_flight_needs_a_new_plugin() {
        let (mut f, t) = (Flights::default(), Instant::now());
        let at = |s| t + Duration::from_secs(s);
        f.hear(&Said::Aircraft(r"SimObjects\Airplanes\Asobo_C172\aircraft.cfg".into()), at(0));
        f.hear(&Said::Flight("flights\\mainmenu.flt".into()), at(1));
        assert!(!f.reconnect(at(30)), "menus don't count");
        f.hear(&Said::Aircraft(r"SimObjects\Airplanes\iFly 737-MAX9\aircraft.CFG".into()), at(40));
        f.hear(&Said::Flight("a.flt".into()), at(43));
        assert!(!f.reconnect(at(45)) && !f.reconnect(at(60)), "the first flight is the plugin's own");
        // also what it hears after the line dropped: which aircraft is loaded
        for s in [Said::Stopped, Said::Started, Said::Other(1), Said::Aircraft("iFly 737-MAX9".into())] {
            f.hear(&s, at(70))
        }
        assert!(!f.reconnect(at(90)), "pausing and menus in flight don't count");
        f.hear(&Said::Flight("a.flt".into()), at(100));
        assert!(!f.reconnect(at(102)) && f.reconnect(at(107)) && !f.reconnect(at(120)), "a restart does, once");
        f.fresh_plugin();
        f.hear(&Said::Aircraft(r"SimObjects\Airplanes\Asobo_C172\aircraft.cfg".into()), at(130));
        f.hear(&Said::Flight("b.flt".into()), at(131));
        assert!(!f.reconnect(at(150)), "other aircraft don't need it");
    }
}
