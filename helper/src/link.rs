//! The little of SimConnect this needs, spoken over the simulator's own pipe: ask to be told about flights, and listen.
use std::fs::{File, OpenOptions};
use std::io::{Read, Result, Write};

pub const PIPE: &str = r"\\.\pipe\Microsoft Flight Simulator\SimConnect";
const PROTOCOL: u32 = 5;

#[derive(Debug, Clone, PartialEq)]
pub enum Said {
    Open,
    Quit,
    Started,
    Stopped,
    Flight(String),
    Aircraft(String),
    Other(u32),
}

pub struct Link {
    pipe: File,
    sent: u32,
}

fn text(s: &str, n: usize) -> Vec<u8> {
    let mut v = s.as_bytes().to_vec();
    v.resize(n, 0);
    v
}

pub fn packet(kind: u32, id: u32, body: &[u8]) -> Vec<u8> {
    let mut v = vec![];
    for x in [16 + body.len() as u32, PROTOCOL, 0xf000_0000 | kind, id] {
        v.extend(x.to_le_bytes())
    }
    v.extend(body);
    v
}

fn num(b: &[u8], at: usize) -> u32 {
    b.get(at..at + 4).map_or(0, |x| u32::from_le_bytes(x.try_into().unwrap()))
}

fn name(b: &[u8], at: usize) -> String {
    let b = b.get(at..).unwrap_or_default();
    String::from_utf8_lossy(&b[..b.iter().position(|&c| c == 0).unwrap_or(b.len())]).into_owned()
}

/// `b`: a message without its length and protocol.
pub fn understand(b: &[u8]) -> Said {
    match (num(b, 0), num(b, 8)) {
        (2, _) => Said::Open,
        (3, _) => Said::Quit,
        (4, 1) => Said::Started,
        (4, 2) => Said::Stopped,
        (6, 3) => Said::Flight(name(b, 16)),
        (6, 4) => Said::Aircraft(name(b, 16)),
        // the answer to "which aircraft is loaded?"
        (15, _) => Said::Aircraft(name(b, 16)),
        (k, _) => Said::Other(k),
    }
}

impl Link {
    pub fn open(pipe: &str) -> Result<Link> {
        let mut l = Link { pipe: OpenOptions::new().read(true).write(true).open(pipe)?, sent: 0 };
        let mut b = text("737 MAX 9 helper", 256);
        b.extend([0, 0, 0, 0, 0]);
        b.extend(b"HK\0");
        for x in [11u32, 0, 62651, 3] {
            b.extend(x.to_le_bytes())
        }
        l.send(1, &b)?;
        for (id, event) in [(1u32, "SimStart"), (2, "SimStop"), (3, "FlightLoaded"), (4, "AircraftLoaded")] {
            l.send(0x17, &[&id.to_le_bytes()[..], &text(event, 256)].concat())?
        }
        l.send(0x35, &[&9u32.to_le_bytes()[..], &text("AircraftLoaded", 256)].concat())?;
        Ok(l)
    }

    fn send(&mut self, kind: u32, body: &[u8]) -> Result<()> {
        self.pipe.write_all(&packet(kind, self.sent, body))?;
        self.sent += 1;
        Ok(())
    }

    /// Waits for the next message.
    pub fn next(&mut self) -> Result<Said> {
        let mut h = [0; 4];
        self.pipe.read_exact(&mut h)?;
        let n = u32::from_le_bytes(h) as usize;
        if !(12..1 << 20).contains(&n) {
            return Err(std::io::Error::other("not a SimConnect message"));
        }
        let mut b = vec![0; n - 4];
        self.pipe.read_exact(&mut b)?;
        Ok(understand(&b[4..]))
    }
}
