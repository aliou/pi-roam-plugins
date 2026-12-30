import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { ChangesPaneToken } from "@earendil-works/pi-roam/v1/web/vcs";
import { useContext } from "react";
import type { SessionPlaceProps } from "../../../contract.web.ts";
import { messages } from "../../../messages.ts";
import { InSideMenu } from "../side-places.ts";
import { countChanges } from "./changes.ts";
import styles from "./changes-item.module.css";
import { useChanges } from "./use-changes.ts";
import { ViewItem } from "./view-item.tsx";

export function ChangesItem({ session }: SessionPlaceProps) {
  const { t } = useMessages(messages);
  const inMenu = useContext(InSideMenu);
  const changes = useChanges(session);
  if (changes === undefined) return null;
  const { files, additions, deletions } = countChanges(changes);
  if (files === 0)
    return inMenu ? <ViewItem part={ChangesPaneToken.part} /> : null;
  return (
    <ViewItem
      detail={
        <>
          {t("changedFiles", files)}
          <span className={styles.added}>+{additions}</span>
          <span className={styles.removed}>−{deletions}</span>
        </>
      }
      part={ChangesPaneToken.part}
    />
  );
}
