import {
  CommandScopeProvider,
  type ElementCommandScope,
} from "@earendil-works/pi-roam/v1/web/kit";
import { type Pane, PaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import { type PointerEvent, useCallback, useState } from "react";
import styles from "./pane-body.module.css";
import { SelectAllCommand } from "./select-all.tsx";

export function PaneBody({
  pane,
  shown,
  visible,
  onPointerDown,
  scope,
}: {
  readonly pane: Pane;
  readonly shown: boolean;
  readonly visible: boolean;
  readonly onPointerDown: (event: PointerEvent) => void;
  readonly scope: ElementCommandScope;
}) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      setElement(node);
      return scope.ref(node);
    },
    [scope],
  );
  return (
    <CommandScopeProvider scope={scope}>
      <div
        className={styles.view}
        data-pane-body={pane.pane}
        hidden={!shown}
        onPointerDown={onPointerDown}
        ref={attach}
        tabIndex={-1}
      >
        {pane.header}
        <PaneShown value={visible}>{pane.content}</PaneShown>
        {element === null ? null : <SelectAllCommand pane={element} />}
      </div>
    </CommandScopeProvider>
  );
}
