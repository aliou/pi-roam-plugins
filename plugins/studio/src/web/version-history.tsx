import { CloseIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useMemo, useRef } from "react";
import type { Revision } from "../contract.ts";
import { messages } from "../messages.ts";
import { revisionChanges } from "./cad-revision.ts";
import styles from "./pane.module.css";

export function VersionHistory({
  id,
  rows,
  shown,
  children,
  onChoose,
  onClose,
}: {
  id: string;
  rows: readonly Revision[];
  shown: string | undefined;
  children: React.ReactNode;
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
        {rows.toReversed().map((row) => (
          <li
            key={row.task}
            className={styles.revision}
            data-viewed={row.task === shown}
          >
            <button
              type="button"
              className={styles.revisionButton}
              aria-current={row.task === shown ? "true" : undefined}
              onClick={() => onChoose(row)}
            >
              <span>{row.title}</span>
              <span className={styles.revisionTag}>
                {row.task === current
                  ? t("currentVersion", row.version)
                  : `v${row.version}`}
              </span>
            </button>
            {row.task === shown && children}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function VersionChanges({
  previous,
  before,
  after,
}: {
  previous: Revision;
  before: string | undefined;
  after: string | undefined;
}) {
  const { t } = useMessages(messages);
  const changes = useMemo(
    () => (before && after ? revisionChanges(before, after) : undefined),
    [before, after],
  );

  return (
    <div className={styles.revisionChanges}>
      <p>{t("changesSince", previous.version)}</p>
      {!changes && (
        <p role="status">
          {t(before === "" || after === "" ? "changesUnavailable" : "loading")}
        </p>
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
