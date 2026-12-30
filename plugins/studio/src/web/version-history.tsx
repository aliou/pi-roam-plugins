import { CloseIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useLayoutEffect, useMemo, useRef } from "react";
import type { Revision } from "../contract.ts";
import { messages } from "../messages.ts";
import { revisionChanges } from "./cad-revision.ts";
import styles from "./pane.module.css";

export function VersionHistory({
  id,
  rows,
  shown,
  sources,
  comparison,
  onChoose,
  onClose,
}: {
  id: string;
  rows: readonly Revision[];
  shown: string | undefined;
  sources: ReadonlyMap<string, string>;
  comparison: ReactNode;
  onChoose: (row: Revision) => void;
  onClose: () => void;
}) {
  const { t } = useMessages(messages);
  const close = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => close.current?.focus(), []);
  const current = rows.at(-1)?.task;

  return (
    <section
      id={id}
      className={`${styles.panel} ${styles.history}`}
      role="dialog"
      aria-label={t("history")}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className={styles.panelTitle}>
        <h2>{t("history")}</h2>
        <button
          ref={close}
          type="button"
          aria-label={t("closeHistory")}
          onClick={onClose}
        >
          <CloseIcon aria-hidden="true" />
        </button>
      </div>
      <ol className={styles.revisions}>
        {rows.toReversed().map((row, i) => {
          const previous = rows[rows.length - i - 2];
          return (
            <HistoryRow
              key={row.task}
              row={row}
              previous={previous}
              before={previous && sources.get(previous.task)}
              after={sources.get(row.task)}
              current={row.task === current}
              shown={row.task === shown}
              comparison={row.task === shown ? comparison : null}
              onChoose={onChoose}
            />
          );
        })}
      </ol>
    </section>
  );
}

type Changes = ReturnType<typeof revisionChanges>;

function HistoryRow({
  row,
  previous,
  before,
  after,
  current,
  shown,
  comparison,
  onChoose,
}: {
  row: Revision;
  previous: Revision | undefined;
  before: string | undefined;
  after: string | undefined;
  current: boolean;
  shown: boolean;
  comparison: ReactNode;
  onChoose: (row: Revision) => void;
}) {
  const { t } = useMessages(messages);
  const changes = useMemo(
    () => (before && after ? revisionChanges(before, after) : undefined),
    [before, after],
  );

  return (
    <li className={styles.revision} data-viewed={shown}>
      <button
        type="button"
        className={styles.revisionButton}
        aria-current={shown ? "true" : undefined}
        aria-expanded={previous ? shown : undefined}
        onClick={() => onChoose(row)}
      >
        <span>
          {row.title}
          {changes && (
            <span className={styles.revisionSummary}>
              <ChangeSummary changes={changes} />
            </span>
          )}
        </span>
        <span className={styles.revisionTag}>
          {current ? t("currentVersion", row.version) : `v${row.version}`}
        </span>
      </button>
      {shown && previous && (
        <VersionChanges
          version={previous.version}
          changes={changes}
          unavailable={before === "" || after === ""}
          comparison={comparison}
        />
      )}
    </li>
  );
}

function ChangeSummary({ changes }: { changes: Changes }) {
  const { t } = useMessages(messages);
  if (changes.kind === "source") return t("sourceChanged");
  if (changes.kind === "unchanged") return t("noSourceChanges");
  const { files, entry } = changes;
  const first = files[0];
  if (!first) return entry ? t("entryChanged", entry) : t("noSourceChanges");
  if (files.length === 1 && !entry) {
    if (first.edits.length === 1) {
      const { label, before, value, unit } = first.edits[0];
      return t("parameterDelta", label, before, value, unit);
    }
    if (!first.edits.length)
      return t("fileChange", t(first.status), first.name);
  }
  const count = files.reduce((total, { edits }) => total + edits.length, 0);
  return count
    ? `${t("filesChanged", files.length)} · ${t("parameterChanges", count)}`
    : t("filesChanged", files.length);
}

function VersionChanges({
  version,
  changes,
  unavailable,
  comparison,
}: {
  version: number;
  changes: Changes | undefined;
  unavailable: boolean;
  comparison: ReactNode;
}) {
  const { t } = useMessages(messages);
  return (
    <div className={styles.revisionChanges}>
      <p>{t("changesSince", version)}</p>
      {comparison}
      {!changes && (
        <p role="status">{t(unavailable ? "changesUnavailable" : "loading")}</p>
      )}
      {changes?.kind === "source" && <p>{t("sourceChanged")}</p>}
      {changes?.kind === "unchanged" && <p>{t("noSourceChanges")}</p>}
      {changes?.kind === "project" && (
        <>
          {changes.entry && <p>{t("entryChanged", changes.entry)}</p>}
          {changes.files.map(({ name, status, edits }) =>
            edits.length ? (
              <details key={name} open>
                <summary>
                  {name} <span>{t("parameterChanges", edits.length)}</span>
                </summary>
                <ul>
                  {edits.map(({ name, label, before, value, unit }) => (
                    <li key={name}>
                      {t("parameterDelta", label, before, value, unit)}
                    </li>
                  ))}
                </ul>
              </details>
            ) : (
              <p className={styles.fileChange} key={name}>
                {name} <span>{t(status)}</span>
              </p>
            ),
          )}
          {!changes.files.length && !changes.entry && (
            <p>{t("noSourceChanges")}</p>
          )}
        </>
      )}
    </div>
  );
}
