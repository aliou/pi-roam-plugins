import { IconButton } from "@earendil-works/elanor-react";
import { CloseIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { Pane } from "@earendil-works/pi-roam/v1/web/layout";
import { messages } from "../../messages.ts";
import styles from "./side-tab.module.css";
import { useKeepInView } from "./use-keep-in-view.ts";

const MIDDLE_BUTTON = 1;

type TabProps = {
  readonly view: Pane;
  readonly active: boolean;
  readonly pending: boolean;
  readonly onShow: () => void;
  readonly onKeep: () => void;
  readonly onClose: () => void;
};

export function SideTab({
  view,
  active,
  pending,
  onShow,
  onKeep,
  onClose,
}: TabProps) {
  const { t } = useMessages(messages);
  const tab = useKeepInView(active);
  return (
    <div
      className={styles.tab}
      data-active={active ? "" : undefined}
      data-pane-tab={view.pane}
      data-pending={pending ? "" : undefined}
      ref={tab}
    >
      <button
        aria-selected={active}
        data-ad-tab={view.pane}
        onAuxClick={(event) => {
          if (event.button === MIDDLE_BUTTON) onClose();
        }}
        onClick={onShow}
        onDoubleClick={onKeep}
        role="tab"
        tabIndex={active ? 0 : -1}
        title={view.title}
        type="button"
      >
        {view.title}
        {view.unseen ? (
          <span aria-label={t("unseen")} className={styles.unseen} role="img" />
        ) : null}
      </button>
      <IconButton
        aria-label={t("closeView", view.title)}
        className={styles.close}
        density="compact"
        hierarchy="tertiary"
        onClick={onClose}
      >
        <CloseIcon />
      </IconButton>
    </div>
  );
}
