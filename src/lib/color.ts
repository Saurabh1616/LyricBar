export type RGB = [number, number, number];

export function parseHex(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const toHex = (c: RGB) => '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');

export function withAlpha(hex: string, alpha: number): string {
  return `rgb(${parseHex(hex).join(' ')} / ${Math.round(alpha * 1000) / 1000})`;
}

export function mix(a: string, b: string, t: number): string {
  const [x, y] = [parseHex(a), parseHex(b)];
  return toHex(x.map((v, i) => v + (y[i] - v) * t) as RGB);
}

export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Shifts `color` towards white or black until it reads on `background`. */
export function legible(color: string, background: string, ratio = 4.5): string {
  const target = luminance(background) > 0.35 ? '#000000' : '#ffffff';
  for (let t = 0; t < 1; t += 0.08) {
    const c = mix(color, target, t);
    if (contrast(c, background) >= ratio) return c;
  }
  return target;
}

/** Text colour for a filled button. */
export const onColor = (fill: string) => (contrast('#17141d', fill) >= contrast('#ffffff', fill) ? '#17141d' : '#ffffff');
