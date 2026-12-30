const graphicsTokens = {
  canvas: "--semantic-color-background-canvas",
  grid: "--semantic-color-border-primary",
  axis: "--semantic-color-icon-secondary",
  selection: "--semantic-color-border-information",
} as const;

export const themeTokens = [
  ...Object.values(graphicsTokens),
  "--semantic-color-background-surface",
  "--semantic-color-background-fill-secondary",
  "--semantic-color-background-fill-ghost-neutral-hover",
  "--semantic-color-background-fill-ghost-neutral-active",
  "--semantic-color-background-fill-selected",
  "--semantic-color-border-edge",
  "--semantic-color-border-secondary",
  "--semantic-color-focus-ring",
  "--semantic-color-icon-primary",
  "--semantic-color-icon-information",
  "--semantic-color-text-on-secondary-fill",
  "--semantic-color-text-primary",
  "--semantic-color-text-secondary",
  "--semantic-dimension-radius-small",
  "--semantic-dimension-radius-medium",
  "--semantic-dimension-size-icon",
  "--semantic-dimension-size-small",
  "--semantic-dimension-space-padding-xx-small",
  "--semantic-shadow-popup",
  "--semantic-typography-ui-secondary",
  "--semantic-typography-ui-tertiary",
] as const;

export type ViewerTheme = {
  css: Partial<Record<(typeof themeTokens)[number], string>>;
  scheme: "light" | "dark";
  graphics: Record<keyof typeof graphicsTokens, number>;
};

export function watchViewerTheme(
  node: HTMLIFrameElement,
  send: (theme: ViewerTheme) => void,
) {
  const probe = document.createElement("span");
  probe.style.display = "none";
  probe.style.backgroundColor = `var(${graphicsTokens.canvas}, Canvas)`;
  probe.style.borderTopColor = `var(${graphicsTokens.grid}, GrayText)`;
  probe.style.color = `var(${graphicsTokens.axis}, GrayText)`;
  probe.style.outlineColor = `var(${graphicsTokens.selection}, Highlight)`;
  node.after(probe);
  const swatch = document.createElement("canvas");
  swatch.width = swatch.height = 1;
  const context = swatch.getContext("2d", { willReadFrequently: true });
  let previous = "";
  function update() {
    const style = getComputedStyle(probe);
    const css: ViewerTheme["css"] = {};
    for (const token of themeTokens) {
      const value = style.getPropertyValue(token).trim();
      if (value) css[token] = value;
    }
    function rgb(color: string) {
      if (!context) return 0;
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = style.backgroundColor;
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
        canvas: rgb(style.backgroundColor),
        grid: rgb(style.borderTopColor),
        axis: rgb(style.color),
        selection: rgb(style.outlineColor),
      },
    };
    const next = JSON.stringify(theme);
    if (previous === next) return;
    previous = next;
    send(theme);
  }
  const media = matchMedia("(prefers-color-scheme: dark)");
  const observer = new MutationObserver(update);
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
  document.head.addEventListener("load", update, true);
  media.addEventListener("change", update);
  update();
  return () => {
    observer.disconnect();
    document.head.removeEventListener("load", update, true);
    media.removeEventListener("change", update);
    probe.remove();
  };
}
