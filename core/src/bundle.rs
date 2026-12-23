//! Release format: `index.json` plus data files of concatenated zstd frames.
use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::io::{Read, Write};

pub const FORMAT: u32 = 1;
/// The largest zstd window a patch may use (files up to 1 GB).
pub const WINDOW_LOG: u32 = 30;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Index {
    pub format: u32,
    pub version: String,
    pub ifly_version: String,
    pub assets: Vec<Asset>,
    /// blob id -> where it is
    pub blobs: BTreeMap<String, Blob>,
    pub components: Vec<Component>,
    /// Parts that installers up to 1.4.0 would refuse the whole release for (they know no MAX 8 package). They skip this list; `parse` adds it to `components`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub more: Vec<Component>,
    /// liveries an earlier release had under another name: what was there -> what takes its place
    #[serde(default)]
    pub moved: Vec<Moved>,
    /// what each version brought, for the page shown after an update
    #[serde(default)]
    pub news: Vec<News>,
}

/// Only for what an installer before sets wrote down (see `Installed::sets`), so an id can be used again for another livery.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Moved {
    pub from: String,
    pub to: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct News {
    pub version: String,
    pub title: String,
    pub text: String,
    /// components whose pictures go with it
    #[serde(default)]
    pub items: Vec<String>,
    /// without pictures: "compare" for the MAX 8 and 9 photo, else a short text shown large
    #[serde(default)]
    pub show: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Asset {
    pub name: String,
    pub size: u64,
    pub hash: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Blob {
    pub asset: usize,
    pub off: u64,
    pub len: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Component {
    pub id: String,
    /// "aircraft", "max8" (MAX 8 Renewed), "lights", "livery", or "set": textures several liveries share, installed with the first and removed with the last
    pub kind: String,
    pub title: String,
    #[serde(default)]
    pub airline: String,
    #[serde(default)]
    pub reg: String,
    #[serde(default)]
    pub credit: String,
    pub packages: Vec<String>,
    pub files: Vec<FileEntry>,
    /// ids of the sets this one takes textures from
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub needs: Vec<String>,
    /// the painter's iFly options for this livery
    #[serde(default)]
    pub profile: Option<Profile>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Profile {
    pub name: String,
    pub text: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct FileEntry {
    /// "<package>/<path>"
    pub path: String,
    pub size: u64,
    pub hash: String,
    /// file of the MAX 8 package this one is made from
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub src: Option<Source>,
    /// data for it: with `src` a patch, alone the whole file; absent = an unchanged copy of `src`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub blob: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Source {
    /// in the MAX 8 package, or with `set` "<package>/<path>" in a set this component needs
    pub path: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub set: bool,
    pub size: u64,
    pub hash: String,
}

impl Index {
    pub fn parse(text: &str) -> Result<Self> {
        let mut i: Index = serde_json::from_str(text)?;
        if i.format != FORMAT {
            bail!("This release needs a newer installer. Open the installer again to let it update itself, or download the latest one from GitHub.");
        }
        let more = std::mem::take(&mut i.more);
        i.components.extend(more);
        for c in &i.components {
            for p in &c.packages {
                if !crate::is_our_package(p) {
                    bail!("The release lists an unexpected package: {p}");
                }
            }
            if c.needs.iter().any(|n| i.component(n).map_or(true, |s| s.kind != "set" || !s.needs.is_empty())) {
                bail!("The release lists an unexpected set for {}", c.id);
            }
            for f in &c.files {
                let (pkg, rest) = f.path.split_once('/').unwrap_or(("", ""));
                if !c.packages.iter().any(|p| p == pkg) || !safe_rel(rest) {
                    bail!("The release lists an unexpected file: {}", f.path);
                }
                if let Some(s) = &f.src {
                    if !safe_rel(&s.path) {
                        bail!("The release lists an unexpected source file: {}", s.path);
                    }
                    let known = || c.needs.iter().filter_map(|n| i.component(n)).flat_map(|n| &n.files).any(|x| x.path == s.path && x.hash == s.hash);
                    if s.set && !known() {
                        bail!("The release lists an unexpected source file: {}", s.path);
                    }
                }
                if let Some(b) = &f.blob {
                    if i.blobs.get(b).map_or(true, |b| b.asset >= i.assets.len()) {
                        bail!("The release is incomplete (no data for {})", f.path);
                    }
                }
            }
        }
        for a in &i.assets {
            if a.name.contains(['/', '\\', ':']) || a.name.contains("..") {
                bail!("The release lists an unexpected download: {}", a.name);
            }
        }
        Ok(i)
    }

    pub fn component(&self, id: &str) -> Option<&Component> {
        self.components.iter().find(|c| c.id == id)
    }

    /// The same ids with the sets they need, and without sets nothing here needs.
    pub fn with_sets(&self, ids: &[String]) -> Vec<String> {
        let is_set = |i: &String| self.component(i).is_some_and(|c| c.kind == "set");
        let mut v: Vec<String> = ids.iter().filter(|i| !is_set(i)).cloned().collect();
        let mut sets: Vec<String> = v.iter().filter_map(|i| self.component(i)).flat_map(|c| c.needs.clone()).collect();
        sets.sort();
        sets.dedup();
        v.extend(sets);
        v
    }

    /// Data files needed for a set of components.
    pub fn assets_for(&self, ids: &[String]) -> Vec<usize> {
        let mut v: Vec<usize> = self
            .components
            .iter()
            .filter(|c| ids.contains(&c.id))
            .flat_map(|c| &c.files)
            .filter_map(|f| f.blob.as_ref())
            .map(|b| self.blobs[b].asset)
            .collect();
        v.sort_unstable();
        v.dedup();
        v
    }
}

/// A plain relative path: no drive, no "..", no absolute start.
pub fn safe_rel(p: &str) -> bool {
    !p.is_empty()
        && !p.contains(['\\', ':'])
        && p.split('/').all(|s| !s.is_empty() && s != "." && s != "..")
}

/// Files that only exist because the aircraft has been used: logins, machine paths, caches. They never go in a release.
pub fn is_private(rel: &str) -> bool {
    let l = rel.to_ascii_lowercase();
    l == "changes.md" || l.starts_with("data/tool/efb/data/")
        || l == "data/tool/efb/config.ini"
        || l.contains("token")
        || l.ends_with("settings.ini")
        || l.ends_with(".log")
        || l.contains("/cookies")
        || l.rsplit('/').next().is_some_and(|n| n.starts_with(".built_by"))
}

pub fn hash(data: &[u8]) -> String {
    blake3::hash(data).to_hex().to_string()
}

pub fn compress(data: &[u8], level: i32) -> Result<Vec<u8>> {
    let mut e = zstd::stream::Encoder::new(Vec::new(), level)?;
    e.set_pledged_src_size(Some(data.len() as u64))?;
    e.write_all(data)?;
    Ok(e.finish()?)
}

pub fn make_patch(old: &[u8], new: &[u8], level: i32) -> Result<Vec<u8>> {
    let mut e = zstd::stream::Encoder::with_ref_prefix(Vec::new(), level, old)?;
    let need = usize::BITS - (old.len() + new.len()).max(1).leading_zeros();
    e.window_log(need.clamp(20, WINDOW_LOG))?;
    e.long_distance_matching(true)?;
    e.set_pledged_src_size(Some(new.len() as u64))?;
    e.write_all(new)?;
    Ok(e.finish()?)
}

pub fn expand(blob: &[u8], old: Option<&[u8]>, size: u64) -> Result<Vec<u8>> {
    let mut out = Vec::with_capacity(size as usize);
    match old {
        Some(o) => {
            let mut d = zstd::stream::Decoder::with_ref_prefix(blob, o)?;
            d.window_log_max(WINDOW_LOG + 1)?;
            d.take(size + 1).read_to_end(&mut out)?;
        }
        None => {
            let d = zstd::stream::Decoder::new(blob)?;
            d.take(size + 1).read_to_end(&mut out)?;
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn patch_roundtrip_is_small() {
        let old: Vec<u8> = (0..3_000_000u32).map(|i| (i.wrapping_mul(2654435761) >> 13) as u8).collect();
        let mut new = old.clone();
        new.splice(1_000_000..1_000_000, std::iter::repeat(7).take(5000));
        new[2_000_000] ^= 0xff;
        let p = make_patch(&old, &new, 5).unwrap();
        assert!(p.len() < 10_000, "{}", p.len());
        assert_eq!(expand(&p, Some(&old), new.len() as u64).unwrap(), new);
    }

    #[test]
    fn rejects_escaping_paths() {
        for p in ["../x", "a/../b", "C:/x", "/x", "a\\b", "", "a//b"] {
            assert!(!safe_rel(p), "{p}");
        }
        assert!(safe_rel("SimObjects/Airplanes/iFly 737-MAX9/aircraft.cfg"));
    }

    #[test]
    fn private_files_are_recognised() {
        for p in ["Data/Tool/EFB/data/navigraph_tokens.json", "Data/Tool/EFB/config.ini", "Data/Tool/settings.ini", "x/.built_by_build_max9"] {
            assert!(is_private(p), "{p}");
        }
        assert!(!is_private("Data/Tool/EFB/port.ini"));
    }
}
