import { Film, Heart, Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { Artwork } from '../components/Artwork';
import { LyricsFinder } from '../components/LyricsFinder';
import { LyricsProblem } from '../components/LyricsProblem';
import { LyricsReader } from '../components/LyricsReader';
import { SleepTimerMenu } from '../components/SleepTimerMenu';
import { SeekBar, TransportButtons } from '../components/Transport';
import { Empty } from '../components/ui';
import { VisualizerBars } from '../components/VisualizerBars';
import { withAlpha } from '../lib/color';
import { lyricsSummary, offsetLabel } from '../lib/format';
import { errorText, ipc } from '../lib/ipc';
import type { LyricsState } from '../lib/types';
import { useLiveData } from '../lyrics/useStageData';
import { navigate, notify, toggleLikeTrack, trackToSong, useReady } from '../store/app';

export function NowPlayingPage() {
  const { track, lyrics, offsetMs } = useLiveData();
  const supported = useReady((s) => s.media.supported);
  const [finder, setFinder] = useState(false);

  if (!track) {
    return (
      <div className="grid h-full place-content-center">
        <Empty title="No music playing right now.">
          {supported ? 'Start a song in Spotify, YouTube Music, a browser or any player that shows up in the Windows volume flyout.' : 'Media detection needs Windows 10 or later.'}
        </Empty>
      </div>
    );
  }
  const readable = lyrics.status === 'synced' || lyrics.status === 'plain';
  const library = useReady((s) => s.library);
  const liked = !!library?.liked.some((s) => s.id === trackToSong(track).id);
  const p0 = track.artwork?.palette?.[0] ?? '#f4b85c';
  const p1 = track.artwork?.palette?.[1] ?? '#2a1d3d';
  return (
    <div className="grid h-full grid-cols-[minmax(184px,284px)_minmax(0,1fr)] gap-5">
      <div className="flex flex-col justify-center gap-5">
        <Artwork path={track.artwork?.path} className="w-full rounded-[22px] shadow-[0_24px_60px_rgb(0_0_0/0.55)] ring-1 ring-white/12" alt={track.album} />
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="line-clamp-2 font-display text-2xl leading-tight font-semibold tracking-tight">{track.title || 'Untitled'}</h1>
            <p className="mt-1 truncate text-base text-muted">{track.artist || 'Unknown artist'}</p>
            {track.album && <p className="truncate text-[13px] text-muted">{track.album}</p>}
          </div>
          <button
            aria-label={liked ? 'Unlike track' : 'Like track'}
            onClick={() => void toggleLikeTrack(track)}
            className={`mt-1 grid size-9 shrink-0 place-items-center rounded-full transition-colors hover:bg-raised ${liked ? 'text-[#ff8ac2]' : 'text-muted hover:text-text'}`}
          >
            <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
          </button>
        </div>
        <SeekBar track={track} />
        <div className="flex items-center justify-between gap-1.5">
          <VisualizerBars playing={track.status === 'playing'} height={16} className="hidden min-[920px]:flex" />
          <TransportButtons track={track} size={20} />
          <SleepTimerMenu compact />
        </div>
        {track.positionEstimated && <p className="text-[13px] text-muted">{track.appName} doesn't report its position, so timing is counted from the start of the song.</p>}
      </div>
      <div
        className="glass-panel-tinted flex min-h-0 flex-col rounded-[22px] p-4"
        style={{
          background: `radial-gradient(420px circle at 20% 0%, ${withAlpha(p0, 0.24)}, transparent 65%), linear-gradient(175deg, ${withAlpha(p1, 0.42)}, rgb(18 15 26 / 0.82))`,
        }}
      >
        <header className="mb-2 flex min-h-9 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-2">
          <p className="min-w-0 truncate text-[13px] text-muted">
            {readable && lyricsSummary(lyrics)}
            {readable && lyrics.source && `, ${lyrics.source}`}
          </p>
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <button className="btn btn-quiet btn-sm" onClick={() => navigate('motion')}>
              <Film size={13.5} />
              Motion
            </button>
            {lyrics.status === 'synced' && <OffsetControl lyrics={lyrics} />}
            {readable && (
              <button className="btn btn-quiet btn-sm" onClick={() => setFinder(true)}>
                Fix lyrics
              </button>
            )}
          </div>
        </header>
        <div className="min-h-0 flex-1">
          {readable ? (
            <LyricsReader track={track} lyrics={lyrics} offsetMs={offsetMs} />
          ) : (
            <div className="grid h-full place-content-center">
              <LyricsProblem track={track} lyrics={lyrics} />
            </div>
          )}
        </div>
      </div>
      {finder && <LyricsFinder track={track} onClose={() => setFinder(false)} />}
    </div>
  );
}

const STEP = 250;

/** Nudges this song's timing; remembered for next time. */
function OffsetControl({ lyrics }: { lyrics: LyricsState }) {
  const set = (ms: number) => ipc.setTrackOffset(lyrics.key, ms).catch((e) => notify(errorText(e)));
  return (
    <div className="flex items-center text-[13px]">
      <button className="btn btn-quiet btn-sm" aria-label="Show lyrics earlier" title="Earlier" onClick={() => set(lyrics.offsetMs - STEP)}>
        <Minus size={14} />
      </button>
      <button className="min-w-[64px] text-center text-muted tabular-nums hover:text-text" title="Reset timing" onClick={() => set(0)}>
        {offsetLabel(lyrics.offsetMs)}
      </button>
      <button className="btn btn-quiet btn-sm" aria-label="Show lyrics later" title="Later" onClick={() => set(lyrics.offsetMs + STEP)}>
        <Plus size={14} />
      </button>
    </div>
  );
}
