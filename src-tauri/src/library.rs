//! Local library: liked songs and custom playlists stored atomically as JSON
//! in `%APPDATA%\app.lyricbar.desktop\library.json`. Works without any account.

use std::collections::HashSet;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use serde::{Deserialize, Serialize};

use crate::yt::{self, Song};

const MAX_NAME: usize = 60;

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Playlist {
    pub id: u32,
    pub name: String,
    pub songs: Vec<Song>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct LibraryData {
    pub liked: Vec<Song>,
    pub playlists: Vec<Playlist>,
    #[serde(skip)]
    last_id: u32,
}

pub struct LibraryStore {
    file: PathBuf,
    data: Mutex<LibraryData>,
}

impl LibraryStore {
    pub fn open(dir: &Path) -> Self {
        let file = dir.join("library.json");
        let mut data = match std::fs::read(&file) {
            Ok(bytes) => {
                let bytes = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&bytes);
                serde_json::from_slice::<LibraryData>(bytes).unwrap_or_else(|e| {
                    log::warn!("library damaged, starting fresh: {e}");
                    let _ = std::fs::rename(&file, dir.join("library.damaged.json"));
                    LibraryData::default()
                })
            }
            Err(e) if e.kind() == ErrorKind::NotFound => LibraryData::default(),
            Err(e) => {
                log::warn!("library unreadable: {e}");
                LibraryData::default()
            }
        };
        let mut max_id = 0u32;
        for (i, p) in data.playlists.iter_mut().enumerate() {
            if p.id == 0 {
                p.id = i as u32 + 1;
            }
            max_id = max_id.max(p.id);
        }
        data.last_id = max_id;
        Self { file, data: Mutex::new(data) }
    }

    #[cfg(test)]
    pub fn temp(path: &Path) -> Self {
        Self::open(path)
    }

    pub fn snapshot(&self) -> LibraryData {
        self.data.lock().unwrap_or_else(PoisonError::into_inner).clone()
    }

    #[cfg(test)]
    pub fn is_liked(&self, id: &str) -> bool {
        self.data
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .liked
            .iter()
            .any(|s| s.id == id)
    }

    pub fn toggle_like(&self, song: Song) -> (bool, LibraryData) {
        let mut d = self.data.lock().unwrap_or_else(PoisonError::into_inner);
        let liked = if let Some(pos) = d.liked.iter().position(|s| s.id == song.id) {
            d.liked.remove(pos);
            false
        } else {
            d.liked.insert(0, song);
            true
        };
        let snap = d.clone();
        drop(d);
        self.persist(&snap);
        (liked, snap)
    }

    pub fn create_playlist(&self, name: &str) -> Result<LibraryData, String> {
        let trimmed = clean_name(name)?;
        let mut d = self.data.lock().unwrap_or_else(PoisonError::into_inner);
        d.last_id += 1;
        let id = d.last_id;
        d.playlists.push(Playlist { id, name: trimmed, songs: vec![] });
        let snap = d.clone();
        drop(d);
        self.persist(&snap);
        Ok(snap)
    }

    pub fn rename_playlist(&self, id: u32, name: &str) -> Result<LibraryData, String> {
        let trimmed = clean_name(name)?;
        let mut d = self.data.lock().unwrap_or_else(PoisonError::into_inner);
        let p = d.playlists.iter_mut().find(|p| p.id == id).ok_or("Playlist not found.")?;
        p.name = trimmed;
        let snap = d.clone();
        drop(d);
        self.persist(&snap);
        Ok(snap)
    }

    pub fn delete_playlist(&self, id: u32) -> LibraryData {
        let mut d = self.data.lock().unwrap_or_else(PoisonError::into_inner);
        d.playlists.retain(|p| p.id != id);
        let snap = d.clone();
        drop(d);
        self.persist(&snap);
        snap
    }

    pub fn add_to_playlist(&self, id: u32, song: Song) -> Result<LibraryData, String> {
        let mut d = self.data.lock().unwrap_or_else(PoisonError::into_inner);
        let p = d.playlists.iter_mut().find(|p| p.id == id).ok_or("Playlist not found.")?;
        if !p.songs.iter().any(|s| s.id == song.id) {
            p.songs.push(song);
        }
        let snap = d.clone();
        drop(d);
        self.persist(&snap);
        Ok(snap)
    }

    pub fn remove_from_playlist(&self, id: u32, song_id: &str) -> LibraryData {
        let mut d = self.data.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(p) = d.playlists.iter_mut().find(|p| p.id == id) {
            p.songs.retain(|s| s.id != song_id);
        }
        let snap = d.clone();
        drop(d);
        self.persist(&snap);
        snap
    }

    pub fn export_json(&self) -> Result<String, String> {
        let snap = self.snapshot();
        serde_json::to_string_pretty(&snap).map_err(|e| e.to_string())
    }

    /// Merges missing liked songs and playlists without deleting anything existing.
    pub fn import_json(&self, raw: &str) -> Result<(usize, LibraryData), String> {
        let raw = raw.strip_prefix('\u{feff}').unwrap_or(raw);
        let incoming: LibraryData = serde_json::from_str(raw).map_err(|_| "Not a valid LyricBar library file.".to_string())?;
        let mut d = self.data.lock().unwrap_or_else(PoisonError::into_inner);
        let mut added = 0usize;

        let mut have_liked: HashSet<String> = d.liked.iter().map(|s| s.id.clone()).collect();
        for mut s in incoming.liked {
            if !s.id.is_empty() && !s.title.is_empty() {
                if !s.thumb.is_empty() && !yt::is_cover(&s.thumb) {
                    s.thumb.clear();
                }
                if have_liked.insert(s.id.clone()) {
                    d.liked.push(s);
                    added += 1;
                }
            }
        }

        for pl in incoming.playlists {
            let name = match clean_name(&pl.name) {
                Ok(n) => n,
                Err(_) => continue,
            };
            let valid_songs: Vec<Song> = pl
                .songs
                .into_iter()
                .filter(|s| !s.id.is_empty() && !s.title.is_empty())
                .map(|mut s| {
                    if !s.thumb.is_empty() && !yt::is_cover(&s.thumb) {
                        s.thumb.clear();
                    }
                    s
                })
                .collect();
            if let Some(existing) = d.playlists.iter_mut().find(|p| p.name.eq_ignore_ascii_case(&name)) {
                let mut have: HashSet<String> = existing.songs.iter().map(|s| s.id.clone()).collect();
                for s in valid_songs {
                    if have.insert(s.id.clone()) {
                        existing.songs.push(s);
                        added += 1;
                    }
                }
            } else {
                d.last_id += 1;
                let id = d.last_id;
                added += valid_songs.len();
                d.playlists.push(Playlist { id, name, songs: valid_songs });
            }
        }

        let snap = d.clone();
        drop(d);
        self.persist(&snap);
        Ok((added, snap))
    }

    fn persist(&self, data: &LibraryData) {
        let Ok(bytes) = serde_json::to_vec_pretty(data) else { return };
        if let Some(parent) = self.file.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let tmp = self.file.with_extension("new");
        if let Ok(mut f) = std::fs::File::create(&tmp) {
            if f.write_all(&bytes).is_ok() && f.sync_all().is_ok() {
                drop(f);
                let _ = std::fs::rename(tmp, &self.file);
            }
        }
    }
}

fn clean_name(name: &str) -> Result<String, String> {
    let t = name.trim();
    if t.is_empty() {
        return Err("Please enter a playlist name.".to_string());
    }
    Ok(t.chars().take(MAX_NAME).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn song(id: &str) -> Song {
        Song { id: id.into(), title: id.into(), artist: "A".into(), secs: 120, ..Default::default() }
    }

    #[test]
    fn likes_playlists_and_round_trip() {
        let dir = std::env::temp_dir().join(format!("lyricbar-lib-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = LibraryStore::temp(&dir);
        let (liked, _) = store.toggle_like(song("track1"));
        assert!(liked);
        assert!(store.is_liked("track1"));
        let d = store.create_playlist("Chill").unwrap();
        let pid = d.playlists[0].id;
        store.add_to_playlist(pid, song("track2")).unwrap();
        let exported = store.export_json().unwrap();
        let store2 = LibraryStore::temp(&dir.join("import"));
        let (added, imported) = store2.import_json(&exported).unwrap();
        assert_eq!(added, 2);
        assert_eq!(imported.liked.len(), 1);
        assert_eq!(imported.playlists[0].name, "Chill");
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_dir_all(dir.join("import"));
    }
}
