//! Real Windows master endpoint volume control so the volume slider works
//! for Spotify, browsers, and any external media session — not just the
//! built-in YouTube Music player.

#[cfg(windows)]
mod inner {
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_APARTMENTTHREADED,
    };

    struct ComGuard(bool);
    impl Drop for ComGuard {
        fn drop(&mut self) {
            if self.0 {
                // SAFETY: paired with successful CoInitializeEx on the same thread.
                unsafe { CoUninitialize() };
            }
        }
    }

    fn endpoint() -> Result<(ComGuard, IAudioEndpointVolume), String> {
        // SAFETY: initializing COM for this call and releasing only if this call initialized it.
        unsafe {
            let initialized = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
            let guard = ComGuard(initialized);
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(|e| e.to_string())?;
            let device = enumerator
                .GetDefaultAudioEndpoint(eRender, eConsole)
                .map_err(|e| e.to_string())?;
            let vol: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None).map_err(|e| e.to_string())?;
            Ok((guard, vol))
        }
    }

    pub fn get_volume() -> Result<f32, String> {
        let (_g, vol) = endpoint()?;
        // SAFETY: valid live COM interface pointer.
        unsafe { vol.GetMasterVolumeLevelScalar().map_err(|e| e.to_string()) }
    }

    pub fn set_volume(level: f32) -> Result<(), String> {
        let clamped = level.clamp(0.0, 1.0);
        let (_g, vol) = endpoint()?;
        // SAFETY: valid live COM interface pointer, null event context GUID.
        unsafe {
            vol.SetMasterVolumeLevelScalar(clamped, std::ptr::null())
                .map_err(|e| e.to_string())
        }
    }
}

#[cfg(not(windows))]
mod inner {
    pub fn get_volume() -> Result<f32, String> {
        Ok(0.85)
    }

    pub fn set_volume(_level: f32) -> Result<(), String> {
        Ok(())
    }
}

pub fn get_volume() -> Result<f32, String> {
    inner::get_volume()
}

pub fn set_volume(level: f32) -> Result<(), String> {
    inner::set_volume(level)
}
