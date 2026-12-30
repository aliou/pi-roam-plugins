import { useLayoutEffect, useState } from "react";
import type { IconColors } from "./icon.ts";

const ACCENT = "var(--semantic-color-text-link)";
const CANVAS = "var(--semantic-color-background-canvas)";

export function useIconColors(dot: string): IconColors | undefined {
  const [colors, setColors] = useState<IconColors>();
  useLayoutEffect(() => {
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const read = () => {
      const probe = document.body.appendChild(document.createElement("span"));
      const resolve = (color: string) => {
        probe.style.color = color;
        return getComputedStyle(probe).color;
      };
      setColors({
        face: resolve(`color-mix(in oklab, ${ACCENT} 55%, ${CANVAS})`),
        edges: resolve(ACCENT),
        ring: resolve(CANVAS),
        dot: dot && resolve(dot),
      });
      probe.remove();
    };
    read();
    const theme = new MutationObserver(read);
    theme.observe(document.documentElement, { attributes: true });
    scheme.addEventListener("change", read);
    return () => {
      theme.disconnect();
      scheme.removeEventListener("change", read);
    };
  }, [dot]);
  return colors;
}
