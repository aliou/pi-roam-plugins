import type { SessionId } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import {
  ComputerIcon,
  LanIcon,
  useThings,
} from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import styles from "./location-mark.module.css";

export function LocationMark({ session }: { readonly session: SessionId }) {
  const where = useConversationLocation(session, undefined);
  const machines = useMachines(session);
  const devices = useThings(session, { kind: ThisDevice });
  if (
    where.kind !== "ready" ||
    where.chosen === null ||
    machines.kind !== "ready" ||
    devices.kind !== "ready"
  )
    return null;
  const { machine, folder } = where.chosen;
  const host = machines.rows.find((row) => row.machine === machine)?.name;
  const here = devices.rows.some((row) => row.thing === machine);
  const Icon = here ? ComputerIcon : LanIcon;
  return (
    <span className={styles.mark}>
      <Icon aria-label={host} />
      <dl className={styles.card}>
        <dt>{here ? "This device" : "Host"}</dt>
        <dd>{host}</dd>
        <dt>Folder</dt>
        <dd>{folder}</dd>
      </dl>
    </span>
  );
}
