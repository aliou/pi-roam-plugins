import { type RefObject, useEffect, useRef } from "react";

export function useKeepInView(
  active: boolean,
): RefObject<HTMLDivElement | null> {
  const tab = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = tab.current;
    const strip = element?.parentElement;
    if (!active || !element || !strip) return;
    const observer = new ResizeObserver(() =>
      element.scrollIntoView({ block: "nearest", inline: "nearest" }),
    );
    observer.observe(strip);
    return () => observer.disconnect();
  }, [active]);
  return tab;
}
