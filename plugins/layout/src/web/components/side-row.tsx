import { type ComponentType, type ReactNode, useId } from "react";
import styles from "./side-row.module.css";

export function SideRow({
  icon: Icon,
  title,
  detail,
  onOpen,
}: {
  readonly icon: ComponentType;
  readonly title: string;
  readonly detail?: ReactNode;
  readonly onOpen: () => void;
}) {
  return (
    <button className={styles.item} onClick={onOpen} type="button">
      <span aria-hidden="true" className={styles.icon}>
        <Icon />
      </span>
      <span className={styles.name}>{title}</span>
      {detail === undefined ? null : (
        <span className={styles.detail}>{detail}</span>
      )}
    </button>
  );
}

export function SideRowGroup({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className={styles.group}>
      <h3 id={heading}>{title}</h3>
      {children}
    </section>
  );
}
