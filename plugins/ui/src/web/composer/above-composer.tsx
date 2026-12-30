import { createPortal, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useContext } from "react";
import type { SessionPlaceProps } from "../../contract.web.ts";
import { TitleSlot } from "../panes/title-slot.ts";
import { useParts } from "../parts/use-parts.ts";
import { SideMenu } from "../side-items/side-menu.tsx";
import { SideStart } from "../side-items/side-start.tsx";
import styles from "./above-composer.module.css";

const INFO = ["info"] as const;

function SessionTitle({ session }: SessionPlaceProps) {
  const slot = useContext(TitleSlot);
  const hold = useWorkspace(session, INFO);
  if (hold.kind !== "ready" || !slot) return null;
  return createPortal(<h1>{hold.held.data.info.name}</h1>, slot);
}

export function AboveComposer({ session }: SessionPlaceProps) {
  const parts = useParts("above-composer");
  return (
    <>
      <SessionTitle session={session} />
      <SideMenu session={session} />
      <SideStart session={session} />
      <div className={styles.above} data-coding-here="">
        {parts.map(({ part, component: Part }) => (
          <Part key={part} session={session} />
        ))}
      </div>
    </>
  );
}
