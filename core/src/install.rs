//! Installing, updating and removing. New packages are built and checked in a staging folder on the same drive, then
//! swapped in; if anything fails before that, Community is exactly as it was, and a failed swap is undone.
use crate::bundle::*;
use crate::env::Env;
use crate::fetch::Origin;
use crate::*;
use anyhow::{anyhow, bail, Context, Result};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::os::windows::fs::FileExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::Mutex;
use std::time::{Instant, UNIX_EPOCH};

#[derive(Serialize, Clone, Debug)]
pub struct Progress {
    /// "download", "check", "build", "place", "remove", "done"
    pub phase: &'static str,
    pub fraction: f64,
    /// bytes handled so far and in all, within this phase; 0 when the phase isn't measured in bytes
    pub bytes: u64,
    pub total: u64,
    pub label: String,
    pub component: String,
}

#[derive(Serialize, Deserialize, Default, Clone, Debug)]
pub struct Receipt {
    pub version: String,
    /// component id -> what was installed
    pub components: BTreeMap<String, Installed>,
    /// work-folder links of the MAX 9
    pub links: Vec<PathBuf>,
    /// the aircraft was built now, and on iFly Default because the MAX 8's cockpit file is neither of iFly's two
    #[serde(skip)]
    pub other_cockpit: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Installed {
    pub fingerprint: String,
    pub packages: Vec<String>,
    /// written by an installer that knows sets; without it, an id means the livery it was before 1.1.0
    #[serde(default)]
    pub sets: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct Status {
    pub id: String,
    /// "absent", "current", "outdated" (an older release, or a copy this installer didn't make)
    pub state: &'static str,
}

pub const CANCELLED: &str = "Cancelled";

pub fn check_stop(s: &AtomicBool) -> Result<()> {
    if s.load(Ordering::Relaxed) {
        bail!(CANCELLED)
    }
    Ok(())
}

fn receipt_path(e: &Env) -> PathBuf {
    e.state.join("installed.json")
}

pub fn receipt(e: &Env) -> Receipt {
    fs::read_to_string(receipt_path(e)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save_receipt(e: &Env, r: &Receipt) -> Result<()> {
    fs::create_dir_all(&e.state)?;
    let t = receipt_path(e).with_extension("tmp");
    fs::write(&t, serde_json::to_string_pretty(r)?)?;
    Ok(fs::rename(t, receipt_path(e))?)
}

pub fn fingerprint(c: &Component) -> String {
    let files: Vec<_> = c.files.iter().map(|f| (&f.path, &f.hash)).collect();
    hash(serde_json::to_string(&(&c.packages, files)).unwrap().as_bytes())
}

/// Liveries of an earlier release still on this PC that this release has under another name.
pub fn moves(e: &Env, ix: &Index) -> Vec<Moved> {
    let r = receipt(e);
    let old = |m: &&Moved| r.components.get(&m.from).is_some_and(|i| !i.sets && i.packages.iter().any(|p| e.community.join(p).is_dir()));
    ix.moved.iter().filter(old).cloned().collect()
}

/// What the pilot sees: a livery is only as new as the set it needs, and one that moved shows under its new name.
pub fn status(e: &Env, ix: &Index) -> Vec<Status> {
    let own = own_status(e, ix);
    let mv = moves(e, ix);
    let of = |id: &str| own.iter().find(|s| s.id == id).map_or("absent", |s| s.state);
    let seen = |c: &Component| {
        if mv.iter().any(|m| m.to == c.id) && of(&c.id) == "absent" {
            return "outdated";
        }
        if mv.iter().any(|m| m.from == c.id) {
            return "absent";
        }
        match of(&c.id) {
            "current" if c.needs.iter().any(|n| of(n) != "current") => "outdated",
            s => s,
        }
    };
    ix.components.iter().map(|c| Status { id: c.id.clone(), state: seen(c) }).collect()
}

/// Each component by itself: whether its own packages are there, and from this release.
fn own_status(e: &Env, ix: &Index) -> Vec<Status> {
    let r = receipt(e);
    ix.components
        .iter()
        .map(|c| {
            let present = c.packages.iter().all(|p| e.community.join(p).join("layout.json").is_file());
            let state = match (present, r.components.get(&c.id)) {
                (false, _) => "absent",
                (true, Some(i)) if i.fingerprint == fingerprint(c) => "current",
                _ => "outdated",
            };
            Status { id: c.id.clone(), state }
        })
        .collect()
}

fn staging(e: &Env) -> PathBuf {
    e.packages.join("_max9-staging")
}
fn cache(e: &Env) -> PathBuf {
    e.packages.join("_max9-downloads")
}

/// Bytes a selection still has to download and put on disk, with the sets it needs.
pub fn cost(e: Option<&Env>, ix: &Index, ids: &[String], o: &Origin) -> (u64, u64) {
    let own = e.map(|e| own_status(e, ix)).unwrap_or_default();
    let here = |i: &String| ix.component(i).is_some_and(|c| c.kind == "set") && own.iter().any(|s| s.id == *i && s.state == "current");
    let ids: Vec<String> = ix.with_sets(ids).into_iter().filter(|i| !here(i)).collect();
    sizes(ix, &ids, o)
}

/// Bytes these components download and take on disk.
pub fn sizes(ix: &Index, ids: &[String], o: &Origin) -> (u64, u64) {
    let dl = match o {
        Origin::Folder(_) => 0,
        Origin::Web(_) => ix.assets_for(ids).iter().map(|&a| ix.assets[a].size).sum(),
    };
    let disk = ix.components.iter().filter(|c| ids.contains(&c.id)).flat_map(|c| &c.files).map(|f| f.size).sum();
    (dl, disk)
}

struct Meter<'a> {
    on: &'a (dyn Fn(Progress) + Sync),
    last: Mutex<Instant>,
    done: AtomicI64,
    total: f64,
    phase: &'static str,
    from: f64,
    span: f64,
}

impl Meter<'_> {
    fn add(&self, n: i64, label: &str, component: &str) {
        let d = self.done.fetch_add(n, Ordering::Relaxed) + n;
        let mut l = self.last.lock().unwrap();
        if l.elapsed().as_millis() > 60 || d as f64 >= self.total {
            *l = Instant::now();
            let f = (d as f64 / self.total.max(1.0)).clamp(0.0, 1.0);
            (self.on)(Progress { phase: self.phase, fraction: self.from + self.span * f, bytes: d.max(0) as u64, total: self.total as u64, label: label.into(), component: component.into() });
        }
    }
}

fn read_blob(files: &[Option<File>], ix: &Index, id: &str) -> Result<Vec<u8>> {
    let b = &ix.blobs[id];
    let f = files[b.asset].as_ref().ok_or_else(|| anyhow!("The release data is incomplete."))?;
    let mut v = vec![0; b.len as usize];
    let mut at = 0;
    while at < v.len() {
        let n = f.seek_read(&mut v[at..], b.off + at as u64)?;
        if n == 0 {
            bail!("The release data ended early. Download it again.")
        }
        at += n;
    }
    Ok(v)
}

/// One finished file, checked against the release.
/// `new` is where finished packages wait: a set installed together with its liveries is still there.
fn make(e: &Env, ix: &Index, files: &[Option<File>], f: &FileEntry, new: &Path) -> Result<Vec<u8>> {
    let old = match &f.src {
        Some(s) if s.set => {
            let fresh = new.join(&s.path);
            let d = fs::read(if fresh.is_file() { fresh } else { e.community.join(&s.path) }).unwrap_or_default();
            if d.len() as u64 != s.size || hash(&d) != s.hash {
                bail!("A shared livery file is damaged or missing: {}. Press Repair, then try again.", s.path);
            }
            Some(d)
        }
        Some(s) => {
            let d = fs::read(e.max8.join(&s.path)).with_context(|| format!("Couldn't read {} from your iFly MAX 8", s.path))?;
            if d.len() as u64 != s.size || hash(&d) != s.hash {
                bail!("Your iFly MAX 8 has a changed file: {}. Repair or reinstall the iFly 737 MAX 8, then try again.", s.path);
            }
            Some(d)
        }
        None => None,
    };
    let out = match (&f.blob, old) {
        (None, Some(o)) => o,
        (Some(b), o) => expand(&read_blob(files, ix, b)?, o.as_deref(), f.size).with_context(|| format!("Couldn't build {}", f.path))?,
        (None, None) if f.size == 0 => vec![],
        (None, None) => bail!("The release has no data for {}", f.path),
    };
    if out.len() as u64 != f.size || hash(&out) != f.hash {
        bail!("{} didn't come out right. Nothing was installed.", f.path);
    }
    Ok(out)
}

fn filetime(p: &Path) -> Result<u64> {
    let d = fs::metadata(p)?.modified()?.duration_since(UNIX_EPOCH)?;
    Ok(d.as_nanos() as u64 / 100 + 116_444_736_000_000_000)
}

pub fn write_layout(pkg: &Path) -> Result<()> {
    let mut v = vec![];
    for f in walkdir::WalkDir::new(pkg).sort_by_file_name() {
        let f = f?;
        if !f.file_type().is_file() {
            continue;
        }
        let rel = f.path().strip_prefix(pkg)?.to_string_lossy().replace('\\', "/");
        if rel == "layout.json" || rel == "manifest.json" || rel.starts_with("Data/Tool/EFB/data/") {
            continue;
        }
        v.push(serde_json::json!({"path": rel, "size": f.metadata()?.len(), "date": filetime(f.path())?}));
    }
    Ok(fs::write(pkg.join("layout.json"), serde_json::to_string_pretty(&serde_json::json!({ "content": v }))?)?)
}

/// Removes a folder of ours; a link is only unlinked, never followed.
fn remove_tree(p: &Path) -> Result<()> {
    let Ok(m) = fs::symlink_metadata(p) else { return Ok(()) };
    if m.file_type().is_symlink() || junction::exists(p).unwrap_or(false) {
        return fs::remove_dir(p).with_context(|| format!("Couldn't remove the link {}", p.display()));
    }
    fs::remove_dir_all(p).with_context(|| format!("Couldn't remove {}", p.display()))
}

fn copy_dir(a: &Path, b: &Path) -> Result<()> {
    for f in walkdir::WalkDir::new(a) {
        let f = f?;
        let to = b.join(f.path().strip_prefix(a)?);
        if f.file_type().is_dir() {
            fs::create_dir_all(to)?
        } else {
            fs::copy(f.path(), to)?;
        }
    }
    Ok(())
}

/// Brings Community to exactly this selection: installs or updates `want`, removes other installed components.
pub fn apply(e: &Env, ix: &Index, o: &Origin, want: &[String], stop: &AtomicBool, on: &(dyn Fn(Progress) + Sync)) -> Result<Receipt> {
    e.require_safe()?;
    if !e.max8_ok() {
        bail!("The iFly 737 MAX 8 wasn't found. This conversion is built from your own copy of it.");
    }
    if e.max8_version().as_deref() != Some(ix.ifly_version.as_str()) {
        bail!("This release is made for iFly 737 MAX 8 version {}.", ix.ifly_version);
    }
    let mut want: Vec<String> = want.to_vec();
    // liveries and lighting are nothing without the MAX 9; MAX 8 Renewed stands by itself
    let alone = !want.is_empty() && want.iter().all(|w| ix.component(w).is_some_and(|c| c.kind == "max8"));
    for c in ix.components.iter().filter(|c| c.kind == "aircraft" && !alone) {
        if !want.contains(&c.id) {
            want.push(c.id.clone())
        }
    }
    if let Some(x) = want.iter().find(|w| ix.component(w).is_none()) {
        bail!("Unknown component: {x}")
    }
    let want = ix.with_sets(&want);
    let st = own_status(e, ix);
    let state = |c: &Component| st.iter().find(|s| s.id == c.id).map_or("absent", |s| s.state);
    let todo: Vec<&Component> = ix.components.iter().filter(|c| want.contains(&c.id) && state(c) != "current").collect();
    // sets first: the liveries are made from them
    let (sets, rest): (Vec<_>, Vec<_>) = todo.into_iter().partition(|c| c.kind == "set");
    let todo = [sets, rest].concat();
    let gone: Vec<&Component> = ix.components.iter().filter(|c| !want.contains(&c.id) && state(c) != "absent").collect();
    let ids: Vec<String> = todo.iter().map(|c| c.id.clone()).collect();
    let (dl, disk) = sizes(ix, &ids, o);
    let need = dl + disk + (1 << 30);
    if !todo.is_empty() && e.free_bytes() < need {
        bail!("Not enough space on this drive: {:.1} GB needed, {:.1} GB free.", need as f64 / 1e9, e.free_bytes() as f64 / 1e9);
    }
    let stage = staging(e);
    remove_tree(&stage)?;
    let old = retired(e, ix);
    let r = run(e, ix, o, &todo, &gone, &old, &ids, disk, &stage, stop, on);
    let _ = remove_tree(&stage);
    if r.is_ok() {
        let _ = remove_tree(&cache(e));
        on(Progress { phase: "done", fraction: 1.0, bytes: 0, total: 0, label: String::new(), component: String::new() });
    }
    r
}

/// What an earlier release installed and this one no longer has (a livery replaced by another): component -> its packages.
fn retired(e: &Env, ix: &Index) -> BTreeMap<String, Vec<String>> {
    let kept = |p: &String| ix.components.iter().any(|c| c.packages.contains(p));
    let old = receipt(e).components.into_iter().filter(|(id, _)| ix.component(id).is_none());
    old.map(|(id, i)| (id, i.packages.into_iter().filter(|p| !kept(p)).collect())).collect()
}

#[allow(clippy::too_many_arguments)]
fn run(e: &Env, ix: &Index, o: &Origin, todo: &[&Component], gone: &[&Component], old: &BTreeMap<String, Vec<String>>, ids: &[String], disk: u64, stage: &Path, stop: &AtomicBool, on: &(dyn Fn(Progress) + Sync)) -> Result<Receipt> {
    // 1. data
    let need = ix.assets_for(ids);
    let bytes: u64 = need.iter().map(|&a| ix.assets[a].size).sum();
    let web = matches!(o, Origin::Web(_));
    let split = match (todo.is_empty(), web) {
        (true, _) => 0.0,
        (_, true) => 0.5,
        _ => 0.08,
    };
    let m = Meter { on, last: Mutex::new(Instant::now()), done: AtomicI64::new(0), total: bytes as f64, phase: if web { "download" } else { "check" }, from: 0.0, span: split };
    let mut files: Vec<Option<File>> = (0..ix.assets.len()).map(|_| None).collect();
    for &a in &need {
        let uses = |c: &&&Component| c.files.iter().any(|f| f.blob.as_ref().is_some_and(|b| ix.blobs[b].asset == a));
        let who = todo.iter().find(uses).unwrap();
        let p = o.asset(&ix.assets[a], &cache(e), stop, &|n| m.add(n, &who.title, &who.id))?;
        files[a] = Some(File::open(p)?);
    }

    // 2. build: big files one at a time (memory), the rest side by side
    let m = Meter { on, last: Mutex::new(Instant::now()), done: AtomicI64::new(0), total: disk as f64, phase: "build", from: split, span: 0.95 - split };
    fs::create_dir_all(stage.join("new"))?;
    let one = |c: &Component, f: &FileEntry| -> Result<()> {
        check_stop(stop)?;
        let d = make(e, ix, &files, f, &stage.join("new"))?;
        let to = stage.join("new").join(&f.path);
        fs::create_dir_all(to.parent().unwrap())?;
        fs::write(&to, &d).with_context(|| format!("Couldn't write {}", f.path))?;
        m.add(d.len() as i64, &c.title, &c.id);
        Ok(())
    };
    let threads = std::thread::available_parallelism().map_or(4, |n| n.get()).clamp(2, 6);
    let pool = rayon::ThreadPoolBuilder::new().num_threads(threads).build()?;
    for c in todo {
        let (big, small): (Vec<&FileEntry>, Vec<&FileEntry>) = c.files.iter().partition(|f| f.size > (96 << 20));
        pool.install(|| small.par_iter().try_for_each(|f| one(c, f)))?;
        for f in big {
            one(c, f)?
        }
    }

    // 3. finish the new packages
    for p in todo.iter().flat_map(|c| &c.packages) {
        let np = stage.join("new").join(p);
        if p == BASE_PKG {
            let efb = np.join(EFB_DIR);
            let was = e.community.join(p).join(EFB_DIR);
            if was.join("data").is_dir() {
                copy_dir(&was.join("data"), &efb.join("data"))? // keep the pilot's tablet settings and logins
            }
            // chosen once, when the animation first arrives; after that the pilot's own choice counts
            if efb.join("Boot").join(BOOT_GIF).is_file() && !was.join("Boot").join(BOOT_GIF).is_file() {
                let ini = efb.join("data/iFly-EFB.ini");
                let new = with_boot_gif(&fs::read_to_string(&ini).unwrap_or_default());
                fs::create_dir_all(efb.join("data"))?;
                fs::write(ini, new)?;
            }
            tablet_config(e, &np)?;
        }
        write_layout(&np)?;
    }
    check_stop(stop)?;
    e.require_safe()?;
    on(Progress { phase: "place", fraction: 0.96, bytes: 0, total: 0, label: "Moving into place".into(), component: String::new() });

    // 4. swap: all or nothing
    stop_tablet(e);
    let out = stage.join("old");
    fs::create_dir_all(&out)?;
    let mut undo: Vec<(PathBuf, PathBuf)> = vec![];
    let mut swap = || -> Result<()> {
        for p in todo.iter().chain(gone).flat_map(|c| &c.packages).chain(old.values().flatten()) {
            if !is_our_package(p) {
                bail!("Unexpected package {p}")
            }
            let live = e.community.join(p);
            if fs::symlink_metadata(&live).is_ok() {
                fs::rename(&live, out.join(p)).with_context(|| format!("{p} is in use. Close the simulator and any folder windows showing it, then try again."))?;
                undo.push((out.join(p), live.clone()));
            }
            let n = stage.join("new").join(p);
            if n.is_dir() {
                fs::rename(&n, &live).with_context(|| format!("Couldn't place {p}"))?;
                undo.push((live, n));
            }
        }
        Ok(())
    };
    if let Err(x) = swap() {
        for (from, to) in undo.iter().rev() {
            let _ = fs::rename(from, to);
        }
        return Err(x);
    }

    // 5. links, startup entry, options
    let mut r = receipt(e);
    r.version = ix.version.clone();
    for c in todo {
        r.components.insert(c.id.clone(), Installed { fingerprint: fingerprint(c), packages: c.packages.clone(), sets: true });
    }
    for id in gone.iter().map(|c| &c.id).chain(old.keys()) {
        r.components.remove(id);
    }
    let post = finish(e, todo, &mut r);
    save_receipt(e, &r)?;
    post.context("The aircraft is in place, but the last step failed. Run the install again")?;
    tablet_alive(e, ix)?;
    Ok(r)
}

/// The tablet program in place; releases up to 1.1.0 have it under its old name.
fn tablet(e: &Env) -> PathBuf {
    let d = e.community.join(BASE_PKG).join(EFB_DIR);
    let old = d.join(TABLET_OLD);
    if !d.join(TABLET).is_file() && old.is_file() { old } else { d.join(TABLET) }
}

fn helper(e: &Env) -> Option<String> {
    // both packages have it, and one is enough
    [BASE_PKG, RENEWED_PKG].map(|p| e.community.join(p).join(HELPER)).iter().find(|h| h.is_file()).map(|h| win(h))
}

/// The MAX 9's tablet as the startup list needs it: nothing without the MAX 9.
fn own_tablet(e: &Env) -> Option<String> {
    e.community.join(BASE_PKG).is_dir().then(|| win(&tablet(e)))
}

/// Whether the simulator starts iFly's plugin and the tablet by itself.
pub fn startup_look(e: &Env) -> startup::Startup {
    let there = |p: PathBuf| p.is_file();
    let s = startup::look(&e.exe_xml, &win(&e.max8.join(PLUGIN)), own_tablet(e).as_deref(), helper(e).as_deref());
    startup::Startup { plugin: s.plugin && there(e.max8.join(PLUGIN)), tablet: s.tablet && if own_tablet(e).is_some() { there(tablet(e)) } else { e.community.join(RENEWED_PKG).is_dir() }, helper: s.helper }
}

/// Makes it start both, and switches the simulator's whole startup list on if it was off.
pub fn startup_fix(e: &Env) -> Result<()> {
    e.require_safe()?;
    if !e.max8.join(PLUGIN).is_file() {
        bail!("iFly's plugin is missing: {}. Antivirus may have removed it. Install the iFly MAX 8 again.", win(&e.max8.join(PLUGIN)));
    }
    startup::fix(&e.exe_xml, &win(&e.max8.join(PLUGIN)), own_tablet(e).as_deref(), helper(e).as_deref(), true)
}

/// Antivirus programs may take the tablet away or lock it right after it is written. Better said here than by a dead
/// screen in the cockpit.
fn tablet_alive(e: &Env, ix: &Index) -> Result<()> {
    let names = [TABLET, TABLET_OLD].map(|n| format!("{BASE_PKG}/{EFB_DIR}/{n}"));
    if !ix.components.iter().flat_map(|c| &c.files).any(|f| names.contains(&f.path)) || !e.community.join(BASE_PKG).is_dir() {
        return Ok(());
    }
    for pause in [0, 1200] {
        std::thread::sleep(std::time::Duration::from_millis(pause));
        let p = tablet(e);
        if fs::read(&p).is_err() {
            bail!("The MAX 9 is installed, but your antivirus blocked its tablet. Allow this file there, then press Repair: {}", win(&p));
        }
    }
    Ok(())
}

/// Puts the tablet's folder setting right if it isn't: what an older release wrote, or anything else. True if it was wrong.
pub fn right_folder(e: &Env) -> Result<bool> {
    let base = e.community.join(BASE_PKG);
    let f = base.join(EFB_DIR).join("config.ini");
    let right = format!("WorkFolder={}", win(&e.wasm.join(BASE_PKG)));
    if !base.join(EFB_DIR).is_dir() || fs::read(&f).is_ok_and(|b| String::from_utf8_lossy(&b).lines().any(|l| l.trim() == right)) {
        return Ok(false);
    }
    if let Ok(m) = fs::metadata(&f) {
        let mut p = m.permissions();
        if p.readonly() {
            #[allow(clippy::permissions_set_readonly_false)]
            p.set_readonly(false);
            fs::set_permissions(&f, p)?;
        }
    }
    tablet_config(e, &base)?;
    write_layout(&base)?;
    Ok(true)
}

/// iFly's two switch styles are two versions of one cockpit file: iFly Manager copies the chosen one over `model/`.
/// The MAX 9 has its own two, and uses the one that goes with the MAX 8's.
const COCKPIT: &str = "iFly737Max_INTERIOR.xml";
const STYLES: [&str; 2] = ["iFly", "MSFS"];

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Cockpit {
    /// the MAX 9 already had the MAX 8's style (or there is no MAX 9)
    Same,
    Changed,
    /// the MAX 8's file is neither of the two, so another add-on changed it: nothing was done
    Other,
}

fn cockpit_path(plane: &str, folder: &str) -> String {
    format!("SimObjects/Airplanes/iFly 737-{plane}/{folder}/{COCKPIT}")
}

/// Gives the MAX 9 the switch style chosen for the MAX 8. The MAX 8 is only read.
pub fn follow_style(e: &Env) -> Result<Cockpit> {
    let base = e.community.join(BASE_PKG);
    let live = base.join(cockpit_path("MAX9", "model"));
    let Ok(now) = fs::read(&live) else { return Ok(Cockpit::Same) };
    let Ok(theirs) = fs::read(e.max8.join(cockpit_path("MAX8", "model"))) else { return Ok(Cockpit::Other) };
    let Some(style) = STYLES.iter().find(|s| fs::read(e.max8.join(cockpit_path("MAX8", &format!("VCStyle/{s}")))).is_ok_and(|d| d == theirs)) else { return Ok(Cockpit::Other) };
    let new = base.join(cockpit_path("MAX9", &format!("VCStyle/{style}")));
    let new = fs::read(&new).with_context(|| format!("Couldn't read {}", win(&new)))?;
    if new == now {
        return Ok(Cockpit::Same);
    }
    // written beside it first, so a full disk or a crash can't leave half a cockpit
    let tmp = live.with_extension("tmp");
    let placed = fs::write(&tmp, &new).and_then(|_| fs::rename(&tmp, &live));
    if placed.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    placed.with_context(|| format!("{} is in use. Close the simulator, then try again.", win(&live)))?;
    write_layout(&base)?;
    Ok(Cockpit::Changed)
}

fn finish(e: &Env, todo: &[&Component], r: &mut Receipt) -> Result<Cockpit> {
    if e.community.join(BASE_PKG).is_dir() {
        link_work(e, r)?;
    } else {
        unlink_work(e)?;
        r.links.clear();
    }
    crate::renewed::follow_cabins(e)?;
    right_folder(e)?;
    let cockpit = follow_style(e)?;
    r.other_cockpit = cockpit == Cockpit::Other && todo.iter().any(|c| c.packages.iter().any(|p| p == BASE_PKG));
    startup::fix(&e.exe_xml, &win(&e.max8.join(PLUGIN)), own_tablet(e).as_deref(), helper(e).as_deref(), false)?;
    let work = e.wasm.join(MAX8_PKG).join("work");
    for p in todo.iter().filter_map(|c| c.profile.as_ref()) {
        let f = work.join(format!("{}.ini", p.name));
        if safe_rel(&p.name) && !p.name.contains('/') && !f.exists() {
            fs::write(f, &p.text)?
        }
    }
    Ok(cockpit)
}

/// iFly's options file of a livery: it is named after the aircraft's title, and lies in the shared work folder.
fn options_file(e: &Env, c: &Component) -> Option<PathBuf> {
    let title = c.profile.as_ref().map(|p| p.name.clone()).or_else(|| {
        let planes = e.community.join(c.packages.first()?).join("SimObjects/Airplanes");
        fs::read_dir(planes).ok()?.flatten().find_map(|d| cfg_title(&String::from_utf8_lossy(&fs::read(d.path().join("aircraft.cfg")).ok()?)))
    })?;
    (safe_rel(&title) && !title.contains('/')).then(|| e.wasm.join(MAX8_PKG).join("work").join(format!("{title}.ini")))
}

fn cfg_title(cfg: &str) -> Option<String> {
    let v = cfg.lines().find_map(|l| l.split_once('=').filter(|(k, _)| k.trim().eq_ignore_ascii_case("title")).map(|(_, v)| v.trim()))?;
    let v = v.strip_prefix('"').map_or_else(|| v.split(';').next().unwrap_or(v), |q| q.split('"').next().unwrap_or(q)).trim();
    (!v.is_empty()).then(|| v.to_string())
}

const ENGINE: &str = "Engine_Type=";

/// The engine iFly has noted for each livery on this PC, like "1B27".
pub fn engines(e: &Env, ix: &Index) -> BTreeMap<String, String> {
    let here = ix.components.iter().filter(|c| c.kind == "livery" && c.packages.iter().all(|p| e.community.join(p).is_dir()));
    here.filter_map(|c| {
        let t = fs::read(options_file(e, c)?).ok()?;
        let v = String::from_utf8_lossy(&t).lines().find_map(|l| l.trim().strip_prefix(ENGINE).map(|v| v.trim().trim_start_matches("LEAP_").to_string()))?;
        Some((c.id.clone(), v))
    })
    .collect()
}

/// Notes the engine these liveries start on, and nothing else in their options.
pub fn set_engines(e: &Env, ix: &Index, want: &BTreeMap<String, String>) -> Result<()> {
    e.require_safe()?;
    for (id, engine) in want {
        let c = ix.component(id).filter(|c| c.kind == "livery").with_context(|| format!("Unknown livery: {id}"))?;
        if !matches!(engine.as_str(), "1B27" | "1B28") {
            bail!("Unknown engine: {engine}")
        }
        let f = options_file(e, c).with_context(|| format!("{} has no aircraft title", c.title))?;
        fs::create_dir_all(f.parent().unwrap())?;
        let old = if f.exists() { fs::read(&f)? } else { vec![] };
        let new = with_engine(&old, engine);
        if new != old {
            let t = f.with_extension("ini.new");
            fs::write(&t, new)?;
            fs::rename(&t, &f)?;
        }
    }
    Ok(())
}

/// Works on bytes: iFly's file need not be UTF-8.
fn with_engine(ini: &[u8], engine: &str) -> Vec<u8> {
    let nl: &[u8] = if ini.is_empty() || ini.windows(2).any(|w| w == b"\r\n") { b"\r\n" } else { b"\n" };
    let line = [ENGINE.as_bytes(), b"LEAP_", engine.as_bytes(), nl].concat();
    let has = |l: &[u8]| l.trim_ascii().starts_with(ENGINE.as_bytes());
    let known = ini.split_inclusive(|b| *b == b'\n').any(has);
    let (mut out, mut done) = (vec![], false);
    for l in ini.split_inclusive(|b| *b == b'\n') {
        if known && has(l) {
            out.extend(&line);
            continue;
        }
        out.extend(l);
        if !known && !done && l.trim_ascii() == b"[Styles]" {
            if !l.ends_with(b"\n") {
                out.extend(nl)
            }
            out.extend(&line);
            done = true;
        }
    }
    if !known && !done {
        if !out.is_empty() && !out.ends_with(b"\n") {
            out.extend(nl)
        }
        out.extend([b"[Styles]", nl, &line].concat());
    }
    out
}

fn win(p: &Path) -> String {
    p.to_string_lossy().replace('/', "\\")
}

/// The MAX 9 shares the MAX 8's work folder (navigation data, flight plans) through two folder links.
fn link_work(e: &Env, r: &mut Receipt) -> Result<()> {
    let target = e.wasm.join(MAX8_PKG).join("work");
    fs::create_dir_all(&target)?;
    for n in [BASE_PKG, "ifly-aircraft-737max9"] {
        let l = e.wasm.join(n).join("work");
        if junction::exists(&l).unwrap_or(false) {
            if !r.links.contains(&l) {
                r.links.push(l)
            }
            continue;
        }
        if l.is_dir() {
            if fs::read_dir(&l)?.next().is_some() {
                let mut b = l.with_file_name("work.before-max9");
                let mut i = 2;
                while b.exists() {
                    b = l.with_file_name(format!("work.before-max9-{i}"));
                    i += 1
                }
                fs::rename(&l, b)?;
            } else {
                fs::remove_dir(&l)?
            }
        }
        fs::create_dir_all(l.parent().unwrap())?;
        junction::create(&target, &l).with_context(|| format!("Couldn't link {}", l.display()))?;
        r.links.push(l);
    }
    Ok(())
}

/// Takes the MAX 9's folder links away again. The MAX 8's work folder behind them stays.
fn unlink_work(e: &Env) -> Result<()> {
    let target = e.wasm.join(MAX8_PKG).join("work");
    for n in [BASE_PKG, "ifly-aircraft-737max9"] {
        let d = e.wasm.join(n);
        let l = d.join("work");
        if junction::exists(&l).unwrap_or(false) && junction::get_target(&l).is_ok_and(|t| same(&t, &target)) {
            fs::remove_dir(&l).with_context(|| format!("Couldn't remove the link {}", l.display()))?;
        }
        if n == BASE_PKG && d.is_dir() && !l.exists() {
            for f in fs::read_dir(&d)?.flatten() {
                // the simulator's compiled copies of the MAX 9's module
                let x = f.path().extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
                if ["cache", "dll", "lib", "obj"].contains(&x.as_str()) {
                    let _ = fs::remove_file(f.path());
                }
            }
        }
        let _ = fs::remove_dir(&d); // only when empty
    }
    Ok(())
}

/// Ends only the MAX 9 tablet program, if it outlived the simulator.
fn stop_tablet(e: &Env) {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
    let pkg = e.community.join(BASE_PKG);
    let exes = [pkg.join(EFB_DIR).join(TABLET), pkg.join(EFB_DIR).join(TABLET_OLD), pkg.join(HELPER), e.community.join(RENEWED_PKG).join(HELPER)].map(|p| win(&p).to_lowercase());
    let mut s = System::new();
    s.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_exe(UpdateKind::Always));
    let mut any = false;
    for p in s.processes().values() {
        if p.exe().is_some_and(|x| exes.contains(&x.to_string_lossy().to_lowercase())) {
            p.kill();
            any = true
        }
    }
    if any {
        std::thread::sleep(std::time::Duration::from_millis(800))
    }
}

#[derive(Serialize, Clone, Debug)]
pub struct Repaired {
    pub checked: usize,
    pub fixed: Vec<String>,
}

/// Compares every installed file with the release and makes the missing or changed ones again. Only parts installed from
/// this very release are looked at; older ones are for an update. Files the simulator or the pilot added stay.
pub fn repair(e: &Env, ix: &Index, o: &Origin, stop: &AtomicBool, on: &(dyn Fn(Progress) + Sync)) -> Result<Repaired> {
    e.require_safe()?;
    let r = receipt(e);
    let mine: Vec<&Component> = ix
        .components
        .iter()
        .filter(|c| r.components.get(&c.id).is_some_and(|i| i.fingerprint == fingerprint(c)) && c.packages.iter().any(|p| e.community.join(p).is_dir()))
        .collect();
    if mine.is_empty() {
        bail!("There is nothing to repair. Install or update first.");
    }
    let all: Vec<(&Component, &FileEntry)> = mine.iter().flat_map(|c| c.files.iter().map(move |f| (*c, f))).collect();
    let total: u64 = all.iter().map(|(_, f)| f.size).sum();
    let m = Meter { on, last: Mutex::new(Instant::now()), done: AtomicI64::new(0), total: total as f64, phase: "verify", from: 0.0, span: 0.6 };
    let pool = rayon::ThreadPoolBuilder::new().num_threads(std::thread::available_parallelism().map_or(4, |n| n.get()).clamp(2, 6)).build()?;
    let good = |p: &Path, f: &FileEntry| -> Result<bool> {
        let Ok(mut h) = File::open(p) else { return Ok(false) };
        if h.metadata()?.len() != f.size {
            return Ok(false);
        }
        let (mut sum, mut buf) = (blake3::Hasher::new(), vec![0; 1 << 20]);
        loop {
            check_stop(stop)?;
            match std::io::Read::read(&mut h, &mut buf) {
                Ok(0) => return Ok(sum.finalize().to_hex().as_str() == f.hash),
                Ok(n) => sum.update(&buf[..n]),
                Err(_) => return Ok(false),
            };
        }
    };
    // the cockpit file may be either of the MAX 9's two styles
    let slot = format!("{BASE_PKG}/{}", cockpit_path("MAX9", "model"));
    let styles: Vec<&FileEntry> = all.iter().map(|(_, f)| *f).filter(|f| STYLES.iter().any(|s| f.path == format!("{BASE_PKG}/{}", cockpit_path("MAX9", &format!("VCStyle/{s}"))))).collect();
    let bad: Vec<(&Component, &FileEntry)> = pool
        .install(|| {
            all.par_iter()
                .map(|(c, f)| {
                    check_stop(stop)?;
                    let p = e.community.join(&f.path);
                    let mut ok = good(&p, f)?;
                    if !ok && f.path == slot {
                        for s in &styles {
                            ok = ok || good(&p, s)?
                        }
                    }
                    m.add(f.size as i64, &c.title, &c.id);
                    Ok((!ok).then_some((*c, *f)))
                })
                .collect::<Result<Vec<_>>>()
        })?
        .into_iter()
        .flatten()
        .collect();

    let stage = staging(e);
    remove_tree(&stage)?;
    let mut lists: Vec<String> = vec![];
    let mut work = || -> Result<()> {
        if !bad.is_empty() {
            if !e.max8_ok() {
                bail!("The iFly 737 MAX 8 wasn't found. It's needed to make the missing files again.");
            }
            let mut need: Vec<usize> = bad.iter().filter_map(|(_, f)| f.blob.as_ref()).map(|b| ix.blobs[b].asset).collect();
            need.sort_unstable();
            need.dedup();
            let size: u64 = bad.iter().map(|(_, f)| f.size).sum();
            let room = size + (1 << 30) + if matches!(o, Origin::Web(_)) { need.iter().map(|&a| ix.assets[a].size).sum() } else { 0 };
            if e.free_bytes() < room {
                bail!("Not enough space on this drive: {:.1} GB needed, {:.1} GB free.", room as f64 / 1e9, e.free_bytes() as f64 / 1e9);
            }
            let who = bad[0].0;
            let m = Meter { on, last: Mutex::new(Instant::now()), done: AtomicI64::new(0), total: need.iter().map(|&a| ix.assets[a].size).sum::<u64>() as f64, phase: "download", from: 0.6, span: 0.2 };
            let mut files: Vec<Option<File>> = (0..ix.assets.len()).map(|_| None).collect();
            for &a in &need {
                files[a] = Some(File::open(o.asset(&ix.assets[a], &cache(e), stop, &|n| m.add(n, &who.title, &who.id))?)?);
            }
            let m = Meter { on, last: Mutex::new(Instant::now()), done: AtomicI64::new(0), total: size as f64, phase: "build", from: 0.8, span: 0.15 };
            for (c, f) in &bad {
                check_stop(stop)?;
                let to = stage.join("new").join(&f.path);
                fs::create_dir_all(to.parent().unwrap())?;
                fs::write(&to, make(e, ix, &files, f, &stage.join("new"))?).with_context(|| format!("Couldn't write {}", f.path))?;
                m.add(f.size as i64, &c.title, &c.id);
            }
        }
        check_stop(stop)?;
        e.require_safe()?;
        on(Progress { phase: "place", fraction: 0.96, bytes: 0, total: 0, label: "Moving into place".into(), component: String::new() });
        if !bad.is_empty() {
            stop_tablet(e);
        }
        // all or nothing, like an install
        let mut undo: Vec<(PathBuf, PathBuf)> = vec![];
        let mut swap = || -> Result<()> {
            for (_, f) in &bad {
                let (live, new, old) = (e.community.join(&f.path), stage.join("new").join(&f.path), stage.join("old").join(&f.path));
                fs::create_dir_all(live.parent().unwrap())?;
                fs::create_dir_all(old.parent().unwrap())?;
                if fs::symlink_metadata(&live).is_ok() {
                    fs::rename(&live, &old).with_context(|| format!("{} is in use. Close the simulator, then try again.", f.path))?;
                    undo.push((old, live.clone()));
                }
                fs::rename(&new, &live).with_context(|| format!("Couldn't place {}", f.path))?;
                undo.push((live, new));
            }
            Ok(())
        };
        if let Err(x) = swap() {
            for (from, to) in undo.iter().rev() {
                let _ = fs::rename(from, to);
            }
            return Err(x);
        }
        for p in mine.iter().flat_map(|c| &c.packages) {
            let dir = e.community.join(p);
            if p == BASE_PKG && !dir.join(EFB_DIR).join("config.ini").is_file() {
                tablet_config(e, &dir)?;
            }
            let old = fs::read(dir.join("layout.json")).unwrap_or_default();
            write_layout(&dir)?;
            if fs::read(dir.join("layout.json"))? != old && !bad.iter().any(|(_, f)| f.path.starts_with(&format!("{p}/"))) {
                lists.push(format!("{p}/layout.json"));
            }
        }
        let mut r = receipt(e);
        let post = finish(e, &mine, &mut r);
        save_receipt(e, &r)?;
        if post? == Cockpit::Changed && !bad.iter().any(|(_, f)| f.path == slot) {
            lists.push(slot.clone())
        }
        tablet_alive(e, ix)
    };
    let done = work();
    let _ = remove_tree(&stage);
    done?;
    let _ = remove_tree(&cache(e));
    on(Progress { phase: "done", fraction: 1.0, bytes: 0, total: 0, label: String::new(), component: String::new() });
    Ok(Repaired { checked: all.len(), fixed: bad.iter().map(|(_, f)| f.path.clone()).chain(lists).collect() })
}

/// The tablet's settings with the MAX 9's start animation chosen on every screen, and nothing else changed.
/// They are one line of JSON per screen; the tablet fills in whatever is missing.
fn with_boot_gif(ini: &str) -> String {
    let mut left = vec!["efb1", "efb2", "efb3"];
    let (mut out, mut part) = (String::new(), String::new());
    for line in ini.lines() {
        let t = line.trim();
        let mut new = line.to_string();
        if t.starts_with('[') && t.ends_with(']') {
            part = t[1..t.len() - 1].to_string();
        } else if let (Some(screen), Some((key, json))) = (part.strip_suffix(".user_settings"), line.split_once('=')) {
            if key.trim() == "json" {
                if let Ok(serde_json::Value::Object(mut o)) = serde_json::from_str(json.trim()) {
                    o.insert("bootGif".into(), BOOT_GIF.into());
                    new = format!("json = {}", serde_json::Value::Object(o));
                }
                left.retain(|s| *s != screen);
            }
        }
        out += &new;
        out.push('\n');
    }
    for s in left.iter().filter(|s| !ini.contains(&format!("[{s}.user_settings]"))) {
        out += &format!("[{s}.user_settings]\njson = {{\"bootGif\": \"{BOOT_GIF}\"}}\n\n");
    }
    out
}

/// The tablet adds `work` to WorkFolder by itself. Releases up to 1.1.7 wrote it with `work` already in it, so a flight
/// plan sent from the tablet went where the aircraft never looks, and the aircraft loaded the one from before.
fn tablet_config(e: &Env, pkg: &Path) -> Result<()> {
    let cfg = format!(
        "[Setting]\nPackageFolder={}\nWorkFolder={}\nAutoConnect=1\nDelayTime=3\nReadDefaultAirport=1\nReadAddonAirport=1\n",
        win(&e.community.join(BASE_PKG)),
        win(&e.wasm.join(BASE_PKG))
    );
    Ok(fs::write(pkg.join(EFB_DIR).join("config.ini"), cfg)?)
}

/// Takes the conversion off this PC. The MAX 8, its work folder and other add-ons stay as they are.
/// `ix` adds the release's own packages to what the notes of earlier installs list.
pub fn uninstall(e: &Env, ix: Option<&Index>, on: &(dyn Fn(Progress) + Sync)) -> Result<()> {
    e.require_safe()?;
    stop_tablet(e);
    let r = receipt(e);
    let mut names: Vec<String> = r.components.values().flat_map(|c| c.packages.clone()).collect();
    names.push(BASE_PKG.into());
    names.extend(ix.iter().flat_map(|i| &i.components).flat_map(|c| c.packages.clone()));
    names.sort();
    names.dedup();
    names.retain(|n| is_our_package(n) && fs::symlink_metadata(e.community.join(n)).is_ok());

    // out of Community first (quick, and undone if one is in use), deleted afterwards
    let bin = e.packages.join("_max9-removed");
    remove_tree(&bin)?;
    fs::create_dir_all(&bin)?;
    let mut moved: Vec<&String> = vec![];
    for n in &names {
        if let Err(x) = fs::rename(e.community.join(n), bin.join(n)) {
            for m in &moved {
                let _ = fs::rename(bin.join(m), e.community.join(m));
            }
            let _ = fs::remove_dir(&bin);
            return Err(anyhow!(x).context(format!("{n} is in use. Close the simulator and any folder windows showing it, then try again.")));
        }
        moved.push(n);
    }
    startup::remove(&e.exe_xml)?;
    unlink_work(e)?;
    for (i, n) in names.iter().enumerate() {
        on(Progress { phase: "remove", fraction: i as f64 / names.len() as f64, bytes: 0, total: 0, label: n.clone(), component: String::new() });
        remove_tree(&bin.join(n))?;
    }
    let _ = remove_tree(&bin);
    let _ = remove_tree(&cache(e));
    let _ = fs::remove_file(receipt_path(e));
    on(Progress { phase: "done", fraction: 1.0, bytes: 0, total: 0, label: String::new(), component: String::new() });
    Ok(())
}

fn same(a: &Path, b: &Path) -> bool {
    let n = |p: &Path| win(p).trim_start_matches(r"\\?\").trim_start_matches(r"\??\").trim_end_matches('\\').to_lowercase();
    n(a) == n(b)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_engine_changes_in_the_options() {
        let t = |a: &[u8], e| String::from_utf8_lossy(&with_engine(a, e)).into_owned();
        assert_eq!(t(b"[A]\r\nx=1\r\n\r\n[Styles]\r\nUNIT=1\r\nEngine_Type=LEAP_1B28\r\nEngineBump=0\r\n", "1B27"), "[A]\r\nx=1\r\n\r\n[Styles]\r\nUNIT=1\r\nEngine_Type=LEAP_1B27\r\nEngineBump=0\r\n");
        assert_eq!(t(b"[Styles]\nSELCAL=BKFQ\n", "1B27"), "[Styles]\nEngine_Type=LEAP_1B27\nSELCAL=BKFQ\n");
        assert_eq!(t(b"", "1B27"), "[Styles]\r\nEngine_Type=LEAP_1B27\r\n");
        assert_eq!(t(b"[Options]\n", "1B28"), "[Options]\n[Styles]\nEngine_Type=LEAP_1B28\n");
        assert_eq!(with_engine(b"[Styles]\nN=\xe9\nEngine_Type=x\n", "1B28"), b"[Styles]\nN=\xe9\nEngine_Type=LEAP_1B28\n");
        assert_eq!(cfg_title("[FLTSIM.0]\ntitle = \"iFly X (178Seats)\" ; name\n").as_deref(), Some("iFly X (178Seats)"));
        assert_eq!(cfg_title("ui_title=\"no\"\nTitle=Plain ;c").as_deref(), Some("Plain"));
    }

    #[test]
    fn the_start_animation_is_chosen_and_other_settings_stay() {
        let ini = "[efb1.user_settings]\njson = {\"units\": {\"fuel\": \"kg\"}, \"wallpaper\": \"a%%b.png\", \"bootGif\": \"begin.gif\"}\n\n[efb3.brightness]\njson = {\"brightness\": 100}\n\n[efb3.user_settings]\njson = broken\n";
        let new = with_boot_gif(ini);
        assert!(new.contains(r#""bootGif":"max9.gif""#) && new.contains(r#""fuel":"kg""#) && new.contains("a%%b.png") && !new.contains("begin.gif"));
        assert!(new.contains("[efb3.brightness]\njson = {\"brightness\": 100}") && new.contains("json = broken"));
        assert_eq!((new.matches("[efb1.user_settings]").count(), new.matches("[efb2.user_settings]").count(), new.matches("[efb3.user_settings]").count()), (1, 1, 1));
        assert_eq!(with_boot_gif("").matches("max9.gif").count(), 3);
    }
}
