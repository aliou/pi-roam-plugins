import type { Palette } from "../../palettes/palette.ts";
import { fade, mix, readable } from "./color.ts";

const TEXT_CONTRAST = 4.5;

function fills(
  name: string,
  color: string,
  palette: Palette,
): Record<string, string> {
  return {
    [`background-fill-primary${name}`]: color,
    [`background-fill-primary${name}-hover`]: mix(
      color,
      0.88,
      palette.foreground,
    ),
    [`background-fill-primary${name}-active`]: mix(
      color,
      0.76,
      palette.foreground,
    ),
  };
}

function status(
  name: string,
  color: string,
  palette: Palette,
): Record<string, string> {
  const text = readable(
    color,
    palette.raised,
    palette.foreground,
    TEXT_CONTRAST,
  );
  const tint = mix(color, 0.14, palette.background);
  return {
    ...fills(`-${name}`, text, palette),
    [`background-fill-ghost-${name}-hover`]: fade(color, 0.1),
    [`background-fill-ghost-${name}-active`]: fade(color, 0.18),
    [`background-fill-secondary-${name}`]: tint,
    [`background-fill-secondary-${name}-hover`]: mix(
      color,
      0.2,
      palette.background,
    ),
    [`background-fill-secondary-${name}-active`]: mix(
      color,
      0.26,
      palette.background,
    ),
    [`text-${name}`]: text,
    [`text-on-secondary-fill-${name}`]: readable(
      color,
      tint,
      palette.foreground,
      TEXT_CONTRAST,
    ),
    [`border-${name}`]: color,
  };
}

function series(palette: Palette): Record<string, string> {
  const [red, green, yellow, blue, purple, deepGreen, orange] = palette.accents;
  const order = [
    blue,
    orange,
    red,
    green,
    deepGreen,
    yellow,
    purple,
    palette.accent,
    palette.comment,
    palette.border,
  ];
  return Object.fromEntries(
    order.map((color, index) => [
      `background-fill-data-viz-${(index + 1) * 100}`,
      color,
    ]),
  );
}

function senders(palette: Palette): Record<string, string> {
  return Object.fromEntries(
    palette.accents
      .slice(0, 6)
      .map((color, index) => [
        `text-message-sender-${index + 1}`,
        readable(color, palette.background, palette.foreground, TEXT_CONTRAST),
      ]),
  );
}

function code(palette: Palette): Record<string, string> {
  const { foreground, raised } = palette;
  const ink = (color: string) =>
    readable(color, raised, foreground, TEXT_CONTRAST);
  return {
    "text-code": foreground,
    "text-code-comment": ink(palette.comment),
    "text-code-function": ink(palette.function),
    "text-code-keyword": ink(palette.keyword),
    "text-code-number": ink(palette.number),
    "text-code-punctuation": mix(foreground, 0.8, raised),
    "text-code-string": ink(palette.string),
    "text-code-type": ink(palette.type),
    "text-code-variable": foreground,
  };
}

export function colorsOf(palette: Palette): Record<string, string> {
  const { background, foreground, raised, border } = palette;
  const accent = readable(palette.accent, raised, foreground, TEXT_CONTRAST);
  return {
    "background-canvas": background,
    "background-surface": raised,
    "background-activity": fade(foreground, 0.04),
    "background-skeleton": mix(foreground, 0.12, background),
    "background-switch": mix(foreground, 0.5, background),
    "background-switch-knob": background,
    "background-fill-secondary": raised,
    "background-fill-secondary-hover": mix(foreground, 0.06, raised),
    "background-fill-secondary-active": mix(foreground, 0.12, raised),
    "background-fill-ghost-hover": fade(accent, 0.1),
    "background-fill-ghost-active": fade(accent, 0.18),
    "background-fill-ghost-neutral-hover": fade(foreground, 0.07),
    "background-fill-ghost-neutral-active": fade(foreground, 0.13),
    "background-fill-inverse": foreground,
    "background-fill-inverse-hover": mix(foreground, 0.88, background),
    "background-fill-inverse-active": mix(foreground, 0.76, background),
    "background-fill-selected": accent,
    "background-fill-selected-hover": mix(accent, 0.88, foreground),
    "background-fill-selected-active": mix(accent, 0.76, foreground),
    ...fills("", accent, palette),
    ...fills("-neutral", mix(foreground, 0.65, background), palette),
    ...status("information", accent, palette),
    ...status("negative", palette.error, palette),
    ...status("positive", palette.ok, palette),
    ...status("warning", palette.warning, palette),
    "border-primary": mix(foreground, 0.45, background),
    "border-secondary": border,
    "border-edge": fade(foreground, 0.12),
    "focus-ring": accent,
    "focus-ring-negative": palette.error,
    "focus-ring-positive": palette.ok,
    "focus-ring-warning": palette.warning,
    "focus-halo": fade(accent, 0.35),
    "focus-halo-negative": fade(palette.error, 0.35),
    "text-primary": foreground,
    "text-secondary": readable(
      mix(foreground, 0.62, background),
      raised,
      foreground,
      TEXT_CONTRAST,
    ),
    "text-link": accent,
    "text-on-inverse-fill": background,
    "text-on-primary-fill": background,
    "text-on-secondary-fill": mix(foreground, 0.88, raised),
    "icon-on-selected-fill": background,
    ...series(palette),
    ...senders(palette),
    ...code(palette),
  };
}

export type Properties = Readonly<Record<string, string>>;

export function propertiesOf(dark: Palette, light: Palette): Properties {
  const lightColors = colorsOf(light);
  return Object.fromEntries(
    Object.entries(colorsOf(dark)).map(([token, color]) => [
      `--semantic-color-${token}`,
      `light-dark(${lightColors[token]}, ${color})`,
    ]),
  );
}
