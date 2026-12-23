//! Other people's MAX 8 liveries that carry another plane or maker name than the iFly plane they are made for. The simulator
//! groups by both, so it lists such a livery as a plane of its own. Only those names inside the livery is corrected, after a copy is kept.
use crate::*;
use crate::env::Env;
use anyhow::{anyhow, bail, Context, Result};
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Wrong {
    /// folder in Community
    pub package: String,
    /// the file inside it, with forward slashes
    pub file: String,
    pub livery: String,
    pub has: String,
    pub should: String,
}

/// Where the value of `key` starts and ends, in every line that sets it. Works on bytes: these files come in any encoding.
fn values(cfg: &[u8], key: &str) -> Vec<(usize, usize)> {
    let (mut v, mut at) = (vec![], 0);
    for line in cfg.split_inclusive(|b| *b == b'\n') {
        let start = at;
        at += line.len();
        let Some(eq) = line.iter().position(|b| *b == b'=') else { continue };
        let name = line[..eq].strip_prefix(b"\xef\xbb\xbf").unwrap_or(&line[..eq]);
        if !name.trim_ascii().eq_ignore_ascii_case(key.as_bytes()) {
            continue;
        }
        let rest = &line[eq + 1..];
        let lead = rest.iter().take_while(|b| b.is_ascii_whitespace()).count();
        let (a, len) = if rest.get(lead) == Some(&b'"') {
            let Some(n) = rest[lead + 1..].iter().position(|b| *b == b'"') else { continue };
            (lead + 1, n)
        } else {
            let n = rest[lead..].iter().position(|b| *b == b';' || *b == b'\r' || *b == b'\n').unwrap_or(rest.len() - lead);
            (lead, rest[lead..lead + n].trim_ascii_end().len())
        };
        v.push((start + eq + 1 + a, start + eq + 1 + a + len));
    }
    v
}

fn first(cfg: &[u8], key: &str) -> Option<String> {
    values(cfg, key).first().map(|&(a, b)| String::from_utf8_lossy(&cfg[a..b]).into_owned())
}

/// The iFly plane a livery is made for, and that plane's own name.
const KEYS: [&str; 3] = ["ui_manufacturer", "ui_type", "ui_createdby"];

fn plane(e: &Env, cfg: &[u8]) -> Option<[Option<String>; 3]> {
    let base = first(cfg, "base_container")?;
    let base = base.rsplit(['\\', '/']).next()?.trim().to_string();
    if base.is_empty() || base == ".." || base == "." {
        return None;
    }
    let own = std::fs::read(e.max8.join("SimObjects/Airplanes").join(base).join("aircraft.cfg")).ok()?;
    first(&own, "ui_type").filter(|t| !t.is_empty())?;
    Some(KEYS.map(|k| first(&own, k).filter(|t| !t.is_empty())))
}

fn look(e: &Env, package: &str, file: &Path, rel: String) -> Option<Wrong> {
    let cfg = std::fs::read(file).ok()?;
    let should = plane(e, &cfg)?;
    let mut wrong = KEYS.iter().zip(&should).filter_map(|(k, s)| {
        let s = s.as_ref()?;
        let has = values(&cfg, k).into_iter().map(|(a, b)| String::from_utf8_lossy(&cfg[a..b]).into_owned()).find(|t| t != s)?;
        Some((has, s.clone()))
    });
    let (mut has, mut should) = wrong.next()?;
    for (h, s) in wrong {
        has = format!("{has}, {h}");
        should = format!("{should}, {s}");
    }
    let livery = first(&cfg, "ui_variation").or_else(|| first(&cfg, "title")).unwrap_or_else(|| package.into());
    Some(Wrong { package: package.into(), file: rel, livery, has, should })
}

/// Every livery with a wrong plane name. Reads only.
pub fn find(e: &Env) -> Vec<Wrong> {
    let mut v = vec![];
    let Ok(rd) = std::fs::read_dir(&e.community) else { return v };
    for p in rd.flatten() {
        let package = p.file_name().to_string_lossy().into_owned();
        if package.eq_ignore_ascii_case(MAX8_PKG) || is_our_package(&package) {
            continue;
        }
        let Ok(planes) = std::fs::read_dir(p.path().join("SimObjects/Airplanes")) else { continue };
        for a in planes.flatten() {
            let rel = format!("SimObjects/Airplanes/{}/aircraft.cfg", a.file_name().to_string_lossy());
            v.extend(look(e, &package, &a.path().join("aircraft.cfg"), rel));
        }
    }
    v.sort_by(|a, b| (&a.package, &a.file).cmp(&(&b.package, &b.file)));
    v
}

pub fn backups(e: &Env) -> PathBuf {
    e.state.join("livery-names")
}

fn put(p: &Path, b: &[u8]) -> Result<()> {
    let t = p.with_extension("max9-new");
    std::fs::write(&t, b).and_then(|_| std::fs::rename(&t, p)).inspect_err(|_| { let _ = std::fs::remove_file(&t); }).with_context(|| format!("Couldn't change {}", p.display()))
}

fn keep(e: &Env, package: &str, rel: &str, b: &[u8]) -> Result<()> {
    let t = backups(e).join(package).join(rel);
    if t.exists() {
        return Ok(()); // the first copy is the painter's own
    }
    std::fs::create_dir_all(t.parent().unwrap())?;
    std::fs::write(&t, b).with_context(|| format!("Couldn't keep a copy in {}", t.display()))
}

fn fix_one(e: &Env, w: &Wrong) -> Result<()> {
    let pkg = e.community.join(&w.package);
    let file = pkg.join(&w.file);
    let old = std::fs::read(&file)?;
    let should = plane(e, &old).ok_or_else(|| anyhow!("{} has changed since the check", w.package))?;
    let mut new = old.clone();
    for (k, s) in KEYS.iter().zip(&should) {
        let Some(s) = s else { continue };
        for (a, b) in values(&new, k).into_iter().rev() {
            new.splice(a..b, s.bytes());
        }
    }
    let lay = pkg.join("layout.json");
    let lay_old = std::fs::read(&lay).with_context(|| format!("{} has no layout.json", w.package))?;
    let mut j: serde_json::Value = serde_json::from_slice(lay_old.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&lay_old)).with_context(|| format!("{}'s layout.json can't be read", w.package))?;
    let same = |p: &str| p.replace('\\', "/").eq_ignore_ascii_case(&w.file);
    let entry = j["content"].as_array_mut().and_then(|c| c.iter_mut().find(|f| f["path"].as_str().is_some_and(same)));
    let Some(entry) = entry else { bail!("{}'s layout.json doesn't list its aircraft.cfg", w.package) };
    entry["size"] = new.len().into();
    let lay_new = serde_json::to_vec_pretty(&j)?;
    keep(e, &w.package, &w.file, &old)?;
    keep(e, &w.package, "layout.json", &lay_old)?;
    put(&file, &new)?;
    if let Err(x) = put(&lay, &lay_new) {
        let _ = put(&file, &old); // both or neither
        return Err(x);
    }
    Ok(())
}

/// Corrects every livery `find` reports. Returns how many were fixed and what went wrong with the others.
pub fn fix(e: &Env) -> Result<(usize, Vec<String>)> {
    fix_where(e, |_| true)
}

/// The same without being asked, for packages named like iFly's own (ifly-aircraft-737max8-SWA-N8977G). Runs when the
/// simulator has closed and when the installer opens, so a new livery is right from the next start of the simulator.
pub fn fix_new(e: &Env) -> Result<(usize, Vec<String>)> {
    fix_where(e, |package| package.to_lowercase().contains("ifly-aircraft"))
}

fn fix_where(e: &Env, wanted: impl Fn(&str) -> bool) -> Result<(usize, Vec<String>)> {
    if e.sim_running() {
        bail!("Close Flight Simulator first.");
    }
    let (mut n, mut bad) = (0, vec![]);
    for w in find(e).into_iter().filter(|w| wanted(&w.package)) {
        match fix_one(e, &w) {
            Ok(()) => n += 1,
            Err(x) => bad.push(format!("{}: {x:#}", w.package)),
        }
    }
    Ok((n, bad))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn tree(name: &str) -> Env {
        let root = std::env::temp_dir().join(format!("max9names-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let e = Env::at(root.join("Packages"), root.join("exe.xml"), root.join("WASM"), root.join("state"), "Test folder");
        for (d, t) in [("iFly 737-MAX8", "737-MAX8 (178Seats)"), ("iFly 737-MAX8-189Seats", "737-MAX8 (189Seats)")] {
            let p = e.max8.join("SimObjects/Airplanes").join(d);
            std::fs::create_dir_all(&p).unwrap();
            std::fs::write(p.join("aircraft.cfg"), format!("ui_createdby=\"iFly Development Team\"\r\nui_manufacturer=\"iFly Jets\"\r\nui_type=\"{t}\"\r\n")).unwrap();
        }
        e
    }
    fn livery(e: &Env, pkg: &str, cfg: &[u8]) -> PathBuf {
        let p = e.community.join(pkg).join("SimObjects/Airplanes/x");
        std::fs::create_dir_all(&p).unwrap();
        std::fs::write(p.join("aircraft.cfg"), cfg).unwrap();
        let l = format!(r#"{{"content":[{{"path":"SimObjects\\Airplanes\\X\\aircraft.cfg","size":{},"date":5}},{{"path":"other","size":1,"date":2}}]}}"#, cfg.len());
        std::fs::write(e.community.join(pkg).join("layout.json"), l).unwrap();
        p.join("aircraft.cfg")
    }
    #[test]
    fn corrects_only_the_name_and_keeps_a_copy() {
        let e = tree("fix");
        let cfg = b"[VARIATION]\r\nbase_container = \"..\\iFly 737-MAX8\"\r\n[FLTSIM.0]\r\nui_type=\"737-MAX8\" ;note\r\nui_variation=\"Caf\xe9\"\r\n[FLTSIM.1]\r\nUI_TYPE = 737-MAX8 ; n\r\n";
        let f = livery(&e, "scat", cfg);
        assert_eq!(find(&e).len(), 1);
        assert_eq!(fix(&e).unwrap(), (1, vec![]));
        let want = b"[VARIATION]\r\nbase_container = \"..\\iFly 737-MAX8\"\r\n[FLTSIM.0]\r\nui_type=\"737-MAX8 (178Seats)\" ;note\r\nui_variation=\"Caf\xe9\"\r\n[FLTSIM.1]\r\nUI_TYPE = 737-MAX8 (178Seats) ; n\r\n";
        assert_eq!(std::fs::read(&f).unwrap(), want);
        assert!(find(&e).is_empty());
        let j: serde_json::Value = serde_json::from_slice(&std::fs::read(e.community.join("scat/layout.json")).unwrap()).unwrap();
        assert_eq!(j["content"][0]["size"], want.len());
        assert_eq!(j["content"][1]["size"], 1);
        assert_eq!(std::fs::read(backups(&e).join("scat/SimObjects/Airplanes/x/aircraft.cfg")).unwrap(), cfg);
    }
    #[test]
    fn another_maker_makes_another_plane_too() {
        let e = tree("maker");
        let f = livery(&e, "hues", b"base_container = \"..\\iFly 737-MAX8\"\r\nui_manufacturer=\"iFly Jets\"\r\nui_type=\"737-MAX8\"\r\nui_createdby=\"Zaph | Hues\"\r\nui_variation=\"N1\"\r\n");
        livery(&e, "maker-only", b"base_container = \"..\\iFly 737-MAX8\"\r\nui_type=\"737-MAX8 (178Seats)\"\r\nui_createdby=\"Someone\"\r\n");
        let w = find(&e);
        assert_eq!(w.len(), 2);
        assert_eq!((w[0].has.as_str(), w[0].should.as_str()), ("737-MAX8, Zaph | Hues", "737-MAX8 (178Seats), iFly Development Team"));
        assert_eq!(fix(&e).unwrap(), (2, vec![]));
        assert!(find(&e).is_empty());
        assert_eq!(std::fs::read(f).unwrap(), b"base_container = \"..\\iFly 737-MAX8\"\r\nui_manufacturer=\"iFly Jets\"\r\nui_type=\"737-MAX8 (178Seats)\"\r\nui_createdby=\"iFly Development Team\"\r\nui_variation=\"N1\"\r\n");
    }
    #[test]
    fn by_itself_only_packages_named_like_iflys() {
        let e = tree("auto");
        let cfg = b"base_container=\"..\\iFly 737-MAX8\"\nui_type=\"737-MAX8\"\n";
        livery(&e, "iFly-Aircraft-737max8-SWA-N1", cfg);
        let other = livery(&e, "hues-pack", cfg);
        assert_eq!(fix_new(&e).unwrap(), (1, vec![]));
        assert_eq!(std::fs::read(other).unwrap(), cfg);
        assert_eq!(find(&e).iter().map(|w| w.package.as_str()).collect::<Vec<_>>(), ["hues-pack"]);
        assert_eq!(fix_new(&e).unwrap(), (0, vec![]));
    }
    #[test]
    fn leaves_right_ones_other_planes_and_ours_alone() {
        let e = tree("leave");
        livery(&e, "southwest", b"base_container=\"..\\iFly 737-MAX8-189Seats\"\nui_type=\"737-MAX8 (189Seats)\" ;required\n");
        livery(&e, "a320", b"base_container=\"..\\FNX320\"\nui_type=\"A320\"\n");
        livery(&e, "ifly-mod-737max9-livery-UAL-N1", b"base_container=\"..\\iFly 737-MAX8\"\nui_type=\"wrong\"\n");
        assert!(find(&e).is_empty());
        assert_eq!(fix(&e).unwrap(), (0, vec![]));
    }
    #[test]
    fn a_livery_without_its_file_list_is_not_touched() {
        let e = tree("nolayout");
        let cfg = b"base_container=\"..\\iFly 737-MAX8\"\nui_type=\"737-MAX8\"\n";
        let f = livery(&e, "odd", cfg);
        std::fs::remove_file(e.community.join("odd/layout.json")).unwrap();
        let (n, bad) = fix(&e).unwrap();
        assert_eq!((n, bad.len()), (0, 1));
        assert_eq!(std::fs::read(f).unwrap(), cfg);
    }
}
