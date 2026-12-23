//! The installer without its window, for tests: max9cli status | install <all|id...> | repair | folder | style | startup [fix] | names [fix] | uninstall
//! max9cli stamp <installer.exe> <version> <release folder>      adds the installer and installer.json to a release
//! max9cli renew <installer.exe> <its version>                   updates that installer from the release
use anyhow::Result;
use max9core::{env::Env, fetch::Origin, install, names, renew};
use std::sync::atomic::{AtomicBool, Ordering};

fn main() -> Result<()> {
    let a: Vec<String> = std::env::args().skip(1).collect();
    match a.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        ["stamp", exe, version, out] => {
            let (data, name, out) = (std::fs::read(exe)?, "737-MAX-9-Installer.exe", std::path::Path::new(out));
            let asset = max9core::bundle::Asset { name: name.into(), size: data.len() as u64, hash: max9core::bundle::hash(&data) };
            std::fs::write(out.join(name), &data)?;
            std::fs::write(out.join(renew::FILE), serde_json::to_string(&renew::Newest { version: version.into(), asset })?)?;
            return Ok(());
        }
        ["renew", exe, version] => {
            let (o, exe) = (Origin::detect(), std::path::Path::new(exe));
            match renew::check(&o, version) {
                Some(n) => println!("{} from {}", n.version, renew::install(&o, &n, exe, &exe.with_file_name("cache"), &Default::default(), &|_| ())?.display()),
                None => println!("nothing newer"),
            }
            renew::tidy(exe);
            return Ok(());
        }
        _ => {}
    }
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
            println!("other cockpit: {}", r.other_cockpit);
        }
        Some("repair") => {
            let o = Origin::detect();
            let r = install::repair(&e, &o.index()?, &o, &stop, &on)?;
            println!("checked {}, fixed {:?}", r.checked, r.fixed);
        }
        Some("folder") => println!("put right: {}", install::right_folder(&e)?),
        Some("style") => println!("style: {:?}", install::follow_style(&e)?),
        Some("engine") => {
            let ix = Origin::detect().index()?;
            let want = a[1..].iter().filter_map(|p| p.split_once('=')).map(|(i, g)| (i.to_string(), g.to_string())).collect();
            install::set_engines(&e, &ix, &want)?;
            println!("engines: {:?}", install::engines(&e, &ix));
        }
        Some("startup") => {
            if a.get(1).map(String::as_str) == Some("fix") {
                install::startup_fix(&e)?
            }
            println!("{:?}", install::startup_look(&e))
        }
        Some("names") => {
            for w in names::find(&e) {
                println!("{} | {} | {} -> {}", w.package, w.livery, w.has, w.should);
            }
            if a.get(1).map(String::as_str) == Some("fix") {
                println!("fixed: {:?}, copies in {}", names::fix(&e)?, names::backups(&e).display());
            }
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
