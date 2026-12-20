//! The simulator's startup list (exe.xml): one entry starts the MAX 9 tablet. Edited as text so every other add-on's
//! entry, its formatting and its encoding stay byte for byte as they were.
use crate::ADDON_NAME;
use anyhow::{bail, Context, Result};
use std::path::Path;

/// The start of a new list, as the simulator writes it.
const HEAD: &[u8] = b"<?xml version=\"1.0\" encoding=\"utf-8\"?>\r\n<SimBase.Document Type=\"Launch\" version=\"1,0\">\r\n    <Descr>Launch</Descr>\r\n    <Filename>EXE.xml</Filename>\r\n    <Disabled>False</Disabled>\r\n    <Launch.ManualLoad>False</Launch.ManualLoad>\r\n";
/// What this installer wrote there up to 1.1.0: the start of another kind of file. Put right when found.
const OLD_HEAD: &[u8] = b"<?xml version=\"1.0\" encoding=\"utf-8\"?>\r\n<SimBase.Document Type=\"SimConnect\" version=\"1,0\">\r\n    <Descr>SimConnect</Descr>\r\n    <Filename>SimConnect.xml</Filename>\r\n    <Disabled>False</Disabled>\r\n    <Launch.ManualLoad>False</Launch.ManualLoad>\r\n";

fn find(h: &[u8], n: &[u8], from: usize) -> Option<usize> {
    if from >= h.len() {
        return None;
    }
    h[from..].windows(n.len()).position(|w| w.eq_ignore_ascii_case(n)).map(|i| i + from)
}

/// Byte range of our <Launch.Addon> block including its indentation and line break.
fn our_block(d: &[u8]) -> Option<(usize, usize)> {
    let mut at = 0;
    while let Some(s) = find(d, b"<Launch.Addon>", at) {
        let e = find(d, b"</Launch.Addon>", s)? + b"</Launch.Addon>".len();
        let name = format!("<Name>{ADDON_NAME}</Name>");
        if find(&d[..e], name.as_bytes(), s).is_some() {
            let mut s0 = s;
            while s0 > 0 && matches!(d[s0 - 1], b' ' | b'\t') {
                s0 -= 1;
            }
            let mut e0 = e;
            if d.get(e0) == Some(&b'\r') { e0 += 1 }
            if d.get(e0) == Some(&b'\n') { e0 += 1 }
            return Some((s0, e0));
        }
        at = e;
    }
    None
}

pub fn without_ours(d: &[u8]) -> Vec<u8> {
    let mut v = d.to_vec();
    while let Some((s, e)) = our_block(&v) {
        v.drain(s..e);
    }
    v
}

pub fn with_ours(d: &[u8], exe: &str) -> Result<Vec<u8>> {
    let esc = exe.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    let block = format!("    <Launch.Addon>\r\n        <Name>{ADDON_NAME}</Name>\r\n        <Disabled>False</Disabled>\r\n        <Path>{esc}</Path>\r\n    </Launch.Addon>\r\n");
    if d.iter().all(u8::is_ascii_whitespace) {
        return Ok([HEAD, block.as_bytes(), b"</SimBase.Document>\r\n"].concat());
    }
    let latin = find(&d[..d.len().min(200)], b"windows-1252", 0).is_some();
    let bytes = if latin {
        let mut b = Vec::new();
        for ch in block.chars() {
            if ch as u32 > 255 { bail!("The Community folder path has characters that exe.xml can't hold ({ch}).") }
            b.push(ch as u32 as u8);
        }
        b
    } else { block.into_bytes() };
    if d.starts_with(&[0xff, 0xfe]) || d.starts_with(&[0xfe, 0xff]) {
        bail!("exe.xml is saved as UTF-16, which this installer doesn't edit.");
    }
    let mut v = without_ours(d);
    if v.starts_with(OLD_HEAD) {
        v.splice(..OLD_HEAD.len(), HEAD.iter().copied());
    }
    let Some(mut at) = find(&v, b"</SimBase.Document>", 0) else { bail!("exe.xml isn't a valid startup list (no closing SimBase.Document).") };
    while at > 0 && matches!(v[at - 1], b' ' | b'\t') { at -= 1 }
    if at > 0 && v[at - 1] != b'\n' {
        v.splice(at..at, *b"\r\n");
        at += 2;
    }
    v.splice(at..at, bytes);
    Ok(v)
}

fn write(p: &Path, old: &[u8], new: &[u8]) -> Result<()> {
    if old == new { return Ok(()) }
    if let Some(d) = p.parent() { std::fs::create_dir_all(d)? }
    if !old.is_empty() {
        let b = p.with_extension("xml.before-max9");
        if !b.exists() { std::fs::write(&b, old).context("Couldn't back up exe.xml")? }
    }
    let t = p.with_extension("xml.max9tmp");
    std::fs::write(&t, new)?;
    std::fs::rename(&t, p).context("Couldn't update exe.xml")
}

pub fn add(p: &Path, exe: &str) -> Result<()> {
    let old = std::fs::read(p).unwrap_or_default();
    write(p, &old, &with_ours(&old, exe)?)
}

pub fn remove(p: &Path) -> Result<()> {
    let Ok(old) = std::fs::read(p) else { return Ok(()) };
    write(p, &old, &without_ours(&old))
}

#[cfg(test)]
mod tests {
    use super::*;
    const X: &[u8] = b"<?xml version=\"1.0\" encoding=\"windows-1252\"?>\r\n<SimBase.Document Type=\"SimConnect\" version=\"1,0\">\r\n  <Launch.Addon>\r\n    <Name>Caf\xe9</Name>\r\n    <Path>C:\\x.exe</Path>\r\n  </Launch.Addon>\r\n</SimBase.Document>\r\n";

    #[test]
    fn add_then_remove_restores_every_byte() {
        let a = with_ours(X, r"D:\Sim & mods\Community\iFly-EFB.exe").unwrap();
        assert!(find(&a, b"Sim &amp; mods", 0).is_some());
        assert!(find(&a, b"Caf\xe9", 0).is_some());
        assert_eq!(with_ours(&a, r"D:\Sim & mods\Community\iFly-EFB.exe").unwrap(), a, "adding twice changes nothing");
        assert_eq!(without_ours(&a), X);
    }

    #[test]
    fn creates_a_list_and_refuses_a_broken_one() {
        let n = with_ours(b"", "C:\\a.exe").unwrap();
        assert!(find(&n, b"</SimBase.Document>", 0).is_some());
        assert!(n.starts_with(HEAD));
        let before = [OLD_HEAD, &n[HEAD.len()..]].concat();
        assert_eq!(with_ours(&before, "C:\\a.exe").unwrap(), n, "a list started by 1.1.0 is put right");
        assert!(with_ours(b"<oops>", "C:\\a.exe").is_err());
    }
}
