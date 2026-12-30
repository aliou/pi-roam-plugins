import { type Pane, PaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import type { PointerEvent } from "react";
import styles from "./pane-body.module.css";

export function PaneBody({
  pane,
  shown,
  visible,
  onPointerDown,
}: {
  readonly pane: Pane;
  readonly shown: boolean;
  readonly visible: boolean;
  readonly onPointerDown: (event: PointerEvent) => void;
}) {
  return (
    <div
      className={styles.view}
      data-pane-body={pane.pane}
      hidden={!shown}
      onPointerDown={onPointerDown}
      tabIndex={-1}
    >
      {pane.header}
      <PaneShown value={visible}>{pane.content}</PaneShown>
    </div>
  );
}
