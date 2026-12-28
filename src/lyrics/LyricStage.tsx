import type { CSSProperties, ReactNode } from 'react';
import { Artwork } from '../components/Artwork';
import { ProgressLine, TransportButtons } from '../components/Transport';
import { legible, mix, withAlpha } from '../lib/color';
import { lyricsSummary } from '../lib/format';
import { useActiveLine, type Effects } from '../lib/hooks';
import { fileUrl } from '../lib/ipc';
import { fontStack } from '../lib/presets';
import type { DisplayStyle, NowPlaying, Settings, Theme } from '../lib/types';
import { LineText } from './LineText';
import { ScrollLines } from './ScrollLines';
import { SwapLine } from './SwapLine';
import type { StageData } from './useStageData';

export type StageOptions = Pick<
  Settings['overlay'],
  'showArtwork' | 'showTrack' | 'showLyrics' | 'showControls' | 'showProgress'
>;

interface Props {
  style: DisplayStyle;
  theme: Theme;
  data: StageData;
  options: StageOptions;
  effects: Effects;
}

/** Type size relative to the theme, and its limits in container units. */
const TYPE: Record<DisplayStyle, [scale: number, cqw: number, cqh: number]> = {
  bar: [0.92, 5, 34],
  karaoke: [1.15, 6, 17],
  minimal: [1.6, 6.5, 38],
  classic: [1, 7, 14],
  floating: [1.7, 6, 36],
  cinematic: [1.9, 7, 16],
  compact: [0.66, 6, 40],
  vertical: [0.92, 10, 8],
  notch: [0.85, 7, 10],
};

export function stageAccent(theme: Theme, track: NowPlaying | null): string {
  const fromArt = theme.accentFromArtwork ? track?.artwork?.palette[0] : undefined;
  return fromArt ? legible(fromArt, theme.background, 4.5) : theme.accent;
}

function background(theme: Theme, track: NowPlaying | null): string {
  const a = theme.backgroundOpacity;
  const { kind, from, to, angle } = theme.gradient;
  if (kind === 'linear') return `linear-gradient(${angle}deg, ${withAlpha(from, a)}, ${withAlpha(to, a)})`;
  const palette = track?.artwork?.palette;
  if (kind === 'artwork' && palette?.length) {
    // Pull towards the background so text keeps its contrast.
    const [one, two] = [palette[0], palette[1] ?? palette[0]].map((c) => mix(c, theme.background, 0.6));
    return `linear-gradient(${angle}deg, ${withAlpha(one, a)}, ${withAlpha(two, a)})`;
  }
  return withAlpha(theme.background, a);
}

/**
 * Draws one lyric style into its parent. The overlay, the Studio preview and
 * the miniature desktop all use it, so a preview is exactly what you get.
 */
export function LyricStage({ style, theme, data, options, effects }: Props) {
  const { track, lyrics, offsetMs } = data;
  const mine = !!track && lyrics.key === track.key;
  const lines = mine && lyrics.status === 'synced' ? lyrics.lines : [];
  const index = useActiveLine(track, lines, offsetMs);
  const { motion } = effects;
  const speed = theme.animationSpeed;

  const [scale, cqw, cqh] = TYPE[style];
  const bare = style === 'floating';
  const centered = style === 'minimal' || style === 'classic' || style === 'floating';
  const vars = {
    '--cur': theme.currentColor,
    '--prev': theme.previousColor,
    '--up': theme.upcomingColor,
    '--accent': stageAccent(theme, track),
    '--gap': `${theme.lineSpacing}px`,
    '--swap': `${(motion === 'off' ? 0 : 0.35) / speed}s`,
    fontFamily: fontStack(theme.fontFamily),
    fontWeight: theme.fontWeight,
    letterSpacing: `${theme.letterSpacing}em`,
    lineHeight: theme.lineHeight,
    textAlign: centered ? 'center' : theme.align,
    color: theme.currentColor,
  } as CSSProperties;
  const type: CSSProperties = { fontSize: `min(${theme.fontSize * scale}px, ${cqw}cqw, ${cqh}cqh)` };

  const art = options.showArtwork ? track?.artwork?.path : undefined;
  const backdrop = !bare && effects.backdrop && theme.blur > 0 && track?.artwork && (style === 'cinematic' || theme.gradient.kind === 'artwork');

  // --- Text when there are no timed lines to show.
  const message = !track
    ? 'No music playing right now.'
    : !mine
      ? 'Finding lyrics'
      : lyrics.status === 'instrumental'
        ? 'Instrumental'
        : lyricsSummary(lyrics);
  const plain = mine && lyrics.status === 'plain' ? lyrics.plain : null;
  const note = (
    <p className="text-(--up)" style={{ fontSize: '0.8em', fontWeight: 500 }}>
      {message}
    </p>
  );

  const line = (i: number, words = false) =>
    track && (
      <LineText line={lines[i]} nextStartMs={lines[i + 1]?.startMs ?? null} active={i === index} track={track} offsetMs={offsetMs} words={words} />
    );

  const single = (o: { duration: number; shift?: number; clamp: number; words?: boolean }) =>
    lines.length ? (
      <SwapLine id={`${track?.key}:${index}`} motion={motion} speed={speed} duration={o.duration} shift={o.shift}>
        <p className="lyric-one" style={{ WebkitLineClamp: o.clamp }}>
          {line(index, o.words)}
        </p>
      </SwapLine>
    ) : (
      note
    );

  const scroller = (rest: number, words = false) =>
    lines.length && track ? (
      <ScrollLines lines={lines} index={index} track={track} offsetMs={offsetMs} motion={motion} speed={speed} words={words} rest={rest} />
    ) : plain ? (
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        <p className="text-xs font-medium tracking-normal text-(--up)">These lyrics have no timing. Scroll to read.</p>
        <div className="scroll-quiet flex min-h-0 flex-1 flex-col gap-(--gap) overflow-y-auto text-(--cur)">
          {plain.map((l, i) => (
            <p key={i} className="min-h-[0.6em]">
              {l}
            </p>
          ))}
        </div>
      </div>
    ) : (
      <div className="grid min-h-0 flex-1 place-content-center text-center">{note}</div>
    );

  const title = track?.title || (track ? `Playing in ${track.appName}` : 'LyricBar');
  const heading = (o: { stacked: boolean; className?: string }) => (
    <div className={`track-text min-w-0 text-left ${o.className ?? ''}`}>
      {o.stacked ? (
        <>
          <p className="truncate font-semibold text-(--cur)">{title}</p>
          <p className="truncate text-(--up)">{track?.artist || (track ? track.appName : 'Play something to begin')}</p>
        </>
      ) : (
        <p className="truncate text-(--up)">
          <span className="font-semibold text-(--cur)">{title}</span>
          {track?.artist && <span className="ml-[0.6em]">{track.artist}</span>}
        </p>
      )}
    </div>
  );
  const controls = options.showControls && track && <TransportButtons track={track} size={16} />;
  const progress = (className: string) => options.showProgress && track && <ProgressLine track={track} className={className} />;

  /** Song, controls and progress under the larger styles. */
  const footer = (options.showTrack || options.showControls || options.showProgress || art) && (
    <footer className="flex shrink-0 flex-col gap-2.5">
      <div className="flex items-center gap-3">
        {art && <Artwork path={art} className="size-10 rounded-md" />}
        {options.showTrack ? heading({ stacked: true, className: 'flex-1' }) : <span className="flex-1" />}
        {controls}
      </div>
      {progress('w-full')}
    </footer>
  );

  const body = ((): ReactNode => {
    switch (style) {
      case 'bar':
        return (
          <div className="flex h-full items-center gap-4 px-3">
            {options.showArtwork && <Artwork path={track?.artwork?.path} className="h-[calc(100%-20px)] rounded-lg" />}
            {options.showTrack && heading({ stacked: true, className: options.showLyrics ? 'w-[22%]' : 'flex-1' })}
            {options.showLyrics && (
              <div className="relative min-w-0 flex-1" style={type}>
                {single({ duration: 0.35, shift: 14, clamp: 2, words: true })}
              </div>
            )}
            {controls}
            {progress('absolute inset-x-4 bottom-1.5')}
          </div>
        );
      case 'compact':
        return (
          <div className="flex h-full items-center gap-2.5 px-2 pb-1">
            {options.showArtwork && <Artwork path={track?.artwork?.path} className="h-[calc(100%-12px)] rounded-md" />}
            <div className="relative min-w-0 flex-1">
              {options.showTrack && heading({ stacked: false, className: 'compact-text' })}
              {options.showLyrics && <div style={type}>{single({ duration: 0.25, clamp: 1 })}</div>}
            </div>
            {progress('absolute inset-x-3 bottom-[3px] !h-0.5')}
          </div>
        );
      case 'minimal':
      case 'floating':
        return (
          <div className={`grid h-full place-content-center px-6 ${bare ? 'text-outline' : ''}`} style={type}>
            {options.showLyrics ? single({ duration: 0.5, clamp: 2, words: bare }) : heading({ stacked: true })}
          </div>
        );
      case 'karaoke':
        return (
          <div className="karaoke flex h-full flex-col gap-3 p-5">
            {options.showLyrics && (
              <div className="flex min-h-0 flex-1 flex-col" style={type}>
                {scroller(0.42, true)}
              </div>
            )}
            {footer}
          </div>
        );
      case 'classic':
        return (
          <div className="flex h-full flex-col gap-3 p-5">
            {options.showLyrics && (
              <div className="flex min-h-0 flex-1 flex-col" style={type}>
                {scroller(0.5)}
              </div>
            )}
            {footer}
          </div>
        );
      case 'cinematic':
        return (
          <div className="flex h-full flex-col justify-between gap-6 p-8">
            {options.showLyrics && (
              <div className="flex min-h-0 flex-1 flex-col justify-center gap-[0.7em]" style={type}>
                {plain ? (
                  scroller(0.5)
                ) : (
                  <>
                    {single({ duration: 1.2, shift: 18, clamp: 3 })}
                    {lines[index + 1]?.text && (
                      <SwapLine id={index} motion={motion} speed={speed} duration={1.6}>
                        <p className="lyric-one text-(--up)" style={{ fontSize: '0.5em', WebkitLineClamp: 1 }}>
                          {lines[index + 1].text}
                        </p>
                      </SwapLine>
                    )}
                  </>
                )}
              </div>
            )}
            {footer}
          </div>
        );
      case 'notch':
        return (
          <div className="flex h-full flex-col gap-3 p-4">
            <div className="flex items-center gap-3">
              <Artwork path={track?.artwork?.path} className="size-14 rounded-xl shadow-lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold text-(--cur)">{title}</p>
                <p className="truncate text-[12px] text-(--up)">{track?.artist || 'Play something to begin'}</p>
              </div>
              <span className="size-2 rounded-full bg-(--accent)" />
            </div>
            {options.showLyrics && (
              <div className="flex min-h-0 flex-1 flex-col justify-center rounded-xl bg-white/[0.04] p-3" style={type}>
                {scroller(0.45, true)}
              </div>
            )}
            {progress('w-full')}
          </div>
        );
      case 'vertical':
        return (
          <div className="flex h-full flex-col gap-4 p-4">
            <header className="flex shrink-0 flex-col gap-3">
              {options.showArtwork && <Artwork path={track?.artwork?.path} className="w-full max-w-[34cqh] self-center rounded-lg" />}
              {options.showTrack && heading({ stacked: true })}
              {progress('w-full')}
              {controls && <div className="self-center">{controls}</div>}
            </header>
            {options.showLyrics && (
              <div className="flex min-h-0 flex-1 flex-col" style={type}>
                {scroller(0.35)}
              </div>
            )}
          </div>
        );
    }
  })();

  const glassClass = !bare && theme.glass ? `glass-${theme.glass}` : '';
  return (
    <div
      className={`stage relative h-full w-full overflow-hidden ${glassClass}`}
      data-style={style}
      style={{
        ...vars,
        borderRadius: theme.radius,
        background: bare ? undefined : background(theme, track),
        boxShadow: bare || theme.shadow === 0 ? undefined : `0 8px 28px rgb(0 0 0 / ${theme.shadow})`,
        border: bare ? undefined : '1px solid rgb(255 255 255 / 0.08)',
      }}
    >
      {backdrop && track.artwork && (
        <div className="absolute inset-0 overflow-hidden" aria-hidden>
          {/* Blurring a quarter-size copy looks the same and costs far less. */}
          <img
            src={fileUrl(track.artwork.path)}
            alt=""
            className="absolute top-1/2 left-1/2 h-[34%] w-[34%] object-cover"
            style={{ filter: `blur(${theme.blur * 0.4}px) saturate(1.3)`, transform: 'translate(-50%,-50%) scale(4)' }}
          />
          <div className="absolute inset-0" style={{ background: withAlpha(theme.background, 0.62) }} />
        </div>
      )}
      <div className="relative h-full">{body}</div>
    </div>
  );
}
