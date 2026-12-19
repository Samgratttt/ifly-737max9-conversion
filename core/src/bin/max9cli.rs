//! The installer without its window, for tests: max9cli status | install <all|id...> | uninstall
use anyhow::Result;
use max9core::{env::Env, fetch::Origin, install};
use std::sync::atomic::{AtomicBool, Ordering};

fn main() -> Result<()> {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let e = Env::detect()?;
    let stop = AtomicBool::new(false);
    let stop_at: f64 = std::env::var("MAX9_STOP_AT").ok().and_then(|s| s.parse().ok()).unwrap_or(9.0); // tests of Cancel
    let on = |p: install::Progress| {
        if p.fraction >= stop_at {
            stop.store(true, Ordering::Relaxed)
        }
        if p.phase == "done" || p.phase == "place" {
            println!("{:5.1}% {} {}", p.fraction * 100.0, p.phase, p.label)
        }
    };
    match a.first().map(String::as_str) {
        Some("install") => {
            let (o, t) = (Origin::detect(), std::time::Instant::now());
            let ix = o.index()?;
            let ids: Vec<String> = match a.get(1).map(String::as_str) {
                Some("all") => ix.components.iter().map(|c| c.id.clone()).collect(),
                _ => a[1..].to_vec(),
            };
            let r = install::apply(&e, &ix, &o, &ids, &stop, &on)?;
            println!("installed {} in {:.0} s: {:?}", r.version, t.elapsed().as_secs_f32(), r.components.keys().collect::<Vec<_>>());
        }
        Some("uninstall") => install::uninstall(&e, Origin::detect().index().ok().as_ref(), &on)?,
        _ => {
            let ix = Origin::detect().index()?;
            for c in e.checks(Some(&ix.ifly_version)) {
                println!("{} {}: {}", if c.ok { "ok " } else { "NOT" }, c.title, c.detail)
            }
            for s in install::status(&e, &ix) {
                println!("{:9} {}", s.state, s.id)
            }
        }
    }
    Ok(())
}
