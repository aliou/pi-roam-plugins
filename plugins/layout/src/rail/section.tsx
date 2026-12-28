import { bool } from "@earendil-works/pi-roam/v1";
import {
  KeyboardArrowDownIcon,
  usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useId } from "react";
import { layoutWeb } from "../web-plugin.ts";
import styles from "./rail.module.css";
import { Reveal } from "./reveal.tsx";

const Folded = layoutWeb.pageSlot("section-folded", {
  initial: false,
  stored: { version: 1, schema: bool() },
});

export function Section({
  name,
  title,
  action,
  keepMounted = false,
  children,
}: {
  readonly name: string;
  readonly title: string;
  readonly action?: ReactNode;
  readonly keepMounted?: boolean;
  readonly children: ReactNode;
}) {
  const [folded, setFolded] = usePageSlot(Folded, name);
  const body = useId();
  return (
    <section
      className={styles.section}
      data-ad-section={name}
      data-folded={folded ? "" : undefined}
    >
      <header className={styles.sectionHead}>
        <button
          aria-controls={body}
          aria-expanded={!folded}
          className={styles.fold}
          onClick={() => setFolded(!folded)}
          type="button"
        >
          {title}
          <KeyboardArrowDownIcon aria-hidden="true" />
        </button>
        {action}
      </header>
      <Reveal id={body} keepMounted={keepMounted} open={!folded}>
        {children}
      </Reveal>
    </section>
  );
}
