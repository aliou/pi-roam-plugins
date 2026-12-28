import { useContext, useId } from "react";
import type { SideGroupProps } from "../contract.web.ts";
import { AddMenuGroup } from "../menu/add-menu.tsx";
import { InSideMenu } from "./side-slots.ts";
import styles from "./side-start.module.css";

export function SideGroupView(props: SideGroupProps) {
  const inMenu = useContext(InSideMenu);
  return inMenu ? <AddMenuGroup {...props} /> : <StartGroup {...props} />;
}

function StartGroup({ title, children }: SideGroupProps) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className={styles.group}>
      <h3 id={heading}>{title}</h3>
      {children}
    </section>
  );
}
