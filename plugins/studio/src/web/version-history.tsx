import { Button } from "@earendil-works/elanor-react";
import {
  CheckIcon,
  ExpandMoreIcon,
  Menu,
  type Popup,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type Ref, useId, useMemo } from "react";
import type { Revision } from "../contract.ts";
import { messages } from "../messages.ts";
import { previousSavedRevision } from "./cad-comparison.ts";
import { revisionChanges } from "./cad-revision.ts";
import styles from "./pane.module.css";

export function VersionHistory({
  popup,
  trigger,
  rows,
  latest,
  shown,
  viewingLatest,
  sources,
  compareVersion,
  onCompare,
  onChoose,
}: {
  popup: Popup;
  trigger: Ref<HTMLButtonElement>;
  rows: readonly Revision[];
  latest: Revision;
  shown: Revision | undefined;
  viewingLatest: boolean;
  sources: ReadonlyMap<string, string>;
  compareVersion: number | undefined;
  onCompare: () => void;
  onChoose: (task: string) => void;
}) {
  const { t } = useMessages(messages);
  const title = shown ? t("versionHistory", shown.version) : t("history");
  const latestLabel = t("latestVersion", latest.version);
  const compareLabel =
    compareVersion === undefined
      ? undefined
      : t("compareVersion", compareVersion);
  return (
    <Menu.Root modal={false} popup={popup}>
      <Menu.Trigger
        aria-label={title}
        render={
          <Button
            ref={trigger}
            className={styles.version}
            density="compact"
            hierarchy="tertiary"
            iconEnd={<ExpandMoreIcon aria-hidden="true" />}
          />
        }
      >
        {viewingLatest ? latestLabel : shown ? `v${shown.version}` : title}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4}>
          <Menu.Popup className={styles.history} aria-label={t("history")}>
            <RevisionChoice
              label={latestLabel}
              current={viewingLatest}
              row={latest}
              rows={rows}
              sources={sources}
              onChoose={() => onChoose("")}
            />
            {rows
              .toReversed()
              .map((row) =>
                row === latest && (viewingLatest || shown !== row) ? null : (
                  <RevisionChoice
                    key={row.task}
                    label={`v${row.version}`}
                    current={!viewingLatest && shown === row}
                    row={row}
                    rows={rows}
                    sources={sources}
                    onChoose={() => onChoose(row.task)}
                  />
                ),
              )}
            {compareLabel && (
              <>
                <Menu.Separator />
                <Menu.Item aria-label={compareLabel} onClick={onCompare}>
                  {compareLabel}
                </Menu.Item>
              </>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function RevisionChoice({
  label,
  current,
  row,
  rows,
  sources,
  onChoose,
}: {
  label: string;
  current: boolean;
  row: Revision;
  rows: readonly Revision[];
  sources: ReadonlyMap<string, string>;
  onChoose: () => void;
}) {
  const previous = previousSavedRevision(rows, row);
  const before = previous && sources.get(previous.task);
  const after = sources.get(row.task);
  const summary = useId();
  const changes = useMemo(
    () => (before && after ? revisionChanges(before, after) : null),
    [before, after],
  );
  return (
    <Menu.Item
      aria-label={label}
      aria-describedby={changes ? summary : undefined}
      aria-current={current ? "true" : undefined}
      endAdornment={current && <CheckIcon aria-hidden="true" />}
      onClick={onChoose}
    >
      {label}
      {previous && (
        <span id={summary} className={styles.revisionSummary}>
          {changes && <ChangeSummary changes={changes} />}
        </span>
      )}
    </Menu.Item>
  );
}

function ChangeSummary({
  changes,
}: {
  changes: ReturnType<typeof revisionChanges>;
}) {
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
