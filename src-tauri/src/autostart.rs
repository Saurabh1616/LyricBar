//! The "start with Windows" entry. Always per user: a shared entry would start
//! LyricBar for everyone on the computer. The uninstaller removes the same name.

#[cfg(windows)]
mod imp {
    use windows_registry::{Result, Type, CURRENT_USER};

    const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
    /// Where Task Manager and Windows Settings keep their on/off switch.
    const APPROVED: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
    const NAME: &str = "LyricBar";
    const APPROVED_ON: [u8; 12] = [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

    pub fn set(enabled: bool) -> Result<()> {
        let run = CURRENT_USER.create(RUN)?;
        if enabled {
            let exe = std::env::current_exe()?;
            run.set_string(NAME, format!("\"{}\"", exe.display()))?;
            CURRENT_USER.create(APPROVED)?.set_bytes(NAME, Type::Bytes, &APPROVED_ON)
        } else if run.get_type(NAME).is_ok() {
            run.remove_value(NAME)
        } else {
            Ok(())
        }
    }

    pub fn is_enabled() -> bool {
        let listed = CURRENT_USER.open(RUN).is_ok_and(|k| k.get_type(NAME).is_ok());
        // An odd first byte means the user switched it off in Windows.
        let blocked = CURRENT_USER.open(APPROVED).and_then(|k| k.get_value(NAME)).is_ok_and(|v| v.first().is_some_and(|b| b & 1 == 1));
        listed && !blocked
    }
}

pub fn set(enabled: bool) {
    #[cfg(windows)]
    if let Err(e) = imp::set(enabled) {
        log::warn!("startup entry: {e}");
    }
    #[cfg(not(windows))]
    log::debug!("startup entry: Windows only ({enabled})");
}

/// `None` where startup entries aren't supported.
pub fn is_enabled() -> Option<bool> {
    #[cfg(windows)]
    return Some(imp::is_enabled());
    #[cfg(not(windows))]
    None
}
