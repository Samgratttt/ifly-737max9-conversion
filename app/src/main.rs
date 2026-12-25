#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! The installer window. All work is done by max9core; this file only connects it to the interface.
mod corner;

use max9core::{bundle::Index, env::Env, fetch::Origin, install, is_our_package, names, renew};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
struct App {
    index: Mutex<Option<Index>>,
    stop: AtomicBool,
    busy: AtomicBool,
    newer: Mutex<Option<renew::Newest>>,
}

#[derive(Serialize)]
struct Item {
    id: String,
    kind: String,
    title: String,
    airline: String,
    reg: String,
    credit: String,
    state: String,
    /// what the pilot's options say, once the livery is here
    engine: Option<String>,
}

#[derive(Serialize, Default)]
struct Scan {
    checks: Vec<max9core::env::Check>,
    free: u64,
    version: String,
    items: Vec<Item>,
    /// the aircraft is in Community, whoever put it there
    installed: bool,
    /// liveries on this PC that have another name in this release
    moved: Vec<max9core::bundle::Moved>,
    news: Vec<max9core::bundle::News>,
    /// what the simulator starts by itself
    startup: max9core::startup::Startup,
    /// why the release list couldn't be read
    release_error: Option<String>,
}

#[derive(Serialize)]
struct Size {
    download: u64,
    disk: u64,
}

fn text(e: anyhow::Error) -> String {
    let parts: Vec<String> = e.chain().map(|c| c.to_string()).collect();
    match parts.len() {
        1 => parts[0].clone(),
        _ => format!("{}\n{}", parts[0], parts[1..].join(": ")),
    }
}

async fn off_thread<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|_| "The installer hit an unexpected problem. Start it again.".to_string())?
}

#[tauri::command]
async fn scan(app: AppHandle) -> Result<Scan, String> {
    off_thread(move || {
        let env = Env::detect();
        let ix = Origin::detect().index();
        let mut s = Scan::default();
        match &env {
            Ok(e) => {
                s.checks = e.checks(ix.as_ref().ok().map(|i| i.ifly_version.as_str()));
                s.free = e.free_bytes();
                s.installed = e.community.join(max9core::BASE_PKG).is_dir();
                s.startup = install::startup_look(e);
            }
            Err(e) => s.checks = vec![max9core::env::Check { id: "sim".into(), ok: false, blocking: true, title: "Flight Simulator 2024".into(), detail: e.to_string() }],
        }
        match ix {
            Ok(ix) => {
                let st = env.as_ref().map(|e| install::status(e, &ix)).unwrap_or_default();
                s.moved = env.as_ref().map(|e| install::moves(e, &ix)).unwrap_or_default();
                let mut engines = env.as_ref().map(|e| install::engines(e, &ix)).unwrap_or_default();
                s.version = ix.version.clone();
                s.news = ix.news.clone();
                s.items = ix
                    .components
                    .iter()
                    .filter(|c| c.kind != "set")
                    .map(|c| Item {
                        id: c.id.clone(),
                        kind: c.kind.clone(),
                        title: c.title.clone(),
                        airline: c.airline.clone(),
                        reg: c.reg.clone(),
                        credit: c.credit.clone(),
                        state: st.iter().find(|x| x.id == c.id).map_or("absent", |x| x.state).into(),
                        engine: engines.remove(&c.id),
                    })
                    .collect();
                *app.state::<App>().index.lock().unwrap() = Some(ix);
            }
            Err(e) => s.release_error = Some(text(e)),
        }
        Ok(s)
    })
    .await
}

/// Started by the update itself: one update per start, so a wrongly numbered release can't make it restart forever.
const UPDATED: &str = "--updated";
/// Followed by component ids: the old installer was asked to install these, and the new one carries on with it.
const GO: &str = "--go=";

/// The size of a newer installer, if the release has one.
#[tauri::command]
async fn newer(app: AppHandle) -> Option<u64> {
    if std::env::args().any(|a| a == UPDATED) {
        return None;
    }
    let n = tauri::async_runtime::spawn_blocking(|| renew::check(&Origin::detect(), env!("CARGO_PKG_VERSION"))).await.ok()??;
    let size = n.asset.size;
    *app.state::<App>().newer.lock().unwrap() = Some(n);
    Some(size)
}

/// What the installer before this one was asked to install.
/// The installer's downloads on GitHub, for the top of the window.
#[tauri::command]
async fn downloads() -> Option<u64> {
    tauri::async_runtime::spawn_blocking(max9core::fetch::downloads).await.ok().flatten()
}

#[tauri::command]
fn resume() -> Vec<String> {
    let a = std::env::args().find_map(|a| a.strip_prefix(GO).map(String::from)).unwrap_or_default();
    a.split(',').filter(|i| !i.is_empty()).map(String::from).collect()
}

/// Replaces this installer with the newer one and starts it, which then installs `then`.
#[tauri::command]
async fn renew_self(then: Vec<String>, app: AppHandle) -> Result<(), String> {
    let busy = Busy::take(&app)?;
    off_thread(move || {
        let _busy = busy;
        let n = app.state::<App>().newer.lock().unwrap().clone().ok_or("There is no newer installer.")?;
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let (h, total, done) = (app.clone(), n.asset.size, std::sync::atomic::AtomicI64::new(0));
        let start = renew::install(&Origin::detect(), &n, &exe, &Env::state_dir().join("installer"), &app.state::<App>().stop, &move |b| {
            let bytes = (done.fetch_add(b, Ordering::SeqCst) + b).clamp(0, total as i64) as u64;
            let fraction = bytes as f64 / total.max(1) as f64;
            taskbar(&h, Some(fraction));
            let _ = h.emit("progress", install::Progress { phase: "download", fraction, bytes, total, label: String::new(), component: "installer".into() });
        })
        .map_err(text)?;
        let mut next = std::process::Command::new(start);
        next.arg(UPDATED);
        if !then.is_empty() {
            next.arg(format!("{GO}{}", then.join(",")));
        }
        next.spawn().map_err(|e| e.to_string())?;
        app.exit(0);
        Ok(())
    })
    .await
}

#[tauri::command]
async fn measure(ids: Vec<String>, app: AppHandle) -> Option<Size> {
    tauri::async_runtime::spawn_blocking(move || {
        let a = app.state::<App>();
        let g = a.index.lock().unwrap();
        let (download, disk) = install::cost(Env::detect().ok().as_ref(), g.as_ref()?, &ids, &Origin::detect());
        Some(Size { download, disk })
    })
    .await
    .ok()?
}

/// Progress on the taskbar button, so it can be followed with the window minimised.
fn taskbar(app: &AppHandle, fraction: Option<f64>) {
    use tauri::window::{ProgressBarState, ProgressBarStatus};
    if let Some(w) = app.get_webview_window("main") {
        let status = if fraction.is_some() { ProgressBarStatus::Normal } else { ProgressBarStatus::None };
        let _ = w.set_progress_bar(ProgressBarState { status: Some(status), progress: Some((fraction.unwrap_or(0.0) * 100.0) as u64) });
        if fraction.is_none() && !w.is_focused().unwrap_or(true) {
            let _ = w.request_user_attention(Some(tauri::UserAttentionType::Informational));
        }
    }
}

struct Busy(AppHandle);
impl Busy {
    fn take(app: &AppHandle) -> Result<Busy, String> {
        let a = app.state::<App>();
        if a.busy.swap(true, Ordering::SeqCst) {
            return Err("The installer is already working.".into());
        }
        a.stop.store(false, Ordering::SeqCst);
        Ok(Busy(app.clone()))
    }
}
impl Drop for Busy {
    fn drop(&mut self) {
        self.0.state::<App>().busy.store(false, Ordering::SeqCst);
        taskbar(&self.0, None);
    }
}

/// True when the MAX 8's cockpit file is one this installer doesn't know, so the switch style couldn't be copied.
#[tauri::command]
async fn apply(ids: Vec<String>, engines: std::collections::BTreeMap<String, String>, app: AppHandle) -> Result<bool, String> {
    let busy = Busy::take(&app)?;
    off_thread(move || {
        let _busy = busy;
        let a = app.state::<App>();
        let ix = a.index.lock().unwrap().clone().ok_or("The release list isn't loaded yet.")?;
        let e = Env::detect().map_err(text)?;
        let h = app.clone();
        install::apply(&e, &ix, &Origin::detect(), &ids, &a.stop, &move |p| {
            taskbar(&h, Some(p.fraction));
            let _ = h.emit("progress", p);
        })
        .and_then(|r| install::set_engines(&e, &ix, &engines).map(|_| r).map_err(|x| x.context("Everything is installed, but the engine choice couldn't be saved. Pick it again")))
        .map(|r| {
            corner::settle();
            r.other_cockpit
        })
        .map_err(text)
    })
    .await
}

#[tauri::command]
fn cancel(app: State<App>) {
    app.stop.store(true, Ordering::SeqCst)
}

#[tauri::command]
async fn remove(app: AppHandle) -> Result<(), String> {
    let busy = Busy::take(&app)?;
    off_thread(move || {
        let _busy = busy;
        let e = Env::detect().map_err(text)?;
        let h = app.clone();
        let ix = app.state::<App>().index.lock().unwrap().clone();
        install::uninstall(&e, ix.as_ref(), &move |p| {
            taskbar(&h, Some(p.fraction));
            let _ = h.emit("progress", p);
        })
        .map_err(text)
    })
    .await
}

#[tauri::command]
async fn repair(app: AppHandle) -> Result<install::Repaired, String> {
    let busy = Busy::take(&app)?;
    off_thread(move || {
        let _busy = busy;
        let a = app.state::<App>();
        let ix = a.index.lock().unwrap().clone().ok_or("The release list isn't loaded yet.")?;
        let e = Env::detect().map_err(text)?;
        let h = app.clone();
        install::repair(&e, &ix, &Origin::detect(), &a.stop, &move |p| {
            taskbar(&h, Some(p.fraction));
            let _ = h.emit("progress", p);
        })
        .map_err(text)
    })
    .await
}

#[tauri::command]
async fn fix_startup(app: AppHandle) -> Result<(), String> {
    let busy = Busy::take(&app)?;
    off_thread(move || {
        let _busy = busy;
        Env::detect().and_then(|e| install::startup_fix(&e)).map_err(text)
    })
    .await
}

/// Other people's MAX 8 liveries that the simulator would list as a plane of their own. Reads only.
#[tauri::command]
async fn livery_names() -> Vec<names::Wrong> {
    tauri::async_runtime::spawn_blocking(|| Env::detect().map(|e| names::find(&e)).unwrap_or_default()).await.unwrap_or_default()
}

#[derive(serde::Serialize)]
struct Named {
    fixed: usize,
    failed: Vec<String>,
}

#[tauri::command]
async fn fix_livery_names(app: AppHandle) -> Result<Named, String> {
    let busy = Busy::take(&app)?;
    off_thread(move || {
        let _busy = busy;
        Env::detect().and_then(|e| names::fix(&e)).map(|(fixed, failed)| Named { fixed, failed }).map_err(text)
    })
    .await
}

#[tauri::command]
async fn sim_running() -> bool {
    tauri::async_runtime::spawn_blocking(|| Env::detect().is_ok_and(|e| e.sim_running())).await.unwrap_or(false)
}

#[tauri::command]
fn start_sim() -> Result<(), String> {
    Env::detect().and_then(|e| e.start_sim()).map_err(text)
}

#[tauri::command]
fn open_community() -> Result<(), String> {
    let e = Env::detect().map_err(text)?;
    debug_assert!(is_our_package(max9core::BASE_PKG));
    std::process::Command::new("explorer.exe").arg(e.community.as_os_str()).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_project() {
    let _ = std::process::Command::new("explorer.exe").arg("https://github.com/Samgratttt/ifly-737max9-conversion").spawn();
}

/// Where people can say thank you.
#[tauri::command]
fn open_coffee() {
    let _ = std::process::Command::new("explorer.exe").arg("https://buymeacoffee.com/l_xx").spawn();
}

/// The MAX 9 airframe, ready to add to a SimBrief account.
#[tauri::command]
fn open_simbrief() {
    let _ = std::process::Command::new("explorer.exe").arg("https://dispatch.simbrief.com/airframes/share/834436_1797399601773").spawn();
}

/// True when another installer window is open already.
fn another() -> bool {
    let name: Vec<u16> = "Local\\MAX9Installer".encode_utf16().chain([0]).collect();
    unsafe {
        windows_sys::Win32::System::Threading::CreateMutexW(std::ptr::null(), 0, name.as_ptr());
        windows_sys::Win32::Foundation::GetLastError() == 183
    }
}

/// New MAX 8 liveries get iFly's plane name, or the simulator lists them as a plane of their own.
fn name_new_liveries() {
    if let Ok(e) = Env::detect() {
        if !e.sim_running() && !install::receipt(&e).components.is_empty() {
            let _ = names::fix_new(&e);
            let _ = max9core::renewed::follow_cabins(&e);
        }
    }
}

fn main() {
    let notice = std::env::args().any(|a| a == corner::ARG);
    let open = another();
    if notice && !open {
        name_new_liveries(); // the simulator has just closed
    }
    let told = if notice && !open { corner::due() } else { None };
    if notice && told.is_none() {
        return;
    }
    std::thread::spawn(|| {
        let _ = std::env::current_exe().map(|e| renew::tidy(&e));
        corner::settle();
        // the tablet's folder setting and the switch style, on every start: nobody should have to know about Repair for that
        if let Ok(e) = max9core::env::Env::detect() {
            if !e.sim_running() && !install::receipt(&e).components.is_empty() {
                let _ = install::right_folder(&e);
                let _ = install::follow_style(&e);
                let _ = names::fix_new(&e);
                let _ = max9core::renewed::follow_cabins(&e);
            }
        }
    });
    tauri::Builder::default()
        .manage(App::default())
        .manage(corner::Held::default())
        .setup(move |app| {
            let mut c = app.config().app.windows[0].clone();
            if let Some(v) = told {
                (c.transparent, c.shadow, c.visible, c.focus, c.always_on_top, c.skip_taskbar, c.resizable) = (true, false, false, false, true, true, false);
                (c.background_color, c.min_width, c.min_height) = (None, None, None);
                corner::place(&tauri::WebviewWindowBuilder::from_config(app, &c)?.build()?, v)?;
            } else {
                tauri::WebviewWindowBuilder::from_config(app, &c)?.build()?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![scan, newer, downloads, resume, renew_self, measure, apply, cancel, remove, repair, livery_names, fix_livery_names, fix_startup, sim_running, start_sim, open_community, open_project, open_coffee, open_simbrief, corner::corner, corner::corner_show, corner::corner_open, corner::corner_fill, corner::corner_done, corner::corner_close])
        .on_window_event(|w, ev| {
            // closing in the middle of an install stops it cleanly first
            if let tauri::WindowEvent::CloseRequested { api, .. } = ev {
                if w.state::<App>().busy.load(Ordering::SeqCst) {
                    api.prevent_close();
                    let _ = w.emit("close-asked", ());
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("couldn't open the installer window");
}
