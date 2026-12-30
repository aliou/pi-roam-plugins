import { SideNavigation } from "@earendil-works/elanor-react";
import { sessionOf } from "@earendil-works/pi-roam/v1";
import {
  type RailModel,
  type RailRow,
  RailRowView,
} from "@earendil-works/pi-roam/v1/web/coding";
import { useParts } from "../parts/use-parts.ts";
import styles from "./rail.module.css";

export function SessionItem({
  row,
  model,
}: {
  readonly row: RailRow;
  readonly model: RailModel;
}) {
  const statuses = useParts("session-status");
  return (
    <SideNavigation.Item
      className={styles.session}
      data-ad-session={row.workspace}
    >
      {statuses.length === 0 ? null : (
        <span className={styles.status}>
          {statuses.map(({ part, component: Status }) => (
            <Status key={part} session={sessionOf(row.workspace)} />
          ))}
        </span>
      )}
      <RailRowView model={model} row={row} />
    </SideNavigation.Item>
  );
}
