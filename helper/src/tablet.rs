//! MAX 8 Renewed: iFly's own MAX 8 tablet with our app in it. iFly's program is not changed: the cockpit asks this helper
//! for the pages (127.0.0.1 only), it gets them from iFly's tablet and adds our script, the app's icon and Use GSX.
//! Everything else, and anything that doesn't look as expected, passes through as it is.
use std::io::{Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::time::Duration;

pub const PORTS: (u16, u16) = (8084, 8086); // iFly's, ours
/// The cockpit asks for this to know that the helper is here.
const HELLO: &str = "/max8-renewed";
/// iFly's start animation; one the pilot has picked instead stays.
const START: &str = "/boot-gif/begin.gif";
pub type Note = std::sync::Arc<dyn Fn(&str) + Send + Sync>;

fn script() -> String {
    let parts = [include_str!("../../tools/efb_gsx/m9_gsx.js"), include_str!("../../tools/efb_gsx/m9_options.js"), include_str!("../../tools/efb_gsx/m9_gsx_page.js")];
    let ours = parts.join("\n").replace("MAX 9 Options", "737 MAX 8").replace("MAX 9", "MAX 8");
    format!("\n/* MAX 8 Renewed */\ntry {{\n{ours}\n}} catch (e) {{ if (window.console) console.error('MAX 8 Renewed off:', e); }}\n")
}

fn icon() -> String {
    const A: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::from("data:image/png;base64,");
    for c in include_bytes!("../../tools/efb_gsx/icon8.png").chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        for i in 0..4 {
            s.push(if i <= c.len() { A[(n >> (18 - 6 * i) & 63) as usize] as char } else { '=' });
        }
    }
    s
}

/// The files we add to.
fn ours(path: &str) -> bool {
    let p = path.split('?').next().unwrap_or("").to_lowercase();
    p == "/" || p.ends_with("/global-scripts.min.js") || p.ends_with("/global-scripts.js") || p.ends_with("/balance.min.js") || p.ends_with("/balance.js")
}

fn add(path: &str, text: &str) -> Option<String> {
    let p = path.split('?').next().unwrap_or("").to_lowercase();
    if p.contains("global-scripts") {
        return Some(script() + text);
    }
    // iFly's own text has to be there exactly once
    let after = |text: &str, mark: &str, then: &str, new: &str| {
        let (a, rest) = text.split_once(mark)?;
        let at = rest.find(then)? + then.len();
        (!rest.contains(mark)).then(|| format!("{a}{mark}{}{new}{}", &rest[..at], &rest[at..]))
    };
    if p.contains("balance") {
        return after(text, "Fast time (x mins)", "</div>", "<div class=\"read-from-modal-item\" data-action=\"gsx\" data-gsx=\"1\">Use GSX</div>");
    }
    let t = tap(text);
    let text = t.as_deref().unwrap_or(text);
    after(text, "<span class=\"app-name\">Cabin Voice</span>", "</div>", &format!("<div class=\"app-icon\" data-module=\"max9options\"><img src=\"{}\" alt=\"737 MAX 8\"><span class=\"app-name\">737 MAX 8</span></div>", icon()))
}

/// "Tap to open": the start animation waits for a tap, as on the MAX 9. None if iFly's page isn't the one we know.
fn tap(page: &str) -> Option<String> {
    let mut t = page.replace("\r\n", "\n");
    // from the start of `a` up to the end of the first `b` after it
    let mut swap = |a: &str, b: &str, new: &str| {
        let i = t.find(a).filter(|&i| !t[i + a.len()..].contains(a))?;
        let end = i + a.len() + if b.is_empty() { 0 } else { t[i + a.len()..].find(b)? + b.len() };
        t.replace_range(i..end, new);
        Some(())
    };
    swap("          startBootGifPreloadForFile(readBootGifFromStorage());\n          fetchBootWallpaperSettings();\n", "", "          fetchBootWallpaperSettings();\n")?;
    swap("          var preloadImg = window.__efbBootGifPreload", "          window.__efbBootSplash.startedAt = Date.now();\n", "")?;
    swap("          splash.addEventListener('click', finishBootSplash);\n", "", "")?;
    swap("          window.__efbBootSplash.active = true;\n          if (img.complete", "setSplashFallbackTimer(getBootGifLoadTimeoutMs());\n          }\n", &include_str!("../../tools/efb_gsx/tap.js").replace("\r\n", "\n"))?;
    swap("            setTimeout(tryRevealPage, 16);", "", "            setTimeout(tryRevealPage, window.__efbBootSplash.ended ? 16 : 250);")?;
    Some(t)
}

/// Reads up to the empty line. Returns the head and what came after it.
fn head(s: &mut TcpStream) -> std::io::Result<(String, Vec<u8>)> {
    let (mut b, mut t) = (vec![], [0; 4096]);
    loop {
        if let Some(i) = b.windows(4).position(|w| w == b"\r\n\r\n") {
            let rest = b.split_off(i + 4);
            return Ok((b.iter().map(|&c| c as char).collect(), rest));
        }
        let n = s.read(&mut t)?;
        if n == 0 || b.len() > 1 << 16 {
            return Err(std::io::ErrorKind::UnexpectedEof.into());
        }
        b.extend_from_slice(&t[..n]);
    }
}

fn bytes(s: &str) -> Vec<u8> {
    s.chars().map(|c| c as u8).collect() // made from single bytes in `head`
}

fn value<'a>(head: &'a str, name: &str) -> Option<&'a str> {
    head.lines().skip(1).find_map(|l| l.split_once(':').filter(|(n, _)| n.trim().eq_ignore_ascii_case(name)).map(|(_, v)| v.trim()))
}

fn without(head: &str, names: &[&str]) -> String {
    head.trim_end().split("\r\n").filter(|l| !l.split_once(':').is_some_and(|(n, _)| names.iter().any(|x| n.trim().eq_ignore_ascii_case(x)))).collect::<Vec<_>>().join("\r\n")
}

fn both_ways(a: TcpStream, b: TcpStream) {
    let (Ok(mut a2), Ok(mut b2)) = (a.try_clone(), b.try_clone()) else { return };
    let up = std::thread::spawn(move || {
        let _ = std::io::copy(&mut a2, &mut b2);
        let _ = b2.shutdown(Shutdown::Write);
    });
    let (mut a, mut b) = (a, b);
    let _ = std::io::copy(&mut b, &mut a);
    let _ = a.shutdown(Shutdown::Both);
    let _ = b.shutdown(Shutdown::Both);
    let _ = up.join();
}

fn serve(mut c: TcpStream, theirs: u16, note: &Note) -> std::io::Result<()> {
    c.set_read_timeout(Some(Duration::from_secs(20)))?;
    let (h, rest) = head(&mut c)?;
    c.set_read_timeout(None)?;
    let mut first = h.split(' ');
    let (verb, path) = (first.next().unwrap_or(""), first.next().unwrap_or("").to_string());
    if path == HELLO {
        note("the cockpit asked for the MAX 8 tablet");
        return c.write_all(b"HTTP/1.1 200 OK\r\nAccess-Control-Allow-Origin: *\r\nCache-Control: no-store\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok");
    }
    if verb == "GET" && path.split('?').next().unwrap_or("").eq_ignore_ascii_case(START) {
        let gif = include_bytes!("../../tools/boot/max8.gif");
        c.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: image/gif\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", gif.len()).as_bytes())?;
        return c.write_all(gif);
    }
    let Ok(mut u) = TcpStream::connect(("127.0.0.1", theirs)) else {
        return c.write_all(b"HTTP/1.1 502 Bad Gateway\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
    };
    if value(&h, "upgrade").is_some() {
        u.write_all(&bytes(&h))?;
        u.write_all(&rest)?;
        both_ways(c, u);
        return Ok(());
    }
    // one question per connection, so nothing after the first is missed
    let change = verb == "GET" && ours(&path);
    let drop: &[&str] = if change { &["connection", "accept-encoding", "if-none-match", "if-modified-since", "range"] } else { &["connection"] };
    u.write_all(&bytes(&(without(&h, drop) + "\r\nConnection: close\r\n\r\n")))?;
    u.write_all(&rest)?;
    if !change {
        both_ways(c, u);
        return Ok(());
    }
    let (h, mut body) = head(&mut u)?;
    match value(&h, "content-length").and_then(|n| n.parse::<usize>().ok()) {
        Some(n) => {
            let have = body.len();
            body.resize(n.max(have), 0);
            u.read_exact(&mut body[have..])?;
        }
        None => {
            u.read_to_end(&mut body)?;
        }
    }
    let plain = h.split(' ').nth(1) == Some("200") && value(&h, "transfer-encoding").is_none() && value(&h, "content-encoding").is_none();
    if let Some(t) = plain.then(|| std::str::from_utf8(&body).ok().and_then(|t| add(&path, t))).flatten() {
        note(&format!("MAX 8 tablet: added to {}", path.split('?').next().unwrap_or("")));
        body = t.into_bytes();
        let h = without(&h, &["content-length", "etag", "last-modified", "cache-control", "connection"]);
        c.write_all(&bytes(&format!("{h}\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len())))?;
    } else {
        note(&format!("MAX 8 tablet: nothing added to {}", path.split('?').next().unwrap_or("")));
        c.write_all(&bytes(&h))?;
    }
    c.write_all(&body)
}

/// Runs until this program ends. False if the port is taken.
pub fn open((theirs, mine): (u16, u16), note: Note) -> bool {
    let Ok(l) = TcpListener::bind(("127.0.0.1", mine)) else { return false };
    // the simulator's browser may try "localhost" as ::1 first
    let six = TcpListener::bind(("::1", mine)).ok();
    for l in [Some(l), six].into_iter().flatten() {
        let note = note.clone();
        std::thread::spawn(move || {
            for c in l.incoming().flatten() {
                let note = note.clone();
                std::thread::spawn(move || serve(c, theirs, &note));
            }
        });
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    fn ask(port: u16, q: &str) -> String {
        let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
        s.write_all(q.as_bytes()).unwrap();
        let mut b = vec![];
        s.read_to_end(&mut b).unwrap();
        String::from_utf8(b).unwrap()
    }
    fn quiet() -> Note {
        std::sync::Arc::new(|_| ())
    }
    /// a tablet that answers with `body`, and repeats what it was asked in X-Asked
    fn tablet(body: &'static str) -> u16 {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let p = l.local_addr().unwrap().port();
        std::thread::spawn(move || {
            for mut s in l.incoming().flatten() {
                let (h, rest) = head(&mut s).unwrap();
                let n = value(&h, "content-length").map_or(0, |n| n.parse().unwrap());
                let mut b = rest;
                while b.len() < n {
                    let mut t = [0; 999];
                    let k = s.read(&mut t).unwrap();
                    b.extend_from_slice(&t[..k]);
                }
                let _ = write!(s, "HTTP/1.1 200 OK\r\nX-Asked: {}|{}|{}\r\nContent-Length: {}\r\n\r\n{body}", h.lines().next().unwrap(), value(&h, "connection").unwrap_or("-"), b.len(), body.len());
            }
        });
        p
    }
    fn start(body: &'static str) -> u16 {
        let theirs = tablet(body);
        (20000..60000).step_by(37).find(|p| open((theirs, *p), quiet())).unwrap()
    }
    #[test]
    fn adds_the_script_and_leaves_iflys_after_it() {
        let p = start("var ifly = 'caf\u{e9}';");
        let a = ask(p, "GET /js/global-scripts.min.js?v=2 HTTP/1.1\r\nHost: x\r\nAccept-Encoding: gzip\r\nConnection: keep-alive\r\n\r\n");
        let (h, b) = a.split_once("\r\n\r\n").unwrap();
        assert!(b.contains("window.M9GSX") && b.contains("737 MAX 8") && !b.contains("MAX 9") && b.ends_with("var ifly = 'caf\u{e9}';"));
        assert_eq!(value(h, "content-length").unwrap(), b.len().to_string());
        assert!(h.contains("|close|0"));
    }
    #[test]
    fn everything_else_passes_as_it_is() {
        let p = start("<b>MAX 9</b>");
        assert!(ask(p, "GET /js/other.js HTTP/1.1\r\nHost: x\r\n\r\n").ends_with("\r\n\r\n<b>MAX 9</b>"));
        let big = "x".repeat(300_000);
        let a = ask(p, &format!("POST /api HTTP/1.1\r\nHost: x\r\nContent-Length: {}\r\n\r\n{big}", big.len()));
        assert!(a.contains("POST /api HTTP/1.1|close|300000"), "{}", &a[..200]);
        assert!(ask(p, "GET / HTTP/1.1\r\nHost: x\r\n\r\n").ends_with("\r\n\r\n<b>MAX 9</b>")); // a home page we don't know
    }
    #[test]
    fn home_page_and_load_menu() {
        let i = add("/?efb_instance=efb1", "<div><span class=\"app-name\">Cabin Voice</span>\n </div>\n<p>").unwrap();
        assert!(i.contains("</div><div class=\"app-icon\" data-module=\"max9options\">") && i.ends_with("</span></div>\n<p>"));
        let b = add("/js/Balance/balance.min.js", "`<div data-value1=\"2\">Fast time (x mins)</div>\\n<div>Cancel</div>`").unwrap();
        assert!(b.contains("Fast time (x mins)</div><div class=\"read-from-modal-item\" data-action=\"gsx\"") && b.ends_with("Cancel</div>`"));
    }
    #[test]
    fn tap_to_open_all_or_nothing() {
        let page = "    startBootGifPreloadForFile(readBootGifFromStorage());\r\n          startBootGifPreloadForFile(readBootGifFromStorage());\r\n          fetchBootWallpaperSettings();\r\n          var preloadImg = window.__efbBootGifPreload;\r\n          window.__efbBootSplash.startedAt = Date.now();\r\n          splash.addEventListener('click', finishBootSplash);\r\n          window.__efbBootSplash.active = true;\r\n          if (img.complete) {\r\n            setSplashFallbackTimer(getBootGifLoadTimeoutMs());\r\n          }\r\n            setTimeout(tryRevealPage, 16);\r\nend";
        let t = tap(page).unwrap();
        assert!(t.contains("Tap to open") && !t.contains("preloadImg") && !t.contains("click', finishBootSplash") && t.ends_with("ended ? 16 : 250);\nend"));
        assert!(tap(&page.replace("tryRevealPage, 16", "tryRevealPage, 20")).is_none());
    }
    #[test]
    fn own_start_animation_only_for_iflys_first_one() {
        let p = start("theirs");
        let mut s = TcpStream::connect(("127.0.0.1", p)).unwrap();
        s.write_all(b"GET /boot-gif/begin.gif?t=1 HTTP/1.1\r\nHost: x\r\n\r\n").unwrap();
        let mut b = vec![];
        s.read_to_end(&mut b).unwrap();
        assert!(b.ends_with(include_bytes!("../../tools/boot/max8.gif")));
        assert!(ask(p, "GET /boot-gif/mine.gif HTTP/1.1\r\nHost: x\r\n\r\n").ends_with("theirs"));
    }
    #[test]
    fn says_when_iflys_tablet_is_not_there() {
        let p = (20011..60000).step_by(41).find(|p| open((9, *p), quiet())).unwrap();
        assert!(ask(p, "GET / HTTP/1.1\r\nHost: x\r\n\r\n").starts_with("HTTP/1.1 502"));
        assert!(ask(p, "GET /max8-renewed HTTP/1.1\r\nHost: x\r\n\r\n").ends_with("\r\n\r\nok"));
    }
}
