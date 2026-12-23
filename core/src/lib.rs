//! Builds the 737 MAX 9 conversion out of the iFly 737 MAX 8 already on this PC.
//! Nothing here contains or downloads iFly's files: a release only holds differences and original add-on work,
//! and every file taken from the MAX 8 is checked before use. The MAX 8 folder is only ever read.
pub mod bundle;
pub mod env;
pub mod fetch;
pub mod install;
pub mod names;
pub mod renew;
pub mod renewed;
pub mod startup;

pub const BASE_PKG: &str = "ifly-mod-737max9-stretch";
/// MAX 8 Renewed: our package over iFly's own, which stays as it is.
pub const RENEWED_PKG: &str = "ifly-mod-737max8-renewed";
pub const MAX8_PKG: &str = "ifly-aircraft-737max8";
pub const EFB_DIR: &str = "Data/Tool/EFB";
/// The MAX 9's tablet program. Not called iFly-EFB.exe on purpose: iFly's plugin ends every program of that name before
/// it starts the MAX 8's tablet, and took the MAX 9's down with it.
pub const TABLET: &str = "iFly-MAX9-EFB.exe";
/// Its name up to release 1.1.0.
pub const TABLET_OLD: &str = "iFly-EFB.exe";
pub const ADDON_NAME: &str = "iFly 737 MAX 9 EFB";
/// Our startup entry for iFly's own plugin, made when iFly Manager hasn't.
pub const PLUGIN_NAME: &str = "iFly 737 MAX Plugin";
pub const PLUGIN: &str = "Data/Tool/737MAX_Plugin.exe";
/// The MAX 9's own start animation, in the tablet's Boot folder.
pub const BOOT_GIF: &str = "max9.gif";
/// Our own small program: starts iFly's plugin again after a flight restart, closes the iFly programs with the simulator.
pub const HELPER: &str = "Data/Tool/MAX9-Helper.exe";
pub const HELPER_NAME: &str = "iFly 737 MAX 9 Helper";
pub const DEFAULT_SOURCE: &str =
    "https://github.com/Samgratttt/ifly-737max9-conversion/releases/latest/download";

/// Only folders with these names are ever created, replaced or removed in Community.
pub fn is_our_package(name: &str) -> bool {
    (name == BASE_PKG
        || name == RENEWED_PKG
        || name.starts_with("ifly-mod-737max9-livery-")
        || name == "xhvxuvx-ifly737-lighting-overhaul-2024-max9"
        || name == "z-Ashton-Sweet-iFly737Max8-lights-mod MSFS2024-max9")
        && !name.contains(['/', '\\'])
        && !name.contains("..")
}
