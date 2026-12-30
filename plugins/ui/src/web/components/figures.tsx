import type { ReactNode } from "react";
import styles from "./figures.module.css";

export type FigurePart = {
  readonly kind: "read" | "written" | "input" | "output";
  readonly label: string;
  readonly value: number;
  readonly shown: string;
};

type FigureRow = {
  readonly label: string;
  readonly value: ReactNode;
  readonly note?: string;
  readonly kind?: FigurePart["kind"];
};

export type FigureSectionProps = {
  readonly title: ReactNode;
  readonly figure: string;
  readonly parts: readonly FigurePart[];
  readonly whole: number;
  readonly foot: FigureRow;
};

export function FigureSection({
  title,
  figure,
  parts,
  whole,
  foot,
}: FigureSectionProps) {
  const rows = parts.map(({ kind, label, shown }) => ({
    kind,
    label,
    value: shown,
  }));
  return (
    <section className={styles.section}>
      <header className={styles.head}>
        {title}
        <span>{figure}</span>
      </header>
      <span aria-hidden="true" className={styles.bar}>
        {parts
          .filter(({ value }) => value > 0)
          .map(({ kind, value }) => (
            <span
              data-part={kind}
              key={kind}
              style={{ inlineSize: `${(value / whole) * 100}%` }}
            />
          ))}
      </span>
      <FigureRows rows={[...rows, foot]} />
    </section>
  );
}

export function FigureRows({ rows }: { readonly rows: readonly FigureRow[] }) {
  return (
    <dl className={styles.rows}>
      {rows.map(({ kind, label, value, note }) => (
        <div data-part={kind} key={label}>
          <dt>{label}</dt>
          <dd>
            {value}
            {note === undefined ? null : <small> {note}</small>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
