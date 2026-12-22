//! Getting the release data: from a folder next to the installer, or from GitHub.
use crate::bundle::{Asset, Index};
use anyhow::{anyhow, bail, Context, Result};
use std::fs::{File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::time::Duration;

#[derive(Clone, Debug)]
pub enum Origin {
    Folder(PathBuf),
    Web(String),
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(15))
        .timeout_read(Duration::from_secs(40))
        .user_agent("max9-installer")
        .build()
}

/// How often the installer was downloaded from GitHub, all versions together. `None` when GitHub can't be asked.
pub fn downloads() -> Option<u64> {
    let r = agent().get("https://api.github.com/repos/Samgratttt/ifly-737max9-conversion/releases?per_page=100").set("Accept", "application/vnd.github+json").call().ok()?;
    let mut s = String::new();
    r.into_reader().take(16 << 20).read_to_string(&mut s).ok()?;
    count_installers(&s)
}

fn count_installers(releases: &str) -> Option<u64> {
    let v: serde_json::Value = serde_json::from_str(releases).ok()?;
    let assets = v.as_array()?.iter().filter_map(|r| r["assets"].as_array()).flatten();
    Some(assets.filter(|a| a["name"].as_str().is_some_and(|n| n.ends_with(".exe"))).filter_map(|a| a["download_count"].as_u64()).sum())
}

#[cfg(test)]
mod download_count {
    #[test]
    fn adds_up_only_the_installers() {
        let j = r#"[{"assets":[{"name":"737-MAX-9-Installer.exe","download_count":15},{"name":"index.json","download_count":900}]},{"assets":[{"name":"737-MAX-9-Installer.exe","download_count":76}]},{"assets":[]}]"#;
        assert_eq!(super::count_installers(j), Some(91));
        assert_eq!(super::count_installers(r#"{"message":"API rate limit exceeded"}"#), None);
    }
}

impl Origin {
    /// `MAX9_SOURCE`, else a "release" folder beside the program, else GitHub.
    pub fn detect() -> Origin {
        if let Ok(s) = std::env::var("MAX9_SOURCE") {
            return if s.starts_with("http") { Origin::Web(s.trim_end_matches('/').into()) } else { Origin::Folder(s.into()) };
        }
        if let Some(d) = std::env::current_exe().ok().and_then(|e| e.parent().map(|p| p.join("release"))) {
            if d.join("index.json").is_file() {
                return Origin::Folder(d);
            }
        }
        Origin::Web(crate::DEFAULT_SOURCE.into())
    }

    pub fn index(&self) -> Result<Index> {
        Index::parse(&self.text("index.json")?)
    }

    pub fn text(&self, name: &str) -> Result<String> {
        Ok(match self {
            Origin::Folder(d) => std::fs::read_to_string(d.join(name)).with_context(|| format!("The release folder has no readable {name}"))?,
            Origin::Web(u) => {
                let r = agent().get(&format!("{u}/{name}")).call().map_err(|e| match e {
                    ureq::Error::Status(404, _) => anyhow!("No release of the conversion has been published yet."),
                    ureq::Error::Status(c, _) => anyhow!("GitHub answered with error {c}. Try again in a few minutes."),
                    _ => anyhow!("Couldn't reach GitHub. Check your internet connection, then try again."),
                })?;
                let mut s = String::new();
                r.into_reader().take(64 << 20).read_to_string(&mut s)?;
                s
            }
        })
    }

    /// A checked data file on disk. `on` receives bytes as they arrive.
    pub fn asset(&self, a: &Asset, cache: &Path, stop: &AtomicBool, on: &dyn Fn(i64)) -> Result<PathBuf> {
        match self {
            Origin::Folder(d) => {
                let p = d.join(&a.name);
                if !matches_hash(&p, a, stop, on)? {
                    bail!("{} is missing or damaged in the release folder. Copy it again.", a.name);
                }
                Ok(p)
            }
            Origin::Web(u) => {
                std::fs::create_dir_all(cache)?;
                let p = cache.join(&a.name);
                if p.is_file() && matches_hash(&p, a, stop, on)? {
                    return Ok(p);
                }
                for _ in 0..2 {
                    download(&format!("{u}/{}", a.name), &p, a, stop, on)?;
                    if matches_hash(&p, a, stop, &|_| ())? {
                        return Ok(p);
                    }
                    let _ = std::fs::remove_file(&p);
                    on(-(a.size as i64));
                }
                bail!("{} arrived damaged twice. Try again later.", a.name)
            }
        }
    }
}

fn matches_hash(p: &Path, a: &Asset, stop: &AtomicBool, on: &dyn Fn(i64)) -> Result<bool> {
    let Ok(mut f) = File::open(p) else { return Ok(false) };
    if f.metadata()?.len() != a.size {
        return Ok(false);
    }
    let mut h = blake3::Hasher::new();
    let mut buf = vec![0; 4 << 20];
    let mut seen = 0i64;
    loop {
        crate::install::check_stop(stop)?;
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
        seen += n as i64;
        on(n as i64);
    }
    let ok = h.finalize().to_hex().as_str() == a.hash;
    if !ok {
        on(-seen)
    }
    Ok(ok)
}

/// Resumable: a partial file continues where it stopped, and short network drops are retried.
fn download(url: &str, to: &Path, a: &Asset, stop: &AtomicBool, on: &dyn Fn(i64)) -> Result<()> {
    let part = to.with_extension("part");
    let mut f = OpenOptions::new().create(true).truncate(false).read(true).write(true).open(&part)?;
    let mut at = f.metadata()?.len();
    if at > a.size {
        f.set_len(0)?;
        at = 0
    }
    on(at as i64);
    let mut fails = 0;
    let ag = agent();
    let mut buf = vec![0; 256 << 10];
    while at < a.size {
        crate::install::check_stop(stop)?;
        let before = at;
        match ag.get(url).set("Range", &format!("bytes={at}-")).call() {
            Ok(r) => {
                if r.status() != 206 && at > 0 {
                    on(-(at as i64));
                    f.set_len(0)?;
                    at = 0
                }
                f.seek(SeekFrom::Start(at))?;
                let mut rd = r.into_reader();
                loop {
                    crate::install::check_stop(stop)?;
                    match rd.read(&mut buf) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => {
                            let n = n.min((a.size - at) as usize);
                            if n == 0 {
                                break;
                            }
                            f.write_all(&buf[..n]).context("Couldn't write the download. Is the disk full?")?;
                            at += n as u64;
                            on(n as i64);
                        }
                    }
                }
            }
            Err(ureq::Error::Status(404, _)) => bail!("{} isn't in the release on GitHub. Try again later.", a.name),
            Err(_) => {}
        }
        if at > before + (1 << 20) {
            fails = 0
        }
        if at < a.size {
            fails += 1;
            if fails > 5 {
                bail!("The download kept stopping. Check your connection, then start again: it continues where it left off.")
            }
            for _ in 0..(fails * 5) {
                crate::install::check_stop(stop)?;
                std::thread::sleep(Duration::from_millis(200));
            }
        }
    }
    f.sync_all()?;
    drop(f);
    std::fs::rename(&part, to)?;
    Ok(())
}
