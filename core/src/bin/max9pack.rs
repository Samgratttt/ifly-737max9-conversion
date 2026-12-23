//! Makes a release from the finished packages: max9pack <plan.json> <out folder>
//! A file equal to one in the MAX 8 becomes "copy", a changed one a patch, the rest is stored. iFly's files never go in.
use anyhow::{bail, Context, Result};
use max9core::{bundle::*, TABLET, TABLET_OLD};
use rayon::prelude::*;
use serde::Deserialize;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

#[derive(Deserialize)]
struct Plan {
    version: String,
    community: PathBuf,
    max8: PathBuf,
    level: i32,
    components: Vec<Part>,
    #[serde(default)]
    news: Vec<News>,
    #[serde(default)]
    moved: Vec<Moved>,
}

#[derive(Deserialize)]
struct Part {
    id: String,
    kind: String,
    title: String,
    #[serde(default)]
    airline: String,
    #[serde(default)]
    reg: String,
    #[serde(default)]
    credit: String,
    packages: Vec<String>,
    /// where they are, if not in `community`
    #[serde(default)]
    root: Option<PathBuf>,
    #[serde(default)]
    needs: Vec<String>,
    #[serde(default)]
    profile: Option<Profile>,
    /// data files are grouped by this, so a pair of sister liveries shares one download
    group: String,
}

struct Known {
    path: String,
    size: u64,
    hash: String,
}

struct Todo {
    blob: String,
    src: Option<PathBuf>,
    file: PathBuf,
    group: String,
}

const IN_USE: &str = "iFly 737-MAX9/model/iFly737Max_INTERIOR.xml";
const SPARE: &str = "SimObjects/Airplanes/iFly 737-MAX8/VCStyle/iFly/iFly737Max_INTERIOR.xml";

fn scan(root: &Path) -> Vec<Known> {
    let v: Vec<String> = walkdir::WalkDir::new(root)
        .sort_by_file_name()
        .into_iter()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().is_file())
        .map(|e| e.path().strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/"))
        .filter(|r| !is_private(r))
        .collect();
    v.into_par_iter()
        .map(|path| {
            let d = fs::read(root.join(&path)).unwrap();
            Known { size: d.len() as u64, hash: hash(&d), path }
        })
        .collect()
}

fn main() -> Result<()> {
    let a: Vec<String> = std::env::args().collect();
    let plan: Plan = serde_json::from_str(&fs::read_to_string(&a[1])?)?;
    let out = PathBuf::from(&a[2]);
    fs::create_dir_all(&out)?;
    let man = fs::read_to_string(plan.max8.join("manifest.json"))?;
    let man: serde_json::Value = serde_json::from_str(man.trim_start_matches('\u{feff}'))?;

    let m8 = scan(&plan.max8);
    let by_hash: HashMap<&str, &Known> = m8.iter().rev().map(|m| (m.hash.as_str(), m)).collect();
    let by_rel: HashMap<String, &Known> = m8.iter().map(|m| (m.path.to_lowercase(), m)).collect();
    let mut by_name: HashMap<String, Vec<&Known>> = HashMap::new();
    for m in &m8 {
        by_name.entry(m.path.rsplit('/').next().unwrap().to_lowercase()).or_default().push(m)
    }
    println!("MAX 8: {} files", m8.len());

    let mut comps = vec![];
    let mut todo: Vec<Todo> = vec![];
    let mut seen: HashMap<String, usize> = HashMap::new();
    // the files of every set, by id: "<package>/<path>", and where the set's package is
    let mut sets: HashMap<String, (PathBuf, Vec<Known>)> = HashMap::new();
    let (mut copied, mut patched, mut stored) = (0u64, 0u64, 0u64);
    for p in &plan.components {
        let mut files = vec![];
        let home = p.root.as_ref().unwrap_or(&plan.community);
        let near_set = |n: &str| p.needs.iter().filter_map(|s| sets.get(s)).find_map(|(r, v)| v.iter().find(|k| k.path.rsplit('/').next().unwrap().eq_ignore_ascii_case(n)).map(|k| (r, k)));
        for pkg in &p.packages {
            let root = home.join(pkg);
            let list = scan(&root);
            if list.is_empty() {
                bail!("{pkg} is empty or missing")
            }
            for k in list.into_iter().filter(|k| k.path != "layout.json") {
                let path = format!("{pkg}/{}", k.path);
                let source = |s: &Known| Source { path: s.path.clone(), set: false, size: s.size, hash: s.hash.clone() };
                if k.size == 0 {
                    files.push(FileEntry { path, size: 0, hash: k.hash, src: None, blob: None });
                    continue;
                }
                // the cockpit file in use is made from iFly's spare copy: the one in use changes with the pilot's switch style
                let spare = k.path.ends_with(IN_USE).then(|| by_rel.get(&SPARE.to_lowercase()).copied()).flatten();
                if let Some(s) = by_hash.get(k.hash.as_str()) {
                    copied += k.size;
                    files.push(FileEntry { path, size: k.size, hash: k.hash, src: Some(source(s)), blob: None });
                    continue;
                }
                let last = k.path.rsplit('/').next().unwrap();
                if let Some((r, s)) = near_set(last).filter(|(_, s)| s.size > 0) {
                    let src = Some(Source { path: s.path.clone(), set: true, size: s.size, hash: s.hash.clone() });
                    if s.hash == k.hash {
                        copied += k.size;
                        files.push(FileEntry { path, size: k.size, hash: k.hash, src, blob: None });
                        continue;
                    }
                    let id = hash(format!("{}+{}", s.hash, k.hash).as_bytes())[..24].to_string();
                    patched += k.size;
                    if !seen.contains_key(&id) {
                        seen.insert(id.clone(), todo.len());
                        todo.push(Todo { blob: id.clone(), src: Some(r.join(&s.path)), file: root.join(&k.path), group: p.group.clone() });
                    }
                    files.push(FileEntry { path, size: k.size, hash: k.hash, src, blob: Some(id) });
                    continue;
                }
                let m8rel = k.path.replace("iFly 737-MAX9", "iFly 737-MAX8").replace("_MAX9/", "/").replace(TABLET, TABLET_OLD).to_lowercase();
                let name = k.path.rsplit('/').next().unwrap().to_lowercase();
                let near = || by_name.get(&name).and_then(|v| v.iter().max_by_key(|m| (m.size == k.size, m.size)).copied());
                let src = spare.or_else(|| by_rel.get(&m8rel).copied()).or_else(near).filter(|m| m.size > 0);
                let id = match src {
                    Some(s) => hash(format!("{}+{}", s.hash, k.hash).as_bytes()),
                    None => k.hash.clone(),
                }[..24]
                    .to_string();
                if src.is_some() {
                    patched += k.size
                } else {
                    stored += k.size
                }
                match seen.get(&id) {
                    Some(&i) if todo[i].group != p.group => todo[i].group = "shared".into(),
                    Some(_) => {}
                    None => {
                        seen.insert(id.clone(), todo.len());
                        todo.push(Todo { blob: id.clone(), src: src.map(|s| plan.max8.join(&s.path)), file: root.join(&k.path), group: p.group.clone() })
                    }
                }
                files.push(FileEntry { path, size: k.size, hash: k.hash, src: src.map(source), blob: Some(id) });
            }
        }
        if p.kind == "set" {
            let v = files.iter().map(|f: &FileEntry| Known { path: f.path.clone(), size: f.size, hash: f.hash.clone() }).collect();
            sets.insert(p.id.clone(), (home.clone(), v));
        } else if let Some(n) = p.needs.iter().find(|n| !sets.contains_key(*n)) {
            bail!("{} needs {n}, which has to come before it", p.id)
        }
        comps.push(Component {
            id: p.id.clone(),
            kind: p.kind.clone(),
            title: p.title.clone(),
            airline: p.airline.clone(),
            reg: p.reg.clone(),
            credit: p.credit.clone(),
            packages: p.packages.clone(),
            files,
            needs: p.needs.clone(),
            profile: p.profile.clone(),
        });
    }
    println!("{} data items; {:.2} GB copied from the MAX 8 and the sets, {:.2} GB patched, {:.2} GB stored", todo.len(), copied as f64 / 1e9, patched as f64 / 1e9, stored as f64 / 1e9);

    let mut groups: BTreeMap<String, Vec<&Todo>> = BTreeMap::new();
    for t in &todo {
        groups.entry(t.group.clone()).or_default().push(t)
    }
    let pack = |t: &&Todo| -> Result<(String, Vec<u8>)> {
        let d = fs::read(&t.file)?;
        let c = match &t.src {
            Some(s) => make_patch(&fs::read(s)?, &d, plan.level)?,
            None => compress(&d, plan.level)?,
        };
        Ok((t.blob.clone(), c))
    };
    const MAX: u64 = 1_900_000_000; // GitHub takes release files up to 2 GB
    let mut assets: Vec<Asset> = vec![];
    let mut blobs = BTreeMap::new();
    for (g, v) in groups {
        let (big, small): (Vec<&Todo>, Vec<&Todo>) = v.iter().partition(|t| fs::metadata(&t.file).unwrap().len() > (100 << 20));
        let mut done: Vec<(String, Vec<u8>)> = small.par_iter().map(pack).collect::<Result<_>>()?;
        for b in big.chunks(3) {
            done.extend(b.par_iter().map(pack).collect::<Result<Vec<_>>>()?)
        }
        println!("{g}: {} items, {:.1} MB", done.len(), done.iter().map(|d| d.1.len()).sum::<usize>() as f64 / 1e6);
        let mut data: Vec<u8> = vec![];
        let mut n = 1;
        let mut flush = |data: &mut Vec<u8>, n: &mut i32| -> Result<()> {
            let name = format!("max9-{g}-{n}.m9");
            fs::File::create(out.join(&name))?.write_all(data)?;
            assets.push(Asset { name, size: data.len() as u64, hash: hash(data) });
            data.clear();
            *n += 1;
            Ok(())
        };
        let base = blobs.values().map(|b: &Blob| b.asset + 1).max().unwrap_or(0);
        for (id, c) in &done {
            if !data.is_empty() && (data.len() + c.len()) as u64 > MAX {
                flush(&mut data, &mut n)?
            }
            blobs.insert(id.clone(), Blob { asset: base + n as usize - 1, off: data.len() as u64, len: c.len() as u64 });
            data.extend_from_slice(c);
        }
        flush(&mut data, &mut n)?;
    }

    // a release always starts from iFly Default, whatever style this PC's own aircraft has at the moment
    let of = |end: &str| comps.iter().flat_map(|c| &c.files).find(|f| f.path.ends_with(end)).map(|f| &f.hash);
    if of(IN_USE) != of("iFly 737-MAX9/VCStyle/iFly/iFly737Max_INTERIOR.xml") {
        bail!("the MAX 9 to pack isn't on iFly Default")
    }

    // last line of defence: nothing private by name, no file that is byte for byte iFly's
    let ifly: HashSet<&str> = m8.iter().filter(|m| m.size > 0).map(|m| m.hash.as_str()).collect();
    for f in comps.iter().flat_map(|c| &c.files) {
        if is_private(f.path.split_once('/').unwrap().1) {
            bail!("private file in the release: {}", f.path)
        }
        if f.blob.is_some() && ifly.contains(f.hash.as_str()) {
            bail!("an iFly file would be in the release: {}", f.path)
        }
    }
    let ifly_version = man["package_version"].as_str().context("no MAX 8 version")?.to_string();
    let (more, comps): (Vec<_>, Vec<_>) = comps.into_iter().partition(|c| c.packages.iter().any(|p| p == max9core::RENEWED_PKG));
    let ix = Index { format: FORMAT, version: plan.version, ifly_version, assets, blobs, components: comps, more, moved: plan.moved, news: plan.news };
    let t = serde_json::to_string(&ix)?;
    Index::parse(&t)?;
    fs::write(out.join("index.json"), t)?;
    println!("total download {:.2} GB", ix.assets.iter().map(|a| a.size).sum::<u64>() as f64 / 1e9);
    Ok(())
}
