//! The tablet's WorkFolder setting. The tablet adds `work` to it by itself, so a line that already ends in `work` sends
//! SimBrief plans to work\work, where the aircraft never looks. The tablet reads the file again for every plan.
use std::path::Path;
use std::time::SystemTime;

const PKG: &str = r"\ifly-mod-737max9-stretch";

/// The file with that line put right, or None if there is nothing to do. Every other byte stays.
fn righted(d: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(d.len());
    let mut changed = false;
    for line in d.split_inclusive(|&b| b == b'\n') {
        let end = line.iter().rposition(|b| !b.is_ascii_whitespace()).map_or(0, |i| i + 1);
        let low = line[..end].to_ascii_lowercase();
        let key = low.split(|&b| b == b'=').next().unwrap_or_default().trim_ascii();
        let mut keep = low.len();
        if key.ends_with(b"workfolder") {
            loop {
                let t = low[..keep].trim_ascii_end();
                let t = t.strip_suffix(b"\\").or(t.strip_suffix(b"/")).unwrap_or(t);
                let Some(up) = t.strip_suffix(b"\\work").or(t.strip_suffix(b"/work")) else { break };
                keep = up.len();
            }
            let base = String::from_utf8_lossy(&low[..keep]).replace('/', "\\");
            if keep < low.len() && base.trim_end_matches('\\').ends_with(PKG) {
                out.extend_from_slice(&line[..keep]);
                out.extend(line[end..].iter().filter(|b| matches!(b, b'\r' | b'\n')));
                changed = true;
                continue;
            }
        }
        out.extend_from_slice(line);
    }
    changed.then_some(out)
}

#[derive(Default)]
pub struct Folder(Option<SystemTime>);

impl Folder {
    /// Looks at the file when it is new or was written since the last look. Some(worked) if the line was wrong.
    pub fn look(&mut self, cfg: &Path) -> Option<bool> {
        let at = std::fs::metadata(cfg).and_then(|m| m.modified()).ok()?;
        if self.0 == Some(at) {
            return None;
        }
        let new = righted(&std::fs::read(cfg).ok()?);
        let done = new.map(|n| {
            if let Ok(m) = std::fs::metadata(cfg) {
                let mut p = m.permissions();
                if p.readonly() {
                    #[allow(clippy::permissions_set_readonly_false)]
                    p.set_readonly(false);
                    let _ = std::fs::set_permissions(cfg, p);
                }
            }
            std::fs::write(cfg, n).is_ok()
        });
        // a failed write is tried again when the file changes, not every second
        self.0 = std::fs::metadata(cfg).and_then(|m| m.modified()).ok();
        done
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const A: &str = "[Setting]\r\nPackageFolder=D:\\C\\ifly-mod-737max9-stretch\r\nWorkFolder=";
    const Z: &str = "\r\nAutoConnect=1\r\n";
    const W: &str = "C:\\Users\\J\u{e9} work\\WASM\\MSFS2020\\ifly-mod-737max9-stretch";

    fn fix(v: &str) -> Option<String> {
        righted(format!("{A}{v}{Z}").as_bytes()).map(|n| String::from_utf8(n).unwrap())
    }

    #[test]
    fn takes_work_off_the_end() {
        for end in ["\\work", "\\work\\", "\\Work", "/work", "\\work\\work", "\\work  "] {
            assert_eq!(fix(&format!("{W}{end}")), Some(format!("{A}{W}{Z}")), "{end}");
        }
    }

    #[test]
    fn leaves_everything_else() {
        for v in [W, "", "C:\\x\\ifly-aircraft-737max8\\work", "C:\\work", "C:\\x\\ifly-mod-737max9-stretch\\homework"] {
            assert_eq!(fix(v), None, "{v}");
        }
        assert_eq!(righted(b"WorkFolder"), None);
        assert_eq!(righted(b"\xef\xbb\xbfWorkFolder = C:\\ifly-mod-737max9-stretch\\work").unwrap(), b"\xef\xbb\xbfWorkFolder = C:\\ifly-mod-737max9-stretch");
        assert_eq!(righted(b"note=\xff\xfe\nworkfolder=C:\\ifly-mod-737max9-stretch\\work\n").unwrap(), b"note=\xff\xfe\nworkfolder=C:\\ifly-mod-737max9-stretch\n");
    }

    #[test]
    fn writes_once_and_again_after_a_change() {
        let f = std::env::temp_dir().join(format!("max9-folder-{}.ini", std::process::id()));
        let mut x = Folder::default();
        assert_eq!(x.look(&f), None);
        for _ in 0..2 {
            std::fs::write(&f, format!("{A}{W}\\work{Z}")).unwrap();
            let mut p = std::fs::metadata(&f).unwrap().permissions();
            p.set_readonly(true);
            std::fs::set_permissions(&f, p).unwrap();
            assert_eq!(x.look(&f), Some(true));
            assert_eq!(std::fs::read_to_string(&f).unwrap(), format!("{A}{W}{Z}"));
            assert_eq!(x.look(&f), None);
            std::thread::sleep(std::time::Duration::from_millis(30));
        }
        std::fs::remove_file(f).unwrap();
    }
}
