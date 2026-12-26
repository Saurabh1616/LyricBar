//! Stores album art on disk and extracts a small colour palette from it.

use std::path::{Path, PathBuf};

use image::{imageops::FilterType, DynamicImage, GenericImageView, Rgb};
use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::error::AppResult;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Artwork {
    /// Absolute path of the cached image.
    pub path: String,
    /// Up to three hex colours, most characteristic first.
    pub palette: Vec<String>,
}

const MAX_SIDE: u32 = 640;

pub struct ArtworkStore {
    dir: PathBuf,
    /// Last decode, because players re-announce the same image repeatedly.
    last: Option<(String, Artwork)>,
}

impl ArtworkStore {
    pub fn new(dir: PathBuf) -> Self {
        if let Err(e) = std::fs::create_dir_all(&dir) {
            log::warn!("artwork cache unavailable: {e}");
        }
        Self { dir, last: None }
    }

    /// Returns `None` for unreadable images; artwork is never worth an error.
    pub fn store(&mut self, bytes: &[u8], app_id: &str) -> Option<Artwork> {
        if bytes.is_empty() {
            return None;
        }
        let hash: String = Sha256::digest(bytes).iter().take(12).map(|b| format!("{b:02x}")).collect();
        let path = self.dir.join(format!("{hash}.jpg"));
        if let Some((h, art)) = &self.last {
            if *h == hash && path.exists() {
                return Some(art.clone());
            }
        }
        let img = image::load_from_memory(bytes).map_err(|e| log::debug!("artwork decode: {e}")).ok()?;
        let img = if app_id.to_lowercase().contains("spotify") { crop_spotify(img) } else { img };
        let img = if img.width().max(img.height()) > MAX_SIDE {
            img.resize(MAX_SIDE, MAX_SIDE, FilterType::Triangle)
        } else {
            img
        };
        if !path.exists() {
            // JPEG has no alpha channel, so flatten first.
            DynamicImage::ImageRgb8(img.to_rgb8()).save(&path).map_err(|e| log::warn!("artwork save: {e}")).ok()?;
        }
        let art = Artwork { path: path.to_string_lossy().into_owned(), palette: palette(&img) };
        self.last = Some((hash, art.clone()));
        Some(art)
    }
}

pub fn cache_size(dir: &Path) -> u64 {
    std::fs::read_dir(dir)
        .map(|d| d.flatten().filter_map(|e| e.metadata().ok()).map(|m| m.len()).sum())
        .unwrap_or(0)
}

/// Deletes cached images, except those in `keep`.
pub fn clear(dir: &Path, keep: &[String]) -> AppResult<()> {
    for entry in std::fs::read_dir(dir)?.flatten() {
        let p = entry.path();
        if !keep.iter().any(|k| Path::new(k) == p) {
            std::fs::remove_file(p)?;
        }
    }
    Ok(())
}

/// Spotify Desktop can publish a 300x300 canvas with the 234px cover at the top
/// and flat side margins. Crop only when those margins really are flat.
fn crop_spotify(img: DynamicImage) -> DynamicImage {
    if img.dimensions() != (300, 300) {
        return img;
    }
    let edge = img.get_pixel(0, 0);
    let flat = (0..300).step_by(10).all(|y| {
        [2, 16, 30, 270, 284, 297].iter().all(|&x| {
            let p = img.get_pixel(x, y);
            p.0.iter().zip(edge.0).all(|(a, b)| a.abs_diff(b) < 6)
        })
    });
    if flat { img.crop_imm(33, 0, 234, 234) } else { img }
}

fn hsl(Rgb([r, g, b]): Rgb<u8>) -> (f32, f32, f32) {
    let (r, g, b) = (r as f32 / 255., g as f32 / 255., b as f32 / 255.);
    let (max, min) = (r.max(g).max(b), r.min(g).min(b));
    let (l, d) = ((max + min) / 2., max - min);
    if d < 1e-4 {
        return (0., 0., l);
    }
    let s = d / (1. - (2. * l - 1.).abs()).max(1e-4);
    let h = if max == r {
        ((g - b) / d).rem_euclid(6.)
    } else if max == g {
        (b - r) / d + 2.
    } else {
        (r - g) / d + 4.
    };
    (h * 60., s, l)
}

/// Groups pixels into coarse colour bins and ranks them by area and vividness,
/// skipping near-duplicates.
pub fn palette(img: &DynamicImage) -> Vec<String> {
    let small = img.resize_exact(48, 48, FilterType::Triangle).to_rgb8();
    let mut bins: std::collections::HashMap<u16, (u32, [u32; 3])> = Default::default();
    for p in small.pixels() {
        let [r, g, b] = p.0;
        let bin = ((r as u16 >> 5) << 6) | ((g as u16 >> 5) << 3) | (b as u16 >> 5);
        let e = bins.entry(bin).or_default();
        e.0 += 1;
        for (sum, c) in e.1.iter_mut().zip([r, g, b]) {
            *sum += c as u32;
        }
    }
    let mut ranked: Vec<(f32, Rgb<u8>)> = bins
        .values()
        .map(|(n, sum)| {
            let c = Rgb([(sum[0] / n) as u8, (sum[1] / n) as u8, (sum[2] / n) as u8]);
            let (_, s, l) = hsl(c);
            let mid = 1. - (l - 0.5).abs() * 1.6;
            ((*n as f32).sqrt() * (0.15 + s * mid.max(0.05)), c)
        })
        .collect();
    ranked.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1 .0.cmp(&b.1 .0)));
    let mut out: Vec<Rgb<u8>> = vec![];
    for (_, c) in ranked {
        let distinct = out.iter().all(|o| o.0.iter().zip(c.0).map(|(a, b)| a.abs_diff(b) as u32).sum::<u32>() > 90);
        if distinct {
            out.push(c);
        }
        if out.len() == 3 {
            break;
        }
    }
    out.iter().map(|Rgb([r, g, b])| format!("#{r:02x}{g:02x}{b:02x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::RgbImage;

    fn split() -> DynamicImage {
        DynamicImage::ImageRgb8(RgbImage::from_fn(100, 100, |x, _| if x < 60 { Rgb([20, 20, 24]) } else { Rgb([220, 60, 40]) }))
    }

    #[test]
    fn vivid_colour_beats_larger_dark_area() {
        // JPEG-style rounding aside, the red wins over the larger dark area.
        assert!(palette(&split())[0].starts_with("#d"), "{:?}", palette(&split()));
    }

    #[test]
    fn stores_once_and_survives_garbage() {
        let dir = std::env::temp_dir().join(format!("lyricbar-art-{}", std::process::id()));
        let mut store = ArtworkStore::new(dir.clone());
        assert!(store.store(b"not an image", "x").is_none());
        assert!(store.store(b"", "x").is_none());
        let mut png = std::io::Cursor::new(vec![]);
        split().write_to(&mut png, image::ImageFormat::Png).unwrap();
        let a = store.store(png.get_ref(), "x").unwrap();
        assert_eq!(store.store(png.get_ref(), "x").unwrap(), a);
        assert!(cache_size(&dir) > 0);
        clear(&dir, std::slice::from_ref(&a.path)).unwrap();
        assert!(Path::new(&a.path).exists());
        clear(&dir, &[]).unwrap();
        assert!(!Path::new(&a.path).exists());
        std::fs::remove_dir_all(dir).ok();
    }

    #[test]
    fn crops_only_letterboxed_spotify_art() {
        let boxed = DynamicImage::ImageRgb8(RgbImage::from_fn(300, 300, |x, y| {
            if (33..267).contains(&x) && y < 234 { Rgb([200, 0, 0]) } else { Rgb([0, 0, 0]) }
        }));
        assert_eq!(crop_spotify(boxed).dimensions(), (234, 234));
        let full = DynamicImage::ImageRgb8(RgbImage::from_fn(300, 300, |x, _| Rgb([(x % 255) as u8, 0, 0])));
        assert_eq!(crop_spotify(full).dimensions(), (300, 300));
    }
}
