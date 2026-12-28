type Rgb = readonly [number, number, number];

function channels(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 0xff, value & 0xff];
}

function hexOf(rgb: Rgb): string {
  return `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

export function mix(over: string, share: number, under: string): string {
  const [r, g, b] = channels(over);
  const [ur, ug, ub] = channels(under);
  const blend = (top: number, bottom: number) =>
    top * share + bottom * (1 - share);
  return hexOf([blend(r, ur), blend(g, ug), blend(b, ub)]);
}

export function fade(hex: string, alpha: number): string {
  const [r, g, b] = channels(hex);
  return `rgb(${r} ${g} ${b} / ${alpha})`;
}

function linear(channel: number): number {
  const part = channel / 255;
  return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (light + 0.05) / (dark + 0.05);
}

export function readable(
  color: string,
  on: string,
  toward: string,
  ratio: number,
): string {
  for (let share = 1; share > 0; share -= 0.05) {
    const candidate = mix(color, share, toward);
    if (contrast(candidate, on) >= ratio) return candidate;
  }
  return toward;
}
