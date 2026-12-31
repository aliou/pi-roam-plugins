import {
  groupOf,
  type Pane,
  type PaneEdit,
  type PaneId,
  type PaneNode,
} from "@earendil-works/pi-roam/v1/web/layout";
import { type PointerEvent, useRef, useState } from "react";

type Drop = {
  readonly over: PaneId;
  readonly after: boolean;
};

export function sideMove(
  tree: PaneNode,
  views: readonly Pane[],
  pane: PaneId,
  drop: Drop,
): PaneEdit | undefined {
  const ordered = views.filter((view) => view.pane !== pane);
  const over = ordered.findIndex((view) => view.pane === drop.over);
  const before = drop.after ? ordered[over + 1]?.pane : ordered[over]?.pane;
  const anchor = before ?? ordered.at(-1)?.pane ?? drop.over;
  const paneGroup = groupOf(tree, anchor)?.paneGroup;
  if (over < 0 || paneGroup === undefined) return undefined;
  const current = views.findIndex((view) => view.pane === pane);
  const target = drop.after ? over + 1 : over;
  if (current === target) return undefined;
  return { kind: "move", pane, paneGroup, before: before ?? null };
}

export function useSideDrag({
  tree,
  views,
  onChange,
}: {
  readonly tree: PaneNode;
  readonly views: readonly Pane[];
  readonly onChange: (edit: PaneEdit) => void;
}) {
  const [dragging, setDragging] = useState<PaneId>();
  const [drop, setDrop] = useState<Drop>();
  const dropped = useRef<Drop | undefined>(undefined);
  const drag = (pane: PaneId, event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const start = { x: event.clientX, y: event.clientY };
    const target = event.currentTarget;
    if (!(target instanceof HTMLElement)) return;
    let moved = false;
    const move = (next: globalThis.PointerEvent) => {
      if (
        !moved &&
        Math.hypot(next.clientX - start.x, next.clientY - start.y) < 4
      )
        return;
      moved = true;
      setDragging(pane);
      const over = document
        .elementsFromPoint(next.clientX, next.clientY)
        .map((element) => element.closest<HTMLElement>("[data-pane-tab]"))
        .find((element) => {
          const id = element?.dataset.paneTab;
          return id !== undefined && id !== pane;
        });
      if (over == null) return;
      const box = over.getBoundingClientRect();
      const after = next.clientX > box.left + box.width / 2;
      dropped.current = { over: over.dataset.paneTab as PaneId, after };
      setDrop(dropped.current);
    };
    const finish = (next: globalThis.PointerEvent) => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", finish);
      target.removeEventListener("pointercancel", cancel);
      if (moved) {
        const swallow = (click: MouseEvent) => {
          click.preventDefault();
          click.stopPropagation();
        };
        target.addEventListener("click", swallow, {
          capture: true,
          once: true,
        });
      }
      if (next.type === "pointerup" && dropped.current !== undefined) {
        const edit = sideMove(tree, views, pane, dropped.current);
        if (edit !== undefined) onChange(edit);
      }
      dropped.current = undefined;
      setDragging(undefined);
      setDrop(undefined);
    };
    const cancel = (next: globalThis.PointerEvent) => finish(next);
    target.setPointerCapture(event.pointerId);
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", finish);
    target.addEventListener("pointercancel", cancel);
  };
  const insertBefore =
    dragging === undefined || drop === undefined
      ? undefined
      : drop.after
        ? (views[views.findIndex(({ pane }) => pane === drop.over) + 1]?.pane ??
          null)
        : drop.over;
  return { drag, insertBefore };
}
