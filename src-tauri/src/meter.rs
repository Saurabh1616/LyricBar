//! 5-band state-variable filter audio level meter for live visualizer bars.

use std::sync::atomic::{AtomicBool, AtomicU32, Ordering::Relaxed};
use std::sync::Arc;
use std::time::Duration;

use rodio::{ChannelCount, SampleRate, Source};

pub const BANDS: usize = 5;
const PITCHES: [f32; BANDS] = [75.0, 230.0, 700.0, 2100.0, 6000.0];
const BLOCK: u32 = 256;
const FADE: f32 = 0.94;

#[derive(Default)]
pub struct Levels([AtomicU32; BANDS], AtomicBool);

impl Levels {
    pub fn now(&self) -> [f32; BANDS] {
        std::array::from_fn(|i| f32::from_bits(self.0[i].load(Relaxed)))
    }

    pub fn want(&self, on: bool) {
        self.1.store(on, Relaxed);
    }

    fn set(&self, i: usize, loud: f32) {
        self.0[i].store(loud.to_bits(), Relaxed);
    }
}

#[derive(Clone, Copy, Default)]
struct Band {
    tune: [f32; 3],
    held: [f32; 2],
    sum: f32,
    loud: f32,
}

impl Band {
    const NARROW: f32 = 1.1;

    fn tune(&mut self, pitch: f32, rate: f32) {
        let g = (std::f32::consts::PI * (pitch / rate).min(0.45)).tan();
        let a = 1.0 / (1.0 + g * (g + 1.0 / Self::NARROW));
        self.tune = [a, g * a, g * g * a];
    }

    fn hear(&mut self, x: f32) {
        let ([a, b, c], [low, high]) = (self.tune, self.held);
        let v = x - high;
        let band = a * low + b * v;
        let rest = high + b * low + c * v;
        self.held = [2.0 * band - low, 2.0 * rest - high];
        self.sum += band * band;
    }

    fn measure(&mut self) -> f32 {
        self.loud = ((self.sum / BLOCK as f32).sqrt() / Self::NARROW).max(self.loud * FADE);
        self.sum = 0.0;
        self.held = self.held.map(|h| if h.abs() < 1e-12 { 0.0 } else { h });
        self.loud
    }
}

pub struct Meter<S> {
    song: S,
    levels: Arc<Levels>,
    bands: [Band; BANDS],
    channels: u16,
    rate: u32,
    sum: f32,
    heard: u16,
    count: u32,
    on: bool,
}

impl<S: Source> Meter<S> {
    pub fn new(song: S, levels: Arc<Levels>) -> Meter<S> {
        let mut m = Meter {
            song,
            levels,
            bands: Default::default(),
            channels: 1,
            rate: 0,
            sum: 0.0,
            heard: 0,
            count: 0,
            on: true,
        };
        m.tune();
        m
    }

    fn tune(&mut self) {
        self.channels = self.song.channels().get();
        let rate = self.song.sample_rate().get();
        if std::mem::replace(&mut self.rate, rate) != rate {
            self.bands.iter_mut().zip(PITCHES).for_each(|(b, p)| b.tune(p, rate as f32));
        }
    }

    fn hear(&mut self, sample: f32) {
        self.sum += sample;
        self.heard += 1;
        if self.heard < self.channels {
            return;
        }
        let x = self.sum / f32::from(self.heard);
        self.sum = 0.0;
        self.heard = 0;
        if self.on {
            self.bands.iter_mut().for_each(|b| b.hear(x));
        }
        self.count += 1;
        if self.count == BLOCK {
            self.count = 0;
            if self.on {
                for (i, b) in self.bands.iter_mut().enumerate() {
                    self.levels.set(i, b.measure());
                }
            }
            self.on = self.levels.1.load(Relaxed);
            self.tune();
        }
    }
}

impl<S: Source> Iterator for Meter<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        let sample = self.song.next();
        match sample {
            Some(s) => self.hear(s),
            None => (0..BANDS).for_each(|i| self.levels.set(i, 0.0)),
        }
        sample
    }

    fn size_hint(&self) -> (usize, Option<usize>) {
        self.song.size_hint()
    }
}

impl<S: Source> Source for Meter<S> {
    fn current_span_len(&self) -> Option<usize> {
        self.song.current_span_len()
    }

    fn channels(&self) -> ChannelCount {
        self.song.channels()
    }

    fn sample_rate(&self) -> SampleRate {
        self.song.sample_rate()
    }

    fn total_duration(&self) -> Option<Duration> {
        self.song.total_duration()
    }
}
