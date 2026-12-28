import { type ReactNode, useState } from "react";
import styles from "./reveal.module.css";

export function Reveal({
  open,
  id,
  keepMounted = false,
  children,
}: {
  readonly open: boolean;
  readonly id?: string;
  readonly keepMounted?: boolean;
  readonly children: ReactNode;
}) {
  const [opened, setOpened] = useState(open || keepMounted);
  if (open && !opened) setOpened(true);
  return (
    <div className={styles.reveal} data-open={open ? "" : undefined} id={id}>
      <div>{opened ? children : null}</div>
    </div>
  );
}
