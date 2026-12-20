//! The installer keeps itself up to date: a small `installer.json` in each release names the newest one.
//! That file stays readable for every installer ever published, so its three fields must never change.
use crate::{bundle::Asset, fetch::Origin};
use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;

pub const FILE: &str = "installer.json";

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Newest {
    pub version: String,
    pub asset: Asset,
}

fn parts(v: &str) -> Option<Vec<u32>> {
    v.split('.').map(|p| p.parse().ok()).collect()
}

pub fn is_newer(a: &str, than: &str) -> bool {
    matches!((parts(a), parts(than)), (Some(a), Some(b)) if a > b)
}

/// The release's installer if it is newer than this one. A release without the file has nothing to offer.
pub fn check(o: &Origin, mine: &str) -> Option<Newest> {
    let n: Newest = serde_json::from_str(&o.text(FILE).ok()?).ok()?;
    let name = &n.asset.name;
    (is_newer(&n.version, mine) && name.ends_with(".exe") && !name.contains(['/', '\\', ':']) && !name.contains("..")).then_some(n)
}

/// Downloads and checks the new installer, then puts it where `exe` is. Windows lets a running program be renamed,
/// so the old one steps aside first and comes back if anything fails. Returns the program to start.
pub fn install(o: &Origin, n: &Newest, exe: &Path, cache: &Path, stop: &AtomicBool, on: &dyn Fn(i64)) -> Result<PathBuf> {
    let got = o.asset(&n.asset, cache, stop, on)?;
    let (new, old) = (beside(exe, "new"), beside(exe, "old"));
    let placed = (|| -> Result<()> {
        std::fs::copy(&got, &new)?;
        let _ = std::fs::remove_file(&old);
        std::fs::rename(exe, &old)?;
        if let Err(e) = std::fs::rename(&new, exe) {
            std::fs::rename(&old, exe).context("couldn't put the old installer back")?;
            bail!(e)
        }
        Ok(())
    })();
    match placed {
        Ok(()) => Ok(exe.into()),
        Err(e) if exe.is_file() => {
            // a folder this user can't write to: run the new one from the cache
            let _ = std::fs::remove_file(&new);
            if matches!(o, Origin::Web(_)) { Ok(got) } else { Err(e) }
        }
        Err(e) => Err(e),
    }
}

/// Removes what the last update left. The old program may still be closing, so it gets a few tries.
pub fn tidy(exe: &Path) {
    let old = beside(exe, "old");
    for _ in 0..40 {
        if !old.is_file() || std::fs::remove_file(&old).is_ok() {
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(250));
    }
}

fn beside(exe: &Path, ext: &str) -> PathBuf {
    let mut n = exe.file_name().unwrap_or_default().to_os_string();
    n.push(format!(".max9-{ext}"));
    exe.with_file_name(n)
}

#[cfg(test)]
mod tests {
    use super::is_newer;
    #[test]
    fn versions_compare_as_numbers() {
        for (a, b, want) in [("1.0.1", "1.0.0", true), ("1.10.0", "1.9.9", true), ("2.0", "1.9.9", true), ("1.0.0", "1.0.0", false), ("1.0.0", "1.0.1", false), ("x", "1.0.0", false), ("", "1.0.0", false)] {
            assert_eq!(is_newer(a, b), want, "{a} {b}");
        }
    }
}
