import { Clock3, Disc3, Mic2, Music2, Radio } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Artwork } from '../components/Artwork';
import { Empty, PageTitle } from '../components/ui';
import { errorText, ipc } from '../lib/ipc';
import type { ListeningStats } from '../lib/types';
import { notify } from '../store/app';

export function Stats() {
  const [stats, setStats] = useState<ListeningStats | null>(null);

  useEffect(() => {
    ipc.listeningStats().then(setStats, (e) => notify(errorText(e)));
  }, []);

  if (!stats) {
    return (
      <div className="flex h-full flex-col">
        <PageTitle>Stats</PageTitle>
        <p className="text-muted">Loading listening stats...</p>
      </div>
    );
  }

  const syncedPct = stats.uniqueTracks > 0 ? Math.round((stats.syncedCount / stats.uniqueTracks) * 100) : 0;
  const maxSource = Math.max(1, ...stats.sources.map((s) => s.plays));

  return (
    <div className="h-full overflow-y-auto pr-2">
      <PageTitle>Stats</PageTitle>

      {stats.totalPlays === 0 ? (
        <Empty title="No listening data yet">Play a few songs and your top tracks, artists, and sources will appear here.</Empty>
      ) : (
        <div className="space-y-6 pb-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Metric icon={<Music2 size={16} />} label="Total plays" value={stats.totalPlays.toLocaleString()} />
            <Metric icon={<Clock3 size={16} />} label="Time listened" value={stats.totalMinutes >= 60 ? `${(stats.totalMinutes / 60).toFixed(1)}h` : `${stats.totalMinutes}m`} />
            <Metric icon={<Disc3 size={16} />} label="Unique tracks" value={stats.uniqueTracks.toLocaleString()} />
            <Metric icon={<Mic2 size={16} />} label="Synced coverage" value={`${syncedPct}%`} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="card p-5">
              <h2 className="mb-3 font-display text-lg font-semibold">Top tracks</h2>
              <div className="space-y-2">
                {stats.topTracks.map((t, i) => (
                  <div key={`${t.name}-${i}`} className="flex items-center gap-3">
                    <span className="w-5 text-center text-xs text-muted tabular-nums">{i + 1}</span>
                    <Artwork path={t.artworkPath} className="size-10 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{t.name}</p>
                      <p className="truncate text-xs text-muted">{t.subtitle || 'Unknown artist'}</p>
                    </div>
                    <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-xs text-muted tabular-nums">
                      {t.plays} play{t.plays === 1 ? '' : 's'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="card p-5">
              <h2 className="mb-3 font-display text-lg font-semibold">Top artists</h2>
              <div className="space-y-2">
                {stats.topArtists.map((a, i) => (
                  <div key={`${a.name}-${i}`} className="flex items-center gap-3">
                    <span className="w-5 text-center text-xs text-muted tabular-nums">{i + 1}</span>
                    <Artwork path={a.artworkPath} className="size-10 rounded-full" />
                    <p className="min-w-0 flex-1 truncate font-medium">{a.name}</p>
                    <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-xs text-muted tabular-nums">
                      {a.plays} play{a.plays === 1 ? '' : 's'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="card p-5">
            <div className="mb-3 flex items-center gap-2">
              <Radio size={16} className="text-accent" />
              <h2 className="font-display text-lg font-semibold">Players used</h2>
            </div>
            <div className="space-y-2.5">
              {stats.sources.map((s) => (
                <div key={s.appName} className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span>{s.appName}</span>
                    <span className="text-muted tabular-nums">{s.plays} plays</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/[0.07]">
                    <div
                      className="h-full rounded-full bg-accent transition-all"
                      style={{ width: `${Math.max(4, (s.plays / maxSource) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="card p-4">
      <div className="mb-2 flex items-center gap-2 text-xs font-medium text-muted">
        <span className="text-accent">{icon}</span>
        {label}
      </div>
      <p className="font-display text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
    </div>
  );
}
