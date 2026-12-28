import { ArrowDown, ArrowUp, Play, Repeat, Repeat1, Shuffle, Trash2, Volume2, X } from 'lucide-react';
import { Artwork } from '../components/Artwork';
import { SleepTimerMenu } from '../components/SleepTimerMenu';
import { VisualizerBars } from '../components/VisualizerBars';
import { Empty, PageTitle, Row, Segmented, Slider, Switch } from '../components/ui';
import { errorText, ipc } from '../lib/ipc';
import { DEFAULT_PLAYER, notify, updateSettings, useReady } from '../store/app';

const WHY_LABEL = {
  added: 'Up next',
  playlist: 'Playlist',
  similar: 'Radio',
} as const;

export function QueuePage() {
  const player = useReady((s) => s.player) ?? DEFAULT_PLAYER;
  const audio = useReady((s) => s.settings.audio);

  const act = (fn: () => Promise<unknown>) => fn().catch((e) => notify(errorText(e)));

  return (
    <div className="flex h-full flex-col">
      <PageTitle
        aside={
          <div className="flex items-center gap-2">
            <SleepTimerMenu />
            <button
              aria-label="Toggle shuffle"
              onClick={() => act(ipc.ytShuffle)}
              className={`btn btn-sm ${player.shuffle ? 'bg-accent/20 text-accent' : 'btn-quiet'}`}
            >
              <Shuffle size={14} /> Shuffle
            </button>
            <button
              aria-label="Cycle repeat"
              onClick={() => act(ipc.ytRepeat)}
              className={`btn btn-sm ${player.repeat !== 'off' ? 'bg-accent/20 text-accent' : 'btn-quiet'}`}
            >
              {player.repeat === 'one' ? <Repeat1 size={14} /> : <Repeat size={14} />}
              {player.repeat === 'off' ? 'Repeat' : player.repeat === 'all' ? 'Repeat all' : 'Repeat one'}
            </button>
          </div>
        }
      >
        Queue
      </PageTitle>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_270px] gap-6">
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto pr-2">
          {player.current && (
            <div className="card flex items-center gap-4 p-4">
              <Artwork path={player.current.thumb || null} className="size-14 rounded-xl shadow-lg" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium tracking-wider text-accent uppercase">
                  {player.loading ? 'Buffering...' : player.playing ? 'Now playing' : 'Paused'}
                </p>
                <p className="truncate font-display text-lg font-semibold">{player.current.title}</p>
                <p className="truncate text-sm text-muted">{player.current.artist}</p>
              </div>
              <VisualizerBars playing={player.playing} height={22} />
            </div>
          )}

          {player.error && (
            <p className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-2.5 text-sm text-danger">
              {player.error}
            </p>
          )}

          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">
              Up next {player.upcoming.length > 0 && <span className="text-sm font-normal text-muted">({player.upcoming.length})</span>}
            </h2>
            {player.upcoming.length > 0 && (
              <button className="btn btn-quiet btn-sm" onClick={() => act(ipc.ytQueueClear)}>
                <Trash2 size={13} /> Clear queue
              </button>
            )}
          </div>

          {player.upcoming.length === 0 ? (
            <Empty title="Your queue is empty">
              Search and play a song in Discover, or add tracks from your Library. Auto-radio keeps similar tracks coming.
            </Empty>
          ) : (
            <div className="space-y-1">
              {player.upcoming.map((entry, idx) => (
                <div key={entry.no} className="group flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-white/[0.045]">
                  <button
                    onClick={() => act(() => ipc.ytQueuePlayAt(entry.no))}
                    className="relative shrink-0 overflow-hidden rounded-lg"
                    aria-label={`Play ${entry.song.title}`}
                  >
                    <Artwork path={entry.song.thumb || null} className="size-10 rounded-lg" />
                    <span className="absolute inset-0 grid place-items-center bg-black/55 opacity-0 transition-opacity group-hover:opacity-100">
                      <Play size={14} fill="white" className="text-white" />
                    </span>
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{entry.song.title}</p>
                    <p className="truncate text-xs text-muted">
                      {entry.song.artist} · <span className={entry.why === 'added' ? 'text-accent' : ''}>{WHY_LABEL[entry.why]}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    <button
                      aria-label="Move up"
                      disabled={idx === 0}
                      onClick={() => act(() => ipc.ytQueueMove(entry.no, idx - 1))}
                      className="grid size-7 place-items-center rounded-lg text-muted hover:bg-white/10 hover:text-text disabled:opacity-30"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      aria-label="Move down"
                      disabled={idx === player.upcoming.length - 1}
                      onClick={() => act(() => ipc.ytQueueMove(entry.no, idx + 1))}
                      className="grid size-7 place-items-center rounded-lg text-muted hover:bg-white/10 hover:text-text disabled:opacity-30"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      aria-label="Remove from queue"
                      onClick={() => act(() => ipc.ytQueueRemove(entry.no))}
                      className="grid size-7 place-items-center rounded-lg text-muted hover:bg-white/10 hover:text-danger"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <aside className="card h-fit space-y-3 p-4">
          <div className="flex items-center gap-2 font-display text-base font-semibold">
            <Volume2 size={16} className="text-accent" /> Audio polish
          </div>
          <Slider
            label="Player volume"
            value={Math.round(audio.volume * 100)}
            min={0}
            max={100}
            step={1}
            format={(v) => `${v}%`}
            onChange={(v) => updateSettings({ audio: { volume: v / 100 } })}
          />
          <div className="py-1">
            <p className="mb-1.5 text-[13px]">Crossfade</p>
            <Segmented
              label="Crossfade"
              value={String(audio.crossfadeSecs)}
              options={[
                { value: '0', label: 'Off' },
                { value: '3', label: '3 s' },
                { value: '6', label: '6 s' },
              ]}
              onChange={(v) => updateSettings({ audio: { crossfadeSecs: Number(v) } })}
            />
          </div>
          <Row label="Even volume" hint="Raises quiet tracks to match loud ones.">
            <Switch label="Even volume" checked={audio.evenVolume} onChange={(evenVolume) => updateSettings({ audio: { evenVolume } })} />
          </Row>
          <Row label="Auto-radio" hint="Queues similar tracks when your list ends.">
            <Switch label="Auto-radio" checked={audio.autoplayRadio} onChange={(autoplayRadio) => updateSettings({ audio: { autoplayRadio } })} />
          </Row>
        </aside>
      </div>
    </div>
  );
}
