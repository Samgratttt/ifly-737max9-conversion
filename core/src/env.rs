//! Where the simulator and the iFly MAX 8 are on this PC.
use crate::*;
use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Env {
    /// folder that holds Community
    pub packages: PathBuf,
    pub community: PathBuf,
    pub max8: PathBuf,
    /// the simulator's startup list (may not exist yet)
    pub exe_xml: PathBuf,
    /// folder with one work folder per WASM package
    pub wasm: PathBuf,
    /// where this installer keeps its own notes
    pub state: PathBuf,
    pub store_name: String,
}

#[derive(Serialize, Clone, Debug, Default)]
pub struct Check {
    pub id: String,
    pub ok: bool,
    /// a problem that stops the install (otherwise a note)
    pub blocking: bool,
    pub title: String,
    pub detail: String,
}

fn installed_path(cfg: &Path) -> Option<PathBuf> {
    let t = String::from_utf8_lossy(&std::fs::read(cfg).ok()?).into_owned();
    let line = t.lines().find(|l| l.trim_start().starts_with("InstalledPackagesPath"))?;
    let p = line.split('"').nth(1)?;
    Some(PathBuf::from(p)).filter(|p| p.is_dir())
}

fn var(n: &str) -> PathBuf {
    std::env::var_os(n).map(PathBuf::from).unwrap_or_default()
}

impl Env {
    pub fn state_dir() -> PathBuf {
        var("LOCALAPPDATA").join("iFly 737 MAX 9 Conversion")
    }

    /// Finds Microsoft Flight Simulator 2024 (Microsoft Store or Steam). `MAX9_SANDBOX` points at a test tree instead.
    pub fn detect() -> Result<Env> {
        if let Some(root) = std::env::var_os("MAX9_SANDBOX") {
            return Env::sandbox(Path::new(&root));
        }
        let store = var("LOCALAPPDATA").join("Packages/Microsoft.Limitless_8wekyb3d8bbwe");
        let steam = var("APPDATA").join("Microsoft Flight Simulator 2024");
        for (name, cfg_dir, wasm_dir) in [
            ("Microsoft Store", store.join("LocalCache"), store.join("LocalState/WASM")),
            ("Steam", steam.clone(), steam.join("WASM")),
        ] {
            if let Some(packages) = installed_path(&cfg_dir.join("UserCfg.opt")) {
                return Ok(Env::at(packages, cfg_dir.join("exe.xml"), wasm_dir.join("MSFS2020"), Env::state_dir(), name));
            }
        }
        Err(anyhow!("Microsoft Flight Simulator 2024 wasn't found on this PC. Start the simulator once, then check again."))
    }

    pub fn at(packages: PathBuf, exe_xml: PathBuf, wasm: PathBuf, state: PathBuf, name: &str) -> Env {
        let community = packages.join("Community");
        Env { max8: community.join(MAX8_PKG), community, packages, exe_xml, wasm, state, store_name: name.into() }
    }

    pub fn sandbox(root: &Path) -> Result<Env> {
        Ok(Env::at(root.join("Packages"), root.join("LocalCache/exe.xml"), root.join("WASM/MSFS2020"), root.join("state"), "Test folder"))
    }

    /// A MAX 8 kept elsewhere (chosen by hand).
    pub fn with_max8(mut self, p: &Path) -> Env {
        self.max8 = p.to_path_buf();
        self
    }

    pub fn max8_version(&self) -> Option<String> {
        let t = std::fs::read_to_string(self.max8.join("manifest.json")).ok()?;
        let v: serde_json::Value = serde_json::from_str(t.trim_start_matches('\u{feff}')).ok()?;
        Some(v.get("package_version")?.as_str()?.to_string())
    }

    pub fn max8_ok(&self) -> bool {
        self.max8.join("SimObjects/Airplanes/iFly 737-MAX8/model/iFly737Max.gltf").is_file()
            && self.max8.join("Data/Tool/EFB/iFly-EFB.exe").is_file()
    }

    pub fn free_bytes(&self) -> u64 {
        let want = std::fs::canonicalize(&self.packages).unwrap_or(self.packages.clone());
        let want = want.to_string_lossy().trim_start_matches(r"\\?\").to_lowercase();
        sysinfo::Disks::new_with_refreshed_list()
            .iter()
            .filter(|d| want.starts_with(&d.mount_point().to_string_lossy().to_lowercase()))
            .max_by_key(|d| d.mount_point().as_os_str().len())
            .map_or(u64::MAX, |d| d.available_space())
    }

    /// Everything that has to be right before files are touched.
    pub fn checks(&self, ifly_version: Option<&str>) -> Vec<Check> {
        let c = |id: &str, ok, blocking, title: &str, detail: String| Check { id: id.into(), ok, blocking, title: title.into(), detail };
        let mut v = vec![c("sim", self.community.is_dir(), true, "Flight Simulator 2024", if self.community.is_dir() { self.community.display().to_string() } else { format!("There is no Community folder in {}.", self.packages.display()) })];
        let ver = self.max8_version();
        v.push(if !self.max8_ok() {
            c("max8", false, true, "iFly 737 MAX 8", "Not found in your Community folder. This conversion is built from your own copy of the iFly 737 MAX 8, so install that first.".into())
        } else if ifly_version.is_some() && ver.as_deref() != ifly_version {
            c("max8", false, true, "iFly 737 MAX 8", format!("You have version {}, and this conversion was made for {}. Update iFly, or get a matching release of the conversion.", ver.unwrap_or("unknown".into()), ifly_version.unwrap()))
        } else {
            c("max8", true, true, "iFly 737 MAX 8", format!("Version {}", ver.unwrap_or("unknown".into())))
        });
        let running = self.sim_running();
        v.push(c("closed", !running, true, "Simulator closed", if running { "Close Flight Simulator before installing.".into() } else { "Ready".into() }));
        if self.max8_ok() && !self.wasm.join(MAX8_PKG).join("work").is_dir() {
            v.push(c("work", false, false, "First flight in the MAX 8", "Load the iFly MAX 8 once before flying the MAX 9, so its navigation data is set up.".into()));
        }
        v
    }

    pub fn sim_running(&self) -> bool {
        if std::env::var_os("MAX9_SANDBOX").is_some() {
            return self.state.join("pretend-running").exists();
        }
        use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System};
        let mut s = System::new();
        s.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing());
        let r = s.processes().values().any(|p| p.name().to_string_lossy().to_lowercase().starts_with("flightsimulator"));
        r
    }

    /// Starts Flight Simulator the way its own shortcut does.
    pub fn start_sim(&self) -> Result<()> {
        if std::env::var_os("MAX9_SANDBOX").is_some() {
            return Ok(std::fs::write(self.state.join("started-sim"), "")?);
        }
        let how = if self.store_name == "Steam" { "steam://rungameid/2537590" } else { r"shell:AppsFolder\Microsoft.Limitless_8wekyb3d8bbwe!App" };
        std::process::Command::new("explorer.exe").arg(how).spawn().map(|_| ()).map_err(|e| anyhow!("Couldn't start Flight Simulator: {e}"))
    }

    pub fn require_safe(&self) -> Result<()> {
        if self.sim_running() {
            return Err(anyhow!("Flight Simulator is running. Close it, then try again."));
        }
        if !self.community.is_dir() {
            return Err(anyhow!("The Community folder is missing: {}", self.community.display()));
        }
        Ok(())
    }
}
