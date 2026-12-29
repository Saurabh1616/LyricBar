import { CalendarDays, Clock3, Disc3, Flame, Mic2, Music2, Radio, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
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
        <Empty title="No listening data yet">Play a few songs and your year-long heatmap, top tracks, artists, and streaks will appear here.</Empty>
      ) : (
        <div className="space-y-5 pb-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Metric icon={<Music2 size={16} />} label="Total plays" value={stats.totalPlays.toLocaleString()} />
            <Metric icon={<Clock3 size={16} />} label="Time listened" value={stats.totalMinutes >= 60 ? `${(stats.totalMinutes / 60).toFixed(1)}h` : `${stats.totalMinutes}m`} />
            <Metric icon={<Disc3 size={16} />} label="Unique tracks" value={stats.uniqueTracks.toLocaleString()} />
            <Metric icon={<Mic2 size={16} />} label="Synced" value={`${syncedPct}%`} />
          </div>

          <YearHeatmap
            dailyCounts={stats.dailyCounts ?? []}
            activeDays={stats.activeDays ?? 0}
            currentStreak={stats.currentStreak ?? 0}
            longestStreak={stats.longestStreak ?? 0}
          />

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

/** GitHub-style 365-day listening graph — one square per day. */
function YearHeatmap({
  dailyCounts,
  activeDays,
  currentStreak,
  longestStreak,
}: {
  dailyCounts: { date: string; plays: number }[];
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
}) {
  const { weeks, maxPlays } = useMemo(() => {
    const map = new Map(dailyCounts.map((d) => [d.date, d.plays]));
    let max = 1;
    for (const v of map.values()) max = Math.max(max, v);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = new Date(today);
    start.setDate(start.getDate() - 364);
    // Align start backwards to Sunday for clean 7-row columns.
    start.setDate(start.getDate() - start.getDay());

    const cols: { date: string; plays: number; future: boolean }[][] = [];
    const cursor = new Date(start);
    while (cursor <= today || cols.length < 52) {
      const col: { date: string; plays: number; future: boolean }[] = [];
      for (let d = 0; d < 7; d++) {
        const iso = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
        col.push({ date: iso, plays: map.get(iso) ?? 0, future: cursor > today });
        cursor.setDate(cursor.getDate() + 1);
      }
      cols.push(col);
      if (cols.length >= 53) break;
    }
    return { weeks: cols, maxPlays: max };
  }, [dailyCounts]);

  const opacityFor = (plays: number) => {
    if (plays <= 0) return 0;
    const ratio = plays / maxPlays;
    if (ratio < 0.25) return 0.28;
    if (ratio < 0.5) return 0.52;
    if (ratio < 0.75) return 0.78;
    return 1;
  };

  return (
    <div className="card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarDays size={16} className="text-accent" />
          <h2 className="font-display text-lg font-semibold">A year of listening</h2>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays size={13} className="text-accent" />
            <strong className="text-text tabular-nums">{activeDays}</strong> active days
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Flame size={13} className="text-[#ff9966]" />
            <strong className="text-text tabular-nums">{currentStreak}d</strong> streak
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Trophy size={13} className="text-[#ffdc72]" />
            <strong className="text-text tabular-nums">{longestStreak}d</strong> best
          </span>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex gap-[3px]">
          {weeks.map((week, wi) => (
            <div key={wi} className="flex flex-col gap-[3px]">
              {week.map((day) => {
                const op = opacityFor(day.plays);
                return (
                  <div
                    key={day.date}
                    title={day.future ? '' : `${day.date} • ${day.plays} play${day.plays === 1 ? '' : 's'}`}
                    className={`heatmap-cell size-[11px] ${day.future ? 'opacity-0' : ''}`}
                    style={{
                      background:
                        op === 0 ? 'rgb(255 255 255 / 0.06)' : `color-mix(in oklab, var(--accent) ${Math.round(op * 100)}%, rgb(255 255 255 / 0.06))`,
                    }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-2 flex items-center justify-end gap-1.5 text-[11px] text-muted">
        <span>Less</span>
        {[0, 0.28, 0.52, 0.78, 1].map((op) => (
          <span
            key={op}
            className="size-[10px] rounded-[2px]"
            style={{
              background:
                op === 0 ? 'rgb(255 255 255 / 0.06)' : `color-mix(in oklab, var(--accent) ${Math.round(op * 100)}%, rgb(255 255 255 / 0.06))`,
            }}
          />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="card flex flex-col justify-between p-4">
      <div className="mb-2 flex items-center gap-2 text-xs font-medium whitespace-nowrap text-muted">
        <span className="text-accent">{icon}</span>
        {label}
      </div>
      <p className="font-display text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
    </div>
  );
}
