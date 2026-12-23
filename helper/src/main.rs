//! Started by the simulator next to iFly's plugin. Five jobs:
//! - a flight is restarted: start iFly's plugin again, or the cockpit stays dead (MAX 8 and MAX 9)
//! - the simulator closes: close iFly's plugin and both tablet programs
//! - then: start the installer's own copy, which shows a notification if there is an update and ends at once if not
//! - all the while: pass iFly's MAX 8 tablet to the cockpit with our app in it (MAX 8 Renewed)
//! - all the while: put the MAX 9 tablet's folder setting right, or SimBrief plans never reach the aircraft
//! It only ever touches programs in the two iFly folders, found by their full path, and changes no files but that setting
//! and its own log.
#![windows_subsystem = "windows"]
mod flights;
mod folder;
mod link;
mod tablet;

use flights::Flights;
use folder::Folder;
use link::{Link, Said};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Sender};
use std::time::{Duration, Instant};
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
use windows_sys::Win32::Foundation::{CloseHandle, HWND, LPARAM};
use windows_sys::Win32::System::Threading::{CreateMutexW, CreateProcessW, PROCESS_INFORMATION, STARTF_USESHOWWINDOW, STARTUPINFOW};
use windows_sys::Win32::UI::WindowsAndMessaging::{EnumWindows, GetWindowThreadProcessId, PostMessageW, SW_SHOWMINNOACTIVE, WM_CLOSE};

struct Places {
    plugin: PathBuf,
    tablets: [PathBuf; 2],
    log: PathBuf,
    installer: PathBuf,
    setting: PathBuf,
}

impl Places {
    /// This program is in <Community>\<the MAX 9 or MAX 8 Renewed>\Data\Tool.
    fn find() -> Option<Places> {
        let tool = std::env::current_exe().ok()?.parent()?.to_path_buf();
        let community = tool.ancestors().nth(3)?;
        let max8 = community.join(r"ifly-aircraft-737max8\Data\Tool");
        let max9 = community.join(r"ifly-mod-737max9-stretch\Data\Tool");
        let notes = std::env::var_os("MAX9_HELPER_NOTES").or(std::env::var_os("LOCALAPPDATA")).map(PathBuf::from)?.join("iFly 737 MAX 9 Conversion");
        std::fs::create_dir_all(&notes).ok()?;
        Some(Places { plugin: max8.join("737MAX_Plugin.exe"), tablets: [max9.join(r"EFB\iFly-MAX9-EFB.exe"), max8.join(r"EFB\iFly-EFB.exe")], log: notes.join("helper.log"), installer: notes.join("737 MAX 9 Installer.exe"), setting: max9.join(r"EFB\config.ini") })
    }

    fn note(&self, s: &str) {
        note(&self.log, s)
    }
}

fn note(log: &Path, s: &str) {
    if let Ok(mut f) = std::fs::OpenOptions::new().append(true).create(true).open(log) {
        let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let _ = writeln!(f, "{:02}:{:02}:{:02} UTC  {s}", t / 3600 % 24, t / 60 % 60, t % 60);
    }
}

fn processes() -> System {
    let mut s = System::new();
    s.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_exe(UpdateKind::Always));
    s
}

fn running(s: &System, exes: &[&Path]) -> Vec<Pid> {
    let low = |p: &Path| p.to_string_lossy().to_lowercase();
    let want: Vec<String> = exes.iter().map(|p| low(p)).collect();
    s.processes().values().filter(|p| p.exe().is_some_and(|x| want.contains(&low(x)))).map(|p| p.pid()).collect()
}

fn sim(s: &System) -> bool {
    let name = std::env::var("MAX9_HELPER_SIM").unwrap_or("flightsimulator2024".into()).to_lowercase();
    s.processes().values().any(|p| p.name().to_string_lossy().to_lowercase().starts_with(&name))
}

/// Asks a program's windows to close.
fn ask_to_close(pids: &[Pid]) {
    unsafe extern "system" fn each(w: HWND, pids: LPARAM) -> i32 {
        let (pids, mut pid) = (&*(pids as *const &[Pid]), 0);
        GetWindowThreadProcessId(w, &mut pid);
        if pids.contains(&Pid::from_u32(pid)) {
            PostMessageW(w, WM_CLOSE, 0, 0);
        }
        1
    }
    unsafe { EnumWindows(Some(each), &pids as *const &[Pid] as LPARAM) };
}

/// Closes programs: politely first, then for good.
fn close(exes: &[&Path]) -> usize {
    let first = running(&processes(), exes);
    if first.is_empty() {
        return 0;
    }
    ask_to_close(&first);
    let t = Instant::now();
    while t.elapsed() < Duration::from_secs(2) {
        std::thread::sleep(Duration::from_millis(200));
        if running(&processes(), exes).is_empty() {
            return first.len();
        }
    }
    let s = processes();
    for p in running(&s, exes) {
        if let Some(p) = s.process(p) {
            p.kill();
        }
    }
    std::thread::sleep(Duration::from_millis(400));
    first.len()
}

/// Starts iFly's plugin without taking the keyboard away from the simulator.
fn start(exe: &Path) -> bool {
    let wide = |s: String| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let (app, dir) = (wide(exe.display().to_string()), wide(exe.parent().unwrap().display().to_string()));
    unsafe {
        let mut si: STARTUPINFOW = std::mem::zeroed();
        si.cb = size_of::<STARTUPINFOW>() as u32;
        si.dwFlags = STARTF_USESHOWWINDOW;
        si.wShowWindow = SW_SHOWMINNOACTIVE as u16;
        let mut pi: PROCESS_INFORMATION = std::mem::zeroed();
        let ok = CreateProcessW(app.as_ptr(), std::ptr::null_mut(), std::ptr::null(), std::ptr::null(), 0, 0, std::ptr::null(), dir.as_ptr(), &si, &mut pi) != 0;
        if ok {
            CloseHandle(pi.hThread);
            CloseHandle(pi.hProcess);
        }
        ok
    }
}

/// Listens to the simulator for as long as this program runs, and connects again when the line drops.
fn listen(tx: Sender<Said>) {
    let pipe = std::env::var("MAX9_HELPER_PIPE").unwrap_or(link::PIPE.into());
    loop {
        if let Ok(mut l) = Link::open(&pipe) {
            while let Ok(s) = l.next() {
                let quit = s == Said::Quit;
                if tx.send(s).is_err() {
                    return;
                }
                if quit {
                    break;
                }
            }
        }
        std::thread::sleep(Duration::from_secs(2));
    }
}

fn main() {
    let Some(p) = Places::find() else { return };
    // one is enough
    let name: Vec<u16> = format!("Local\\MAX9Helper{}", std::env::var("MAX9_HELPER_SIM").unwrap_or_default()).encode_utf16().chain([0]).collect();
    unsafe {
        CreateMutexW(std::ptr::null(), 0, name.as_ptr());
        if windows_sys::Win32::Foundation::GetLastError() == 183 {
            return;
        }
    }
    let _ = std::fs::write(&p.log, "");
    p.note(concat!("helper ", env!("CARGO_PKG_VERSION")));
    let ports = std::env::var("MAX9_HELPER_PORTS").ok().and_then(|s| s.split_once(',').and_then(|(a, b)| Some((a.parse().ok()?, b.parse().ok()?)))).unwrap_or(tablet::PORTS);
    let log = p.log.clone();
    p.note(if tablet::open(ports, std::sync::Arc::new(move |s| note(&log, s))) { "ready for the MAX 8 tablet" } else { "the MAX 8 tablet's port is taken" });
    let (tx, rx) = channel();
    std::thread::spawn(move || listen(tx));
    let (mut f, mut seen, mut away, mut plugin) = (Flights::default(), false, 0, vec![]);
    let (began, mut folder) = (Instant::now(), Folder::default());
    loop {
        if let Some(ok) = folder.look(&p.setting) {
            p.note(if ok { "put the tablet's WorkFolder right" } else { "the tablet's WorkFolder is wrong, but config.ini can't be written" });
        }
        while let Ok(s) = rx.try_recv() {
            if !matches!(s, Said::Other(_)) {
                p.note(&format!("{s:?}"))
            }
            f.hear(&s, Instant::now());
        }
        let s = processes();
        let here = sim(&s);
        seen |= here;
        away = if here { 0 } else { away + 1 };
        // two looks in a row, so one that failed doesn't count
        if seen && away >= 2 {
            let n = close(&[&p.plugin]) + close(&[&p.tablets[0], &p.tablets[1]]);
            p.note(&format!("the simulator closed; closed {n} programs"));
            if p.installer.is_file() {
                let ok = std::process::Command::new(&p.installer).arg("--notice").spawn().is_ok();
                p.note(if ok { "asked the installer about updates" } else { "the installer didn't start" });
            }
            return;
        }
        if !seen && began.elapsed() > Duration::from_secs(120) {
            return p.note("no simulator, nothing to do");
        }
        let now = running(&s, &[&p.plugin]);
        if !now.is_empty() && !plugin.is_empty() && now != plugin {
            p.note("iFly's plugin was started again by hand");
            f.fresh_plugin();
        }
        if !now.is_empty() {
            plugin = now.clone();
        }
        // someone who closed the plugin gets it back only by opening it
        if f.reconnect(Instant::now()) && !now.is_empty() {
            close(&[&p.plugin]);
            let ok = start(&p.plugin);
            p.note(if ok { "flight restarted: started iFly's plugin again" } else { "flight restarted, but iFly's plugin didn't start" });
            std::thread::sleep(Duration::from_secs(1));
            plugin = running(&processes(), &[&p.plugin]);
        }
        std::thread::sleep(Duration::from_secs(1));
    }
}
