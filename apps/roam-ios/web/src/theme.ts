import { contrast, mix, readable } from "@aliou/pi-roam-senzu/color";
import { colorsOf } from "@aliou/pi-roam-senzu/tokens";
import {
  DARK_VARIANTS,
  Dark,
  LIGHT_VARIANTS,
  Light,
} from "@aliou/pi-roam-senzu/variants";

export const themeKeys = {
  dark: Dark.name,
  light: Light.name,
  appearance: "pi.chrome.theme",
};

type Palette = (typeof DARK_VARIANTS)[number] | (typeof LIGHT_VARIANTS)[number];

export function shellColors(palette: Palette) {
  const tokens = colorsOf(palette);
  const canvas = tokens["background-canvas"];
  const preferredRaised =
    palette.appearance === "dark"
      ? tokens["background-fill-secondary-hover"]
      : mix(palette.background, 0.5, "#ffffff");
  const raised =
    contrast(canvas, preferredRaised) >= 1.1
      ? preferredRaised
      : readable(canvas, canvas, palette.foreground, 1.1);
  const ink = (token: string) =>
    readable(tokens[token], raised, palette.foreground, 4.5);
  return {
    canvas,
    surface: tokens["background-surface"],
    raised,
    text: ink("text-primary"),
    secondary: ink("text-secondary"),
    border: tokens["border-secondary"],
    accent: ink("background-fill-primary"),
    information: ink("text-information"),
    positive: ink("text-positive"),
    negative: ink("text-negative"),
    warning: ink("text-warning"),
    onAccent: tokens["text-on-primary-fill"],
  };
}

type Saved = { readonly version: number; readonly value: unknown } | undefined;

export function resolveTheme(dark?: Saved, light?: Saved, appearance?: Saved) {
  const value = appearance?.version === 1 ? appearance.value : undefined;
  const mode = value === "light" || value === "dark" ? value : "system";
  const darkPalette =
    DARK_VARIANTS.find(
      ({ key }) => key === dark?.value && dark.version === Dark.version,
    ) ?? DARK_VARIANTS[0];
  const lightPalette =
    LIGHT_VARIANTS.find(
      ({ key }) => key === light?.value && light.version === Light.version,
    ) ?? LIGHT_VARIANTS[0];
  return {
    mode,
    darkVariant: darkPalette.key,
    lightVariant: lightPalette.key,
    hasSenzu:
      dark?.version === Dark.version && light?.version === Light.version,
    darkOptions: DARK_VARIANTS.map(({ key, name }) => ({ key, name })),
    lightOptions: LIGHT_VARIANTS.map(({ key, name }) => ({ key, name })),
    dark: shellColors(darkPalette),
    light: shellColors(lightPalette),
  };
}

export type ShellTheme = ReturnType<typeof resolveTheme>;

export function applyTheme(theme: ShellTheme, root = document.documentElement) {
  root.style.colorScheme = theme.mode === "system" ? "light dark" : theme.mode;
  for (const [role, light] of Object.entries(theme.light)) {
    const dark = theme.dark[role as keyof ShellTheme["dark"]];
    root.style.setProperty(`--roam-${role}`, `light-dark(${light}, ${dark})`);
  }
}
