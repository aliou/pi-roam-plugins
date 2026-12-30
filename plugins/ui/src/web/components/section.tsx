import { KeyboardArrowDownIcon } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useId } from "react";
import { Reveal } from "./reveal.tsx";
import styles from "./section.module.css";

export type SectionProps = {
  readonly name: string;
  readonly title: string;
  readonly action?: ReactNode;
  readonly keepMounted?: boolean;
  readonly children: ReactNode;
  readonly folded: boolean;
  readonly onFold: (folded: boolean) => void;
};

export function Section({
  name,
  title,
  action,
  keepMounted = false,
  folded,
  onFold,
  children,
}: SectionProps) {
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
          onClick={() => onFold(!folded)}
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
