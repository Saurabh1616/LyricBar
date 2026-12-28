//! Playback queue: user-added songs come first, then the active playlist/album,
//! then similar radio songs. Supports shuffle and repeat off / all / one.

use std::collections::hash_map::RandomState;
use std::hash::BuildHasher;

use serde::{Deserialize, Serialize};

use crate::yt::Song;

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Why {
    Added,
    Playlist,
    Similar,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Repeat {
    #[default]
    Off,
    All,
    One,
}

impl Repeat {
    pub fn cycle(self) -> Self {
        match self {
            Self::Off => Self::All,
            Self::All => Self::One,
            Self::One => Self::Off,
        }
    }
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueEntry {
    pub no: u64,
    pub song: Song,
    pub why: Why,
    #[serde(default)]
    round: u32,
}

const PAST: usize = 100;

#[derive(Default, Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Queue {
    all: Vec<QueueEntry>,
    at: usize,
    last_no: u64,
    last_round: u32,
    pub from: String,
    list: Vec<Song>,
    pub shuffle: bool,
    pub repeat: Repeat,
}

fn mix<T>(items: &mut [T]) {
    let chance = RandomState::new();
    for i in (1..items.len()).rev() {
        let j = (chance.hash_one(i) % (i as u64 + 1)) as usize;
        items.swap(i, j);
    }
}

impl Queue {
    pub fn now(&self) -> Option<&Song> {
        self.all.get(self.at).map(|e| &e.song)
    }

    pub fn upcoming(&self) -> &[QueueEntry] {
        self.all.get(self.at + 1..).unwrap_or_default()
    }

    pub fn is_empty(&self) -> bool {
        self.all.is_empty()
    }

    pub fn has_previous(&self) -> bool {
        self.at > 0
    }

    pub fn has_next(&self) -> bool {
        self.at + 1 < self.all.len() || self.repeat == Repeat::All && !self.list.is_empty()
    }

    fn entry(&mut self, song: Song, why: Why) -> QueueEntry {
        self.last_no += 1;
        QueueEntry { no: self.last_no, song, why, round: 0 }
    }

    fn find(&self, no: u64) -> Option<usize> {
        self.all.iter().position(|e| e.no == no).filter(|&i| i > self.at)
    }

    fn split(&mut self) -> Vec<QueueEntry> {
        self.all.split_off((self.at + 1).min(self.all.len()))
    }

    fn forget(&mut self) {
        if self.at > PAST {
            self.all.drain(..self.at - PAST);
            self.at = PAST;
        }
        if self.all.get(self.at).is_some_and(|e| e.why == Why::Similar) {
            self.list.clear();
        }
    }

    pub fn play(&mut self, song: Song) {
        self.begin(song, Why::Similar);
        self.from.clear();
        self.forget();
    }

    pub fn play_list(&mut self, list: Vec<Song>, index: usize, from: &str) {
        let Some(song) = list.get(index).cloned() else { return };
        self.begin(song, Why::Playlist);
        self.list = list;
        self.from = from.to_owned();
        self.rebuild();
        self.forget();
    }

    fn begin(&mut self, song: Song, why: Why) {
        let mut next = self.split();
        next.retain(|e| e.why == Why::Added);
        if self.now().is_none_or(|now| now.id != song.id) {
            let e = self.entry(song, why);
            self.all.push(e);
            self.at = self.all.len() - 1;
        }
        self.last_round += 1;
        self.all[self.at].why = why;
        self.all[self.at].round = self.last_round;
        self.all.append(&mut next);
    }

    pub fn add_next(&mut self, song: Song) {
        let e = self.entry(song, Why::Added);
        if self.all.is_empty() {
            self.all.push(e);
            self.at = 0;
        } else {
            self.all.insert(self.at + 1, e);
        }
    }

    pub fn add_end(&mut self, song: Song) {
        let e = self.entry(song, Why::Added);
        let pos = self
            .upcoming()
            .iter()
            .rposition(|x| x.why == Why::Added)
            .map_or(self.at + 1, |i| self.at + 1 + i + 1);
        let pos = pos.min(self.all.len());
        self.all.insert(pos, e);
    }

    pub fn remove(&mut self, no: u64) -> bool {
        let Some(i) = self.find(no) else { return false };
        self.all.remove(i);
        true
    }

    pub fn move_item(&mut self, no: u64, to_index: usize) -> bool {
        let Some(from) = self.find(no) else { return false };
        let max_idx = self.all.len().saturating_sub(1);
        let target = (self.at + 1 + to_index).min(max_idx);
        if target == from {
            return false;
        }
        let item = self.all.remove(from);
        self.all.insert(target, item);
        true
    }

    pub fn clear_upcoming(&mut self) {
        self.all.truncate((self.at + 1).min(self.all.len()));
        self.list.clear();
        self.from.clear();
    }

    pub fn jump_to(&mut self, no: u64) -> Option<Song> {
        let idx = self.find(no)?;
        self.at = idx;
        self.forget();
        self.now().cloned()
    }

    pub fn toggle_shuffle(&mut self) -> bool {
        self.shuffle = !self.shuffle;
        self.rebuild();
        self.shuffle
    }

    pub fn cycle_repeat(&mut self) -> Repeat {
        self.repeat = self.repeat.cycle();
        self.rebuild();
        self.repeat
    }

    pub fn step_next(&mut self, manual: bool) -> Option<Song> {
        if self.all.is_empty() {
            return None;
        }
        if !manual && self.repeat == Repeat::One {
            return self.now().cloned();
        }
        self.come_round();
        if self.at + 1 < self.all.len() {
            self.at += 1;
            self.forget();
            return self.now().cloned();
        }
        if self.repeat == Repeat::All && !self.all.is_empty() {
            self.at = 0;
            return self.now().cloned();
        }
        None
    }

    pub fn step_prev(&mut self) -> Option<Song> {
        if self.at == 0 {
            return self.now().cloned();
        }
        self.at -= 1;
        self.now().cloned()
    }

    pub fn append_similar(&mut self, songs: Vec<Song>) {
        if !self.list.is_empty() && self.repeat == Repeat::All {
            return;
        }
        for s in songs {
            if self.all.iter().any(|e| e.song.id == s.id) {
                continue;
            }
            let e = self.entry(s, Why::Similar);
            self.all.push(e);
        }
    }

    fn loops(&self) -> bool {
        self.repeat == Repeat::All && !self.list.is_empty()
    }

    fn reached(&self) -> Option<(String, u32)> {
        self.all
            .iter()
            .take(self.at + 1)
            .rev()
            .find(|e| e.why == Why::Playlist)
            .map(|e| (e.song.id.clone(), e.round))
    }

    fn rebuild(&mut self) {
        if self.list.is_empty() {
            return;
        }
        let Some((id, round)) = self.reached() else { return };
        let mut next = self.split();
        next.retain(|e| e.why != Why::Playlist);
        let rest = if self.shuffle {
            let mut rest: Vec<Song> = self
                .list
                .iter()
                .filter(|s| {
                    !self
                        .all
                        .iter()
                        .any(|e| e.why == Why::Playlist && e.round == round && e.song.id == s.id)
                })
                .cloned()
                .collect();
            mix(&mut rest);
            rest
        } else {
            let after = self.list.iter().position(|s| s.id == id).map_or(0, |i| i + 1);
            self.list[after..].to_vec()
        };
        let similar_at = next.iter().position(|e| e.why == Why::Similar).unwrap_or(next.len());
        let mut similar = next.split_off(similar_at);
        self.all.append(&mut next);
        for s in rest {
            let mut e = self.entry(s, Why::Playlist);
            e.round = round;
            self.all.push(e);
        }
        if !self.loops() {
            self.all.append(&mut similar);
        }
    }

    fn come_round(&mut self) {
        while self.loops() && self.upcoming().len() < 3 {
            self.last_round += 1;
            let mut list = self.list.clone();
            if self.shuffle {
                mix(&mut list);
            }
            let round = self.last_round;
            for s in list {
                let mut e = self.entry(s, Why::Playlist);
                e.round = round;
                self.all.push(e);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(id: &str) -> Song {
        Song { id: id.into(), title: id.into(), artist: "Artist".into(), secs: 180, ..Default::default() }
    }

    #[test]
    fn added_songs_play_before_playlist() {
        let mut q = Queue::default();
        q.play_list(vec![s("a"), s("b"), s("c")], 0, "Mix");
        q.add_next(s("x"));
        assert_eq!(q.now().unwrap().id, "a");
        assert_eq!(q.step_next(true).unwrap().id, "x");
        assert_eq!(q.step_next(true).unwrap().id, "b");
    }

    #[test]
    fn repeat_one_holds_on_auto_advance() {
        let mut q = Queue::default();
        q.play_list(vec![s("a"), s("b")], 0, "Mix");
        q.repeat = Repeat::One;
        assert_eq!(q.step_next(false).unwrap().id, "a");
        assert_eq!(q.step_next(true).unwrap().id, "b");
    }

    #[test]
    fn move_and_remove_upcoming() {
        let mut q = Queue::default();
        q.play(s("a"));
        q.add_end(s("b"));
        q.add_end(s("c"));
        let c_no = q.upcoming()[1].no;
        assert!(q.move_item(c_no, 0));
        assert_eq!(q.upcoming()[0].song.id, "c");
        assert!(q.remove(c_no));
        assert_eq!(q.upcoming().len(), 1);
    }
}
