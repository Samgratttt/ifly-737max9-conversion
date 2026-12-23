//! MAX 8 Renewed: our package over iFly's MAX 8. Its files come with the release; what is made here is only for livery packs
//! that bring a cabin file of their own. Those skip iFly's small cabin file, and with it the engine wobble, so they get a copy
//! of theirs with the wobble in it, in our package. The packs are only read, and the copies never leave this PC.
use crate::{env::Env, install::write_layout, MAX8_PKG, RENEWED_PKG};
use anyhow::{Context, Result};
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

const PLANES: &str = "SimObjects/Airplanes";
const OURS: &str = "SimObjects/Airplanes/iFly 737-MAX8/model.178Seat/iFly737Max_INTERIOR_178.xml";
const MARK: &str = "<!-- engine wobble mod -->";
const COMMON: &str = "<Include ModelBehaviorFile=\"Asobo\\Common.xml\"/>";

/// The wobble's code, out of our own cabin file.
fn wobble(ours: &str) -> Option<&str> {
    let a = ours.find(MARK)?;
    let b = a + ours[a..].find("</Behaviors>")?;
    Some(ours[a..b].trim_end())
}

/// Whether this is a cabin file over iFly's cabin models that lacks the wobble.
fn wants(x: &str) -> bool {
    let low = x.to_lowercase();
    let model = low.split("modelfile=\"").skip(1).filter_map(|s| s.split('"').next()).any(|m| {
        let m = m.replace('/', "\\");
        m.contains("\\ifly 737-max8\\model\\ifly737max") && m.contains("_interior") && m.ends_with(".gltf")
    });
    model && x.contains("iFly737Max_INTERIOR.xml") && !x.contains("WOBBLE") && x.matches("<Behaviors>").count() == 1 && x.matches("</Behaviors>").count() == 1
}

fn with_wobble(x: &str, code: &str) -> String {
    x.replacen("<Behaviors>", &format!("<Behaviors>\r\n\t\t{COMMON}"), 1).replacen("</Behaviors>", &format!("\t{code}\r\n\t</Behaviors>"), 1)
}

/// The cabin files of all livery packs that load before ours: "<path in the package>" -> what ours has to hold.
fn cabins(community: &Path, code: &str) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    let dirs = |p: &Path| -> Vec<_> { fs::read_dir(p).into_iter().flatten().flatten().filter(|d| d.path().is_dir()).collect() };
    let mut packs = dirs(community);
    packs.sort_by_key(|d| d.file_name().to_string_lossy().to_lowercase());
    for pack in packs {
        let name = pack.file_name().to_string_lossy().to_lowercase();
        if name == MAX8_PKG || name.starts_with("ifly-mod-") || name.as_str() > RENEWED_PKG {
            continue;
        }
        for plane in dirs(&pack.path().join(PLANES)) {
            for model in dirs(&plane.path()).into_iter().filter(|d| d.file_name().to_string_lossy().to_lowercase().starts_with("model")) {
                for f in fs::read_dir(model.path()).into_iter().flatten().flatten() {
                    let n = f.file_name().to_string_lossy().into_owned();
                    let small = f.metadata().is_ok_and(|m| m.len() < 1 << 20);
                    if !small || !n.to_lowercase().ends_with(".xml") {
                        continue;
                    }
                    let Some(x) = fs::read(f.path()).ok().and_then(|d| String::from_utf8(d).ok()).filter(|x| wants(x)) else { continue };
                    let rel = format!("{PLANES}/{}/{}/{n}", plane.file_name().to_string_lossy(), model.file_name().to_string_lossy());
                    out.insert(rel, with_wobble(&x, code));
                }
            }
        }
    }
    out
}

/// Makes the copies for the packs that are here now, and takes away those of packs that are gone. True if anything changed.
pub fn follow_cabins(e: &Env) -> Result<bool> {
    let pkg = e.community.join(RENEWED_PKG);
    let Ok(ours) = fs::read_to_string(pkg.join(OURS)) else { return Ok(false) };
    let Some(code) = wobble(&ours) else { return Ok(false) };
    let want = cabins(&e.community, code);
    let mut changed = false;
    for d in fs::read_dir(pkg.join(PLANES))?.flatten() {
        // iFly's own four are ours to ship; every other folder was made here
        let n = d.file_name().to_string_lossy().into_owned();
        if !n.starts_with("iFly 737-MAX8") && !want.keys().any(|k| k.starts_with(&format!("{PLANES}/{n}/"))) {
            fs::remove_dir_all(d.path()).with_context(|| format!("Couldn't remove {n}"))?;
            changed = true;
        }
    }
    for (rel, x) in &want {
        let p = pkg.join(rel);
        if fs::read(&p).is_ok_and(|d| d == x.as_bytes()) {
            continue;
        }
        fs::create_dir_all(p.parent().unwrap())?;
        fs::write(&p, x).with_context(|| format!("Couldn't write {rel}"))?;
        changed = true;
    }
    if changed {
        write_layout(&pkg)?;
    }
    Ok(changed)
}

#[cfg(test)]
mod tests {
    use super::*;
    const PACK: &str = "<ModelInfo>\r\n<LOD ModelFile=\"..\\..\\iFly 737-MAX8\\model\\iFly737Max_INTERIOR_178.gltf\"/>\r\n\t<Behaviors>\r\n\t\t<Include Path=\"iFly737Max_INTERIOR.xml\"/>\r\n\t</Behaviors>\r\n</ModelInfo>";

    #[test]
    fn a_pack_with_its_own_cabin_gets_the_wobble() {
        let ours = format!("<Behaviors>\r\n\t\t{COMMON}\r\n\t\t{MARK}\r\n\t\t<Component ID=\"WOBBLE_Engines\"/>\r\n\t</Behaviors>");
        let code = wobble(&ours).unwrap();
        assert!(code.starts_with(MARK) && code.ends_with("/>"));
        assert!(wants(PACK));
        let x = with_wobble(PACK, code);
        assert!(!wants(&x) && x.contains(COMMON) && x.ends_with("\r\n\t</Behaviors>\r\n</ModelInfo>"));
        assert!(!wants(&PACK.replace("iFly 737-MAX8", "iFly 737-MAX9")));
        assert!(!wants(&PACK.replace("iFly737Max_INTERIOR.xml", "Own.xml")));
    }
}
