//! The simulator's startup list (exe.xml): one entry starts the MAX 9 tablet and one iFly's
//! plugin, which the MAX 9 can't do without. Edited as text so every other add-on's
//! entry, its formatting and its encoding stay byte for byte as they were.
use crate::{ADDON_NAME, HELPER_NAME, PLUGIN_NAME};
use anyhow::{anyhow, bail, Context, Result};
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

/// Byte ranges of the <Launch.Addon> blocks, leaving out those in comments.
fn blocks(d: &[u8]) -> Vec<(usize, usize)> {
    let (mut v, mut at) = (vec![], 0);
    while let Some(s) = find(d, b"<Launch.Addon>", at) {
        if let Some(c) = find(&d[..s], b"<!--", at) {
            match find(d, b"-->", c) {
                Some(e) if e > s => {
                    at = e + 3;
                    continue;
                }
                _ => {}
            }
        }
        let Some(e) = find(d, b"</Launch.Addon>", s) else { break };
        at = e + b"</Launch.Addon>".len();
        v.push((s, at));
    }
    v
}

/// Where the text of <tag> is, between `from` and `to`.
fn value(d: &[u8], tag: &str, from: usize, to: usize) -> Option<(usize, usize)> {
    let s = find(&d[..to], format!("<{tag}>").as_bytes(), from)? + tag.len() + 2;
    Some((s, find(&d[..to], format!("</{tag}>").as_bytes(), s)?))
}

fn is_latin(d: &[u8]) -> bool {
    find(&d[..d.len().min(200)], b"windows-1252", 0).is_some()
}

fn read(d: &[u8], (s, e): (usize, usize)) -> String {
    let t = if is_latin(d) { d[s..e].iter().map(|&b| b as char).collect() } else { String::from_utf8_lossy(&d[s..e]).into_owned() };
    t.trim().trim_matches('"').replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")
}

fn encode(t: &str, latin: bool) -> Result<Vec<u8>> {
    if !latin {
        return Ok(t.as_bytes().to_vec());
    }
    t.chars().map(|c| u8::try_from(c as u32).map_err(|_| anyhow!("The Community folder path has characters that exe.xml can't hold ({c})."))).collect()
}

fn escape(t: &str) -> String {
    t.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

fn named(d: &[u8], b: (usize, usize), name: &str) -> bool {
    value(d, "Name", b.0, b.1).is_some_and(|v| read(d, v) == name)
}

fn is_true(d: &[u8], tag: &str, from: usize, to: usize) -> Option<(usize, usize)> {
    value(d, tag, from, to).filter(|&v| read(d, v).eq_ignore_ascii_case("true"))
}

/// The switches that keep one entry from starting by itself.
fn entry_off(d: &[u8], (s, e): (usize, usize)) -> Option<(usize, usize)> {
    is_true(d, "Disabled", s, e).or_else(|| is_true(d, "ManualLoad", s, e))
}

/// The same for the whole list. They stand before the first entry.
fn list_off(d: &[u8]) -> Option<(usize, usize)> {
    let end = find(d, b"<Launch.Addon>", 0).unwrap_or(d.len());
    is_true(d, "Disabled", 0, end).or_else(|| is_true(d, "Launch.ManualLoad", 0, end))
}

fn without(d: &[u8], name: &str) -> Vec<u8> {
    let mut v = d.to_vec();
    while let Some((mut s, mut e)) = blocks(&v).into_iter().find(|&b| named(&v, b, name)) {
        while s > 0 && matches!(v[s - 1], b' ' | b'\t') {
            s -= 1
        }
        if v.get(e) == Some(&b'\r') {
            e += 1
        }
        if v.get(e) == Some(&b'\n') {
            e += 1
        }
        v.drain(s..e);
    }
    v
}

fn with(d: &[u8], name: &str, exe: &str) -> Result<Vec<u8>> {
    let block = format!("    <Launch.Addon>\r\n        <Name>{name}</Name>\r\n        <Disabled>False</Disabled>\r\n        <Path>{}</Path>\r\n    </Launch.Addon>\r\n", escape(exe));
    if d.iter().all(u8::is_ascii_whitespace) {
        return Ok([HEAD, block.as_bytes(), b"</SimBase.Document>\r\n"].concat());
    }
    if d.starts_with(&[0xff, 0xfe]) || d.starts_with(&[0xfe, 0xff]) {
        bail!("exe.xml is saved as UTF-16, which this installer doesn't edit.");
    }
    let bytes = encode(&block, is_latin(d))?;
    let mut v = without(d, name);
    if v.starts_with(OLD_HEAD) {
        v.splice(..OLD_HEAD.len(), HEAD.iter().copied());
    }
    let Some(mut at) = find(&v, b"</SimBase.Document>", 0) else { bail!("exe.xml isn't a valid startup list (no closing SimBase.Document).") };
    while at > 0 && matches!(v[at - 1], b' ' | b'\t') {
        at -= 1
    }
    if at > 0 && v[at - 1] != b'\n' {
        v.splice(at..at, *b"\r\n");
        at += 2;
    }
    v.splice(at..at, bytes);
    Ok(v)
}

fn file_name(p: &str) -> String {
    p.rsplit(['\\', '/']).next().unwrap_or("").to_lowercase()
}

/// The entries that start this program, whoever made them: the block, and whether the file it names is there.
fn entries(d: &[u8], exe: &str) -> Vec<((usize, usize), bool)> {
    let there = |p: &str| p.replace('/', "\\").eq_ignore_ascii_case(exe) || Path::new(p).is_file();
    blocks(d)
        .into_iter()
        .filter_map(|b| value(d, "Path", b.0, b.1).map(|v| (b, read(d, v))))
        .filter(|(_, p)| file_name(p) == file_name(exe))
        .map(|(b, p)| (b, there(&p)))
        .collect()
}

/// Whether the simulator starts this program by itself.
fn starts(d: &[u8], exe: &str) -> bool {
    !d.starts_with(OLD_HEAD) && list_off(d).is_none() && entries(d, exe).iter().any(|&(b, there)| there && entry_off(d, b).is_none())
}

/// Puts iFly's plugin on the list. An entry that is already there (iFly Manager makes one) is switched on and pointed
/// at the plugin instead of adding a second.
fn with_plugin(d: &[u8], exe: &str) -> Result<Vec<u8>> {
    let mut v = d.to_vec();
    let Some(&(b, there)) = entries(&v, exe).iter().find(|(b, _)| !named(&v, *b, PLUGIN_NAME)) else { return with(d, PLUGIN_NAME, exe) };
    if !there {
        let (s, e) = value(&v, "Path", b.0, b.1).unwrap();
        let t = encode(&escape(exe), is_latin(&v))?;
        v.splice(s..e, t);
    }
    while let Some((s, e)) = blocks(&v).into_iter().find(|x| x.0 == b.0).and_then(|x| entry_off(&v, x)) {
        v.splice(s..e, *b"False");
    }
    Ok(without(&v, PLUGIN_NAME))
}

/// What starts together with the simulator.
#[derive(serde::Serialize, Clone, Copy, Debug, Default, PartialEq)]
pub struct Startup {
    pub plugin: bool,
    pub tablet: bool,
    pub helper: bool,
}

/// `helper`: releases up to 1.1.2 have none.
/// `tablet`: the MAX 9's, which isn't there with only MAX 8 Renewed.
pub fn look(p: &Path, plugin: &str, tablet: Option<&str>, helper: Option<&str>) -> Startup {
    let d = std::fs::read(p).unwrap_or_default();
    Startup { plugin: starts(&d, plugin), tablet: tablet.is_none_or(|t| starts(&d, t)), helper: helper.is_none_or(|h| starts(&d, h)) }
}

/// Makes both programs start with the simulator. `list`: also switch the whole list back on when someone turned it off;
/// only done when asked for, as it starts other add-ons too.
pub fn fix(p: &Path, plugin: &str, tablet: Option<&str>, helper: Option<&str>, list: bool) -> Result<()> {
    let old = std::fs::read(p).unwrap_or_default();
    let own = match tablet {
        Some(t) => with(&old, ADDON_NAME, t)?,
        // an empty list has nothing to take out, and with_plugin starts it
        None => without(&old, ADDON_NAME),
    };
    let mut v = with_plugin(&own, plugin)?;
    v = match helper {
        Some(h) => with(&v, HELPER_NAME, h)?,
        None => without(&v, HELPER_NAME),
    };
    while let Some((s, e)) = list_off(&v).filter(|_| list) {
        v.splice(s..e, *b"False");
    }
    write(p, &old, &v)
}

pub fn remove(p: &Path) -> Result<()> {
    let Ok(old) = std::fs::read(p) else { return Ok(()) };
    write(p, &old, &without(&without(&without(&old, ADDON_NAME), PLUGIN_NAME), HELPER_NAME))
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

#[cfg(test)]
mod tests {
    use super::*;
    const X: &[u8] = b"<?xml version=\"1.0\" encoding=\"windows-1252\"?>\r\n<SimBase.Document Type=\"SimConnect\" version=\"1,0\">\r\n  <Launch.Addon>\r\n    <Name>Caf\xe9</Name>\r\n    <Path>C:\\x.exe</Path>\r\n  </Launch.Addon>\r\n</SimBase.Document>\r\n";

    fn plugin() -> String {
        "D:\\Sim & mods\\Caf\u{e9}\\737MAX_Plugin.exe".into()
    }
    fn list(head: &str, entry: &str) -> Vec<u8> {
        format!("<SimBase.Document>\n{head}  <Launch.Addon>\n{entry}  </Launch.Addon>\n</SimBase.Document>\n").into_bytes()
    }

    #[test]
    fn add_then_remove_restores_every_byte() {
        let exe = r"D:\Sim & mods\Community\iFly-MAX9-EFB.exe";
        let a = with_plugin(&with(X, ADDON_NAME, exe).unwrap(), &plugin()).unwrap();
        assert!(find(&a, b"Sim &amp; mods", 0).is_some() && find(&a, b"Caf\xe9</Name>", 0).is_some() && find(&a, b"Caf\xe9\\737", 0).is_some());
        assert!(starts(&a, exe) && starts(&a, &plugin()) && !starts(X, exe));
        let again = with_plugin(&with(&a, ADDON_NAME, exe).unwrap(), &plugin()).unwrap();
        assert_eq!((again.len(), blocks(&again).len()), (a.len(), 3), "adding twice adds nothing");
        assert_eq!(without(&without(&a, ADDON_NAME), PLUGIN_NAME), X);
    }

    #[test]
    fn creates_a_list_and_refuses_a_broken_one() {
        let n = with(b"", ADDON_NAME, "C:\\a.exe").unwrap();
        assert!(n.starts_with(HEAD) && starts(&n, "C:\\a.exe"));
        let before = [OLD_HEAD, &n[HEAD.len()..]].concat();
        assert!(!starts(&before, "C:\\a.exe"));
        assert_eq!(with(&before, ADDON_NAME, "C:\\a.exe").unwrap(), n, "a list started by 1.1.0 is put right");
        assert!(with(b"<oops>", ADDON_NAME, "C:\\a.exe").is_err());
    }

    #[test]
    fn an_entry_of_iflys_own_is_put_right_instead_of_doubled() {
        let good = list("", &format!("<Name>iFly</Name><Disabled>False</Disabled><Path>{}</Path>", escape(&plugin())));
        assert!(starts(&good, &plugin()));
        assert_eq!(with_plugin(&good, &plugin()).unwrap(), good);
        let both = with(&good, PLUGIN_NAME, &plugin()).unwrap();
        assert_eq!(with_plugin(&both, &plugin()).unwrap(), good, "ours goes once iFly has its own");
        for entry in [
            format!("<Name>iFly</Name><Disabled>TRUE</Disabled><Path>{}</Path>", escape(&plugin())),
            "<Name>iFly</Name><Disabled>True</Disabled><Path>Q:\\gone\\737MAX_Plugin.exe</Path>".into(),
            format!("<Name>iFly</Name><Disabled>False</Disabled><ManualLoad>True</ManualLoad><Path>{}</Path>", escape(&plugin())),
        ] {
            let d = list("", &entry);
            assert!(!starts(&d, &plugin()), "{entry}");
            let f = with_plugin(&d, &plugin()).unwrap();
            assert!(starts(&f, &plugin()) && blocks(&f).len() == 1, "{entry}");
        }
    }

    #[test]
    fn sees_a_list_that_is_off_and_ignores_comments() {
        let e = format!("<Name>iFly</Name><Path>{}</Path>", escape(&plugin()));
        assert!(!starts(&list("<Disabled>True</Disabled>\n", &e), &plugin()));
        assert!(!starts(&list("<Launch.ManualLoad>True</Launch.ManualLoad>\n", &e), &plugin()));
        let c = format!("<SimBase.Document>\n<!-- <Launch.Addon>{e}</Launch.Addon> -->\n</SimBase.Document>\n").into_bytes();
        assert!(!starts(&c, &plugin()) && starts(&with_plugin(&c, &plugin()).unwrap(), &plugin()));
    }
}
