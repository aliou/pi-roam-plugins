import { createPortal } from "@earendil-works/pi-roam/v1/web";
import { PaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import { type Ref, useContext } from "react";
import type { SessionPlaceProps } from "../../contract.web.ts";
import { SideParts } from "./side-parts.tsx";
import { SideSlots } from "./side-places.ts";
import styles from "./side-start.module.css";
import { StartArtifacts } from "./start-artifacts.tsx";

export function SideStart({ session }: SessionPlaceProps) {
  const { start, open } = useContext(SideSlots);
  if (start === null) return null;
  return createPortal(
    <PaneShown value={open}>
      <div className={styles.items}>
        <StartArtifacts />
        <SideParts session={session} />
      </div>
    </PaneShown>,
    start,
  );
}

export function SideStartPlace({ ref }: { readonly ref: Ref<HTMLDivElement> }) {
  return <div className={styles.start} ref={ref} />;
}
