import { useState } from 'react';
import { ipc } from '../lib/ipc';
import type { LyricsState, NowPlaying } from '../lib/types';
import { updateSettings } from '../store/app';
import { LyricsFinder } from './LyricsFinder';
import { Empty } from './ui';

const TEXT: Partial<Record<LyricsState['status'], [title: string, body: string]>> = {
  loading: ['Finding lyrics', 'Checking your cache, then LRCLIB.'],
  instrumental: ['This one is instrumental', 'No words to show. Enjoy the music.'],
  notFound: ["Lyrics aren't available for this track.", 'The title or artist may be spelled differently. Search by hand, or import your own file.'],
  unsupported: ["This media source isn't exposing enough information.", 'LyricBar needs a title and an artist to look up lyrics. You can still search by hand.'],
  offline: ["You're offline. Checking cached lyrics.", 'This song has no cached lyrics yet. LyricBar tries again every 30 seconds.'],
  rateLimited: ['The lyrics service is busy', 'LRCLIB asked for a short break. LyricBar tries again by itself.'],
  disabled: ['Online lyrics are turned off', 'Only cached and imported lyrics are used right now.'],
  error: ["Couldn't load lyrics", 'Something went wrong while contacting LRCLIB.'],
};

/** What to show, and offer, when there are no lyrics to display. */
export function LyricsProblem({ track, lyrics }: { track: NowPlaying; lyrics: LyricsState }) {
  const [finder, setFinder] = useState<'search' | 'edit' | null>(null);
  const [title, body] = TEXT[lyrics.status] ?? TEXT.loading!;
  const quiet = lyrics.status === 'loading' || lyrics.status === 'instrumental';
  return (
    <>
      <Empty
        title={title}
        action={
          !quiet && (
            <>
              {lyrics.status === 'disabled' ? (
                <button className="btn btn-primary" onClick={() => updateSettings({ lyrics: { online: true } })}>
                  Turn on online lyrics
                </button>
              ) : (
                <button className="btn btn-primary" onClick={() => void ipc.retryLyrics()}>
                  Try again
                </button>
              )}
              <button className="btn" onClick={() => setFinder('search')}>
                Search by hand
              </button>
              <button className="btn" onClick={() => setFinder('edit')}>
                Import lyrics
              </button>
            </>
          )
        }
      >
        {lyrics.message ?? body}
      </Empty>
      {finder && <LyricsFinder track={track} initialTab={finder} onClose={() => setFinder(null)} />}
    </>
  );
}
