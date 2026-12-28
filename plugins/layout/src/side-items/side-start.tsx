import { createPortal } from "@earendil-works/pi-roam/v1/web";
import { PaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import { useContext } from "react";
import type { SessionPlaceProps } from "../contract.web.ts";
import { SideParts } from "./side-parts.tsx";
import { SideSlots } from "./side-slots.ts";
import styles from "./side-start.module.css";

export function SideStart({ session }: SessionPlaceProps) {
  const { start, open } = useContext(SideSlots);
  if (start === null) return null;
  return createPortal(
    <PaneShown value={open}>
      <div className={styles.items}>
        <SideParts session={session} />
      </div>
    </PaneShown>,
    start,
  );
}
