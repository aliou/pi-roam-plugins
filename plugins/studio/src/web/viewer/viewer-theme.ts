export const themeTokens = {
  canvas: "background-canvas",
  surface: "background-surface",
  control: "background-fill-secondary",
  hover: "background-fill-secondary-hover",
  text: "text-primary",
  muted: "text-secondary",
  positive: "text-positive",
  negative: "text-negative",
  border: "border-secondary",
  grid: "border-primary",
  axis: "text-warning",
  accent: "focus-ring",
} as const;

export type ViewerTheme = {
  css: Record<keyof typeof themeTokens, string>;
  scheme: "light" | "dark";
  graphics: { canvas: number; grid: number; axis: number; accent: number };
};

export function watchViewerTheme(
  node: HTMLIFrameElement,
  send: (theme: ViewerTheme) => void,
) {
  const probe = document.createElement("span");
  probe.style.display = "none";
  node.after(probe);
  const swatch = document.createElement("canvas");
  swatch.width = swatch.height = 1;
  const context = swatch.getContext("2d", { willReadFrequently: true });
  let previous = "";
  function update() {
    const style = getComputedStyle(probe);
    const css = {} as ViewerTheme["css"];
    for (const key of Object.keys(
      themeTokens,
    ) as (keyof typeof themeTokens)[]) {
      const token = `var(--semantic-color-${themeTokens[key]})`;
      probe.style.color =
        key === "axis"
          ? `color-mix(in srgb, ${token}, var(--semantic-color-focus-ring-negative) 65%)`
          : token;
      css[key] = style.color;
    }
    function rgb(color: string) {
      if (!context) return 0;
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = css.canvas;
      context.fillRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const pixel = context.getImageData(0, 0, 1, 1).data;
      return (pixel[0] ?? 0) * 65536 + (pixel[1] ?? 0) * 256 + (pixel[2] ?? 0);
    }
    const theme: ViewerTheme = {
      css,
      scheme:
        style.colorScheme.includes("dark") &&
        (!style.colorScheme.includes("light") || media.matches)
          ? "dark"
          : "light",
      graphics: {
        canvas: rgb(css.canvas),
        grid: rgb(css.grid),
        axis: rgb(css.axis),
        accent: rgb(css.accent),
      },
    };
    const next = JSON.stringify(theme);
    if (previous === next) return;
    previous = next;
    send(theme);
  }
  const media = matchMedia("(prefers-color-scheme: dark)");
  const observer = new MutationObserver(update);
  observer.observe(document.documentElement, { attributes: true });
  for (
    let ancestor = probe.parentElement;
    ancestor;
    ancestor = ancestor.parentElement
  )
    observer.observe(ancestor, { attributes: true });
  observer.observe(document.head, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
  });
  media.addEventListener("change", update);
  update();
  return () => {
    observer.disconnect();
    media.removeEventListener("change", update);
    probe.remove();
  };
}
