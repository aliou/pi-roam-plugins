import { useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import type { KeyboardEvent, PointerEvent, RefObject } from "react";
import { messages } from "../messages.ts";
import styles from "./main-and-side.module.css";
import { MAX_SHARE, MIN_SHARE, SideShare } from "./side-slots.ts";

const STEP = 2;

function within(share: number): number {
  return Math.min(MAX_SHARE, Math.max(MIN_SHARE, Math.round(share)));
}

export function Divider({
  root,
}: {
  readonly root: RefObject<HTMLDivElement | null>;
}) {
  const { t } = useMessages(messages);
  const [share, setShare] = usePageSlot(SideShare);
  const shareAt = (event: PointerEvent) => {
    if (root.current === null) return share;
    const box = root.current.getBoundingClientRect();
    return within(((box.right - event.clientX) / box.width) * 100);
  };
  const drag = (event: PointerEvent) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    root.current?.style.setProperty("--side-share", `${shareAt(event)}%`);
  };
  const step = (event: KeyboardEvent) => {
    const direction = { ArrowLeft: 1, ArrowRight: -1 }[event.key];
    if (direction === undefined) return;
    event.preventDefault();
    setShare(within(share + direction * STEP));
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: a focusable separator is the ARIA pattern for a splitter
    <div
      aria-label={t("resizeSide")}
      aria-orientation="vertical"
      aria-valuemax={MAX_SHARE}
      aria-valuemin={MIN_SHARE}
      aria-valuenow={share}
      className={styles.divider}
      onKeyDown={step}
      onPointerDown={(event) =>
        event.currentTarget.setPointerCapture(event.pointerId)
      }
      onPointerMove={drag}
      onPointerUp={(event) => setShare(shareAt(event))}
      role="separator"
      tabIndex={0}
    />
  );
}
