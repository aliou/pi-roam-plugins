import type { SessionId } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import {
  ComputerIcon,
  LanIcon,
  useThings,
} from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useState } from "react";
import { createPortal } from "react-dom";
import styles from "./location-mark.module.css";

export function LocationMark({ session }: { readonly session: SessionId }) {
  const where = useConversationLocation(session, undefined);
  const machines = useMachines(session);
  const devices = useThings(session, { kind: ThisDevice });
  const [card, setCard] = useState<{ x: number; y: number } | null>(null);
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
  const show = (element: HTMLElement) => {
    const box = element.getBoundingClientRect();
    setCard({ x: box.left + box.width / 2, y: box.bottom + 6 });
  };
  return (
    <span
      className={styles.mark}
      role="img"
      aria-label={host}
      onMouseEnter={(event) => show(event.currentTarget)}
      onMouseLeave={() => setCard(null)}
    >
      <Icon />
      {card === null
        ? null
        : createPortal(
            <dl
              className={styles.card}
              style={{ left: card.x, top: card.y }}
              onMouseEnter={() => setCard((now) => now)}
              onMouseLeave={() => setCard(null)}
            >
              <dt>{here ? "This device" : "Host"}</dt>
              <dd>{host}</dd>
              <dt>Folder</dt>
              <dd>{folder}</dd>
            </dl>,
            document.body,
          )}
    </span>
  );
}
