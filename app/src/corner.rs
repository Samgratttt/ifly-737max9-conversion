//! The update notification: this program itself, started by the MAX 9's helper when the simulator closes (`--notice`).
//! One window covers the desktop but only exists where its region is: a slab in the corner. Pressed, the region is lifted,
//! the page grows the slab to the size of the installer, and the window then shrinks around it.
use max9core::{env::Env, fetch::Origin, install, renew};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, PhysicalSize, State, WebviewWindow};
use windows_sys::Win32::Graphics::Gdi::{CreateRectRgn, SetWindowRgn};
use windows_sys::Win32::UI::WindowsAndMessaging::{SetWindowPos, SWP_NOACTIVATE, SWP_NOZORDER};

pub const ARG: &str = "--notice";
const SLAB: (f64, f64) = (400.0, 116.0);
const GAP: f64 = 20.0;

#[derive(Serialize, Clone, Copy)]
struct Rect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

/// In the page's own pixels.
#[derive(Serialize, Clone)]
pub struct Corner {
    version: String,
    slab: Rect,
    app: Rect,
}

#[derive(Default)]
pub struct Held(Mutex<Option<Corner>>);

/// The copy of this installer that the helper starts; the downloaded one may have been moved or deleted.
fn home(e: &Env) -> PathBuf {
    e.state.join("737 MAX 9 Installer.exe")
}

/// Keeps that copy as new as this program, once the MAX 9 is installed.
pub fn settle() {
    let (Ok(e), Ok(me)) = (Env::detect(), std::env::current_exe()) else { return };
    let (installed, to) = (!install::receipt(&e).components.is_empty(), home(&e));
    // Version numbers restarted at 1.0.0 at launch; the old mark (".version", up to 1.1.7) would make every launch
    // release look older than the copy, so the copy would never be replaced. A new name leaves the old mark unread.
    let mark = to.with_extension("release");
    let kept = std::fs::read_to_string(&mark).unwrap_or_default();
    let mine = env!("CARGO_PKG_VERSION");
    if !installed || (to.is_file() && (kept == mine || renew::is_newer(&kept, mine))) {
        return;
    }
    if me != to {
        let part = to.with_extension("part");
        if std::fs::copy(&me, &part).and_then(|_| std::fs::rename(&part, &to)).is_err() {
            let _ = std::fs::remove_file(part);
            return;
        }
    }
    let _ = std::fs::write(mark, mine);
}

/// The version to tell about: newer than what is installed, and not told about before.
pub fn due() -> Option<String> {
    let e = Env::detect().ok()?;
    if e.sim_running() || install::receipt(&e).components.is_empty() {
        return None;
    }
    let o = Origin::detect();
    let ix = o.index().ok()?;
    let new = renew::check(&o, env!("CARGO_PKG_VERSION")).is_some() || install::status(&e, &ix).iter().any(|s| s.state == "outdated");
    let told = e.state.join("told.txt");
    if !new || std::fs::read_to_string(&told).is_ok_and(|t| t == ix.version) {
        return None;
    }
    let _ = std::fs::write(told, &ix.version);
    Some(ix.version)
}

/// Lays the window over the work area, cut down to the corner.
pub fn place(w: &WebviewWindow, version: String) -> tauri::Result<()> {
    let m = w.primary_monitor()?.ok_or(tauri::Error::WindowNotFound)?;
    let (a, k) = (*m.work_area(), m.scale_factor());
    let (aw, ah) = (a.size.width as f64 / k, a.size.height as f64 / k);
    let (w0, h0) = (1280f64.min(aw), 800f64.min(ah));
    let c = Corner {
        version,
        slab: Rect { x: aw - SLAB.0 - GAP, y: ah - SLAB.1 - GAP, w: SLAB.0, h: SLAB.1 },
        app: Rect { x: ((aw - w0) / 2.0).round(), y: ((ah - h0) / 2.0).round(), w: w0, h: h0 },
    };
    w.set_position(PhysicalPosition::new(a.position.x, a.position.y))?;
    w.set_size(PhysicalSize::new(a.size.width, a.size.height))?;
    unsafe {
        // up to the screen's edge, so the slab can slide in from there
        let r = CreateRectRgn((c.slab.x * k) as i32, (c.slab.y * k) as i32, a.size.width as i32, ((c.slab.y + c.slab.h) * k).ceil() as i32);
        SetWindowRgn(w.hwnd()?.0 as _, r, 1);
    }
    *w.state::<Held>().0.lock().unwrap() = Some(c);
    Ok(())
}

#[tauri::command]
pub fn corner(held: State<Held>) -> Option<Corner> {
    held.0.lock().unwrap().clone()
}

#[tauri::command]
pub fn corner_show(w: WebviewWindow) -> Result<(), String> {
    w.show().map_err(|e| e.to_string())
}

/// Pressed: the whole desktop is room for the slab to grow in.
#[tauri::command]
pub fn corner_open(w: WebviewWindow) -> Result<(), String> {
    unsafe { SetWindowRgn(w.hwnd().map_err(|e| e.to_string())?.0 as _, std::ptr::null_mut(), 1) };
    w.set_skip_taskbar(false).and_then(|_| w.set_focus()).map_err(|e| e.to_string())
}

/// Grown: from here only the slab's place is window, so the page can turn black all over without the desktop showing it.
#[tauri::command]
pub fn corner_fill(w: WebviewWindow, held: State<Held>) -> Result<(), String> {
    let a = held.0.lock().unwrap().as_ref().ok_or("not a notification")?.app;
    let (k, h) = (w.scale_factor().map_err(|e| e.to_string())?, w.hwnd().map_err(|e| e.to_string())?);
    let px = |v: f64| (v * k).round() as i32;
    unsafe { SetWindowRgn(h.0 as _, CreateRectRgn(px(a.x), px(a.y), px(a.x) + px(a.w), px(a.y) + px(a.h)), 1) };
    Ok(())
}

/// Then the window closes around it and is an ordinary one from here on.
#[tauri::command]
pub fn corner_done(w: WebviewWindow, held: State<Held>) -> Result<(), String> {
    let c = held.0.lock().unwrap().take().ok_or("not a notification")?;
    (|| -> tauri::Result<()> {
        let (k, p) = (w.scale_factor()?, w.outer_position()?);
        let px = |v: f64| (v * k).round();
        w.set_always_on_top(false)?;
        // first what changes the frame, then the size
        w.set_resizable(true)?;
        w.set_shadow(true)?;
        // Windows counts an unseen border as part of the window: what is seen goes where the slab was. One step, so no frame
        // shows the window half way.
        let (o, i, os, is) = (w.outer_position()?, w.inner_position()?, w.outer_size()?, w.inner_size()?);
        let (x, y) = (p.x + px(c.app.x) as i32 - (i.x - o.x), p.y + px(c.app.y) as i32 - (i.y - o.y));
        let (cx, cy) = (px(c.app.w) as i32 + (os.width - is.width) as i32, px(c.app.h) as i32 + (os.height - is.height) as i32);
        let h = w.hwnd()?.0 as _;
        unsafe {
            SetWindowPos(h, std::ptr::null_mut(), x, y, cx, cy, SWP_NOZORDER | SWP_NOACTIVATE);
            SetWindowRgn(h, std::ptr::null_mut(), 1);
        }
        w.set_min_size(Some(LogicalSize::new(900.0, 640.0)))
    })()
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn corner_close(app: AppHandle) {
    app.exit(0)
}
