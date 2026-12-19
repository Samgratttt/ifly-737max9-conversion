//! Builds the 737 MAX 9 conversion out of the iFly 737 MAX 8 already on this PC.
//! Nothing here contains or downloads iFly's files: a release only holds differences and original add-on work,
//! and every file taken from the MAX 8 is checked before use. The MAX 8 folder is only ever read.
pub mod bundle;
pub mod env;
pub mod fetch;
pub mod install;
pub mod renew;
pub mod startup;

pub const BASE_PKG: &str = "ifly-mod-737max9-stretch";
pub const MAX8_PKG: &str = "ifly-aircraft-737max8";
pub const EFB_DIR: &str = "Data/Tool/EFB";
pub const ADDON_NAME: &str = "iFly 737 MAX 9 EFB";
pub const DEFAULT_SOURCE: &str =
    "https://github.com/Samgratttt/ifly-737max9-conversion/releases/latest/download";

/// Only folders with these names are ever created, replaced or removed in Community.
pub fn is_our_package(name: &str) -> bool {
    (name == BASE_PKG
        || name.starts_with("ifly-mod-737max9-livery-")
        || name == "xhvxuvx-ifly737-lighting-overhaul-2024-max9"
        || name == "z-Ashton-Sweet-iFly737Max8-lights-mod MSFS2024-max9")
        && !name.contains(['/', '\\'])
        && !name.contains("..")
}
