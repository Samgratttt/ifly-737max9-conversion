# 737 MAX 9 conversion for the iFly 737 MAX 8

Turns the iFly 737 MAX 8 for Microsoft Flight Simulator 2024 into a 737 MAX 9. The installer builds the MAX 9 on your PC from **your own installed copy of the iFly 737 MAX 8**. It can't work without one, and no iFly files are in this repository or its downloads: releases hold only the differences and the original work listed below.

## What changes

- **Longer body:** a 1.68 m section ahead of the wing and a 1.02 m section behind it, inside and out, with 178 seats
- **Flight model:** MAX 9 weights, balance and flap lift, so approach speeds and the flare match the longer jet
- **Moving engines:** they sway on their pylons with bumps and touchdown
- **Lighting:** exterior and cabin lighting fitted to the new length
- **Cockpit:** the flight computer and tablet run as a 737-9, and the speed and altitude knobs push in
- **Eleven liveries** repainted for the longer body

## Install

1. Install the iFly 737 MAX 8 and load it once in the simulator.
2. Close the simulator.
3. Download `737-MAX-9-Installer.exe` from [Releases](../../releases/latest) and open it.
4. Press **Install**, or choose which liveries you want first.

The MAX 9 then appears in the aircraft list as iFly 737-MAX9. Open the installer again to add or remove liveries, update, or remove everything.

You only download the installer once. Each time it opens it looks for a newer release here, updates itself if there is one, and offers new and changed parts. Parts that haven't changed are left alone.

The installer needs Windows 10 or 11 and Flight Simulator 2024 from the Microsoft Store or Steam. The download is about 0.5 GB, and the full set takes about 11 GB on disk. Windows may say the publisher is unknown because the program isn't signed.

## What it does to your PC

- Reads your MAX 8 and checks every file it uses. It never changes that folder.
- Adds its own folders to Community: `ifly-mod-737max9-stretch`, one per livery, and two for lighting.
- Adds one entry to the simulator's `exe.xml` so the MAX 9 tablet starts with the simulator, and keeps a backup beside it.
- Links the MAX 9's work folder to the MAX 8's, so both use the same navigation data.
- **Remove** takes all of that out again.

## Credits

| Part | By |
| --- | --- |
| 737 MAX 8, the base aircraft | iFly, who gave permission for this conversion |
| MAX 9 conversion and installer | Samgratttt |
| Lighting Overhaul | xhvxuvx |
| Exterior lights mod | Ashton Sweet |
| United, Alaska and Icelandair liveries | Jviation |
| Corendon liveries | HA |
| Turkish Airlines liveries | VALEXYO, HUES by horizon |
| Aeromexico livery | iFlysimsoft |
| Copa livery | CloudBrush Liveries |

The light mods and liveries are used with their authors' permission.

This is a fan project for flight simulation. It isn't made or endorsed by Boeing, iFly, Microsoft or any airline.

## Licence

The code in this repository is under the [MIT licence](LICENSE). That doesn't cover the aircraft, the light mods, the liveries or their pictures, in this repository or in its releases. Those belong to iFly and the authors listed above.

## Building it

Needs Rust and the WebView2 runtime that comes with Windows.

```
cargo build --release
python tools/e2e.py mini
```

`core` is the engine, `app` is the window, `tools/make_plan.py` and `max9pack` make a release from finished packages, and `max9cli stamp` adds the installer to it. Open `app/ui/index.html` in a browser to work on the interface with made-up data.
