import {
  CloseIcon,
  EditIcon,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import {
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Revision } from "../contract.ts";
import { messages } from "../messages.ts";
import type { Project } from "../project.ts";
import type { CadComparison } from "./cad-comparison.ts";
import { CadDownloads } from "./cad-downloads.tsx";
import {
  type CadInputs,
  noInputs,
  type ParameterEdit,
  parameterKey,
} from "./cad-draft.ts";
import { changeName } from "./change-composer.ts";
import { useCompile } from "./compile.ts";
import styles from "./pane.module.css";
import { PaneViewer } from "./pane-viewer.tsx";
import { useCadComparison } from "./use-cad-comparison.ts";
import { useCadPreview } from "./use-cad-preview.ts";

export function CadEditor({
  project,
  comparison,
  name,
  header,
  apply,
  change,
  inputs,
  parametersOpen,
  showParameters,
  onInputs,
  onSaved,
}: {
  project: Project;
  comparison: CadComparison | null;
  name: string;
  header: (actions: ReactNode) => ReactNode;
  apply:
    | ((edits: ParameterEdit[]) => Promise<Revision | undefined>)
    | undefined;
  change:
    | {
        blocked: string | undefined;
        draft: (partName: string | undefined, unsaved: boolean) => boolean;
      }
    | undefined;
  inputs: CadInputs;
  parametersOpen: boolean;
  showParameters: (open: boolean) => void;
  onInputs: (inputs: CadInputs) => void;
  onSaved: (revision: Revision) => void;
}) {
  const { t } = useMessages(messages);
  const compile = useCompile();
  const preview = useCadPreview(compile, project, inputs);
  const { draft, valid, failed, current, pending } = preview;
  const savedParts =
    current && valid?.project === project && !valid.modified
      ? valid.output.parts
      : null;
  const wipe = useCadComparison(comparison, savedParts, compile);
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [changeFailed, setChangeFailed] = useState(false);
  const [focusParts, setFocusParts] = useState<(() => void) | null>(null);
  const id = useId();
  const dockStatusId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const canEdit = Boolean(apply && preview.fields.length);
  const open = parametersOpen && canEdit;
  useLayoutEffect(() => {
    if (open) close.current?.focus();
  }, [open]);
  useEffect(() => {
    if (open || !restoreFocus.current) return;
    restoreFocus.current = false;
    if (focusParts) focusParts();
    else trigger.current?.focus();
  }, [open, focusParts]);
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const part = valid?.output.parts.find(({ id }) => id === picked);
  if (valid && picked !== null && !part) setPicked(null);
  const savedPart = preview.savedParts?.find(({ id }) => id === picked);
  const duplicatePart =
    savedPart &&
    preview.savedParts?.some(
      ({ id, name }) =>
        id !== savedPart.id && changeName(name) === changeName(savedPart.name),
    );
  const changeBlocked =
    change &&
    (change.blocked ??
      (duplicatePart
        ? t("changeDuplicatePart")
        : picked !== null && !savedPart
          ? t("changeMissingPart")
          : undefined));
  const changed = draft.kind === "ready" && draft.edits.length > 0;
  const invalid = draft.kind !== "ready";
  const detail =
    draft.kind === "invalid"
      ? `${draft.field.label}: ${draft.field.min}–${draft.field.max} ${draft.field.unit}`
      : draft.kind === "error"
        ? draft.detail
        : draft.kind === "tooManyEdits"
          ? t("tooManyEdits")
          : failed?.detail;
  const statusMessage = (
    [
      [saving, "saving"],
      [saveFailed, "saveFailedShort"],
      [pending, "compiling"],
      [invalid, "invalidDraft"],
      [failed !== undefined, "previewFailed"],
      [changed, "previewUnsaved"],
    ] as const
  ).find(([show]) => show)?.[1];
  const status = statusMessage && t(statusMessage);
  const dockStatus =
    changeBlocked ??
    (change && changeFailed ? t("changeNotDrafted") : apply && status);

  function draftChange() {
    if (change && !changeBlocked)
      setChangeFailed(!change.draft(savedPart?.name, changed || invalid));
  }

  function closeParameters() {
    restoreFocus.current = true;
    showParameters(false);
  }

  async function save() {
    if (!apply || draft.kind !== "ready" || !changed || !current || saving)
      return;
    setSaving(true);
    setSaveFailed(false);
    try {
      const saved = await apply(draft.edits);
      if (!active.current) return;
      if (saved) return onSaved(saved);
    } catch {
      if (!active.current) return;
    }
    setSaveFailed(true);
    setSaving(false);
  }

  return (
    <>
      {header(
        <>
          {canEdit && !focusParts && (
            <button
              ref={trigger}
              type="button"
              className={styles.parametersTrigger}
              aria-label={t("parameters")}
              aria-haspopup="dialog"
              aria-controls={open ? id : undefined}
              aria-expanded={open}
              onClick={() => showParameters(!open)}
            >
              {t("parameters")}
            </button>
          )}
          <CadDownloads
            name={valid?.modified ? `${name}-preview` : name}
            project={valid?.project ?? project}
            output={valid?.output}
            part={part}
            lastValid={Boolean(valid && !current)}
          />
        </>,
      )}
      {valid && (
        <PaneViewer
          source=""
          parts={valid.output.parts}
          comparison={wipe ?? null}
          menusBlocked={open}
          onSelectPart={setPicked}
          onOpenParameters={canEdit ? () => showParameters(true) : undefined}
          onPartsAvailable={(focus) => {
            if (focus && document.activeElement === trigger.current) focus();
            setFocusParts(() => focus);
          }}
        />
      )}
      {comparison && !wipe && valid && (
        <div className={`${styles.stageStatus} ${styles.compareStatus}`}>
          <p role="status">
            {t(
              wipe === null || failed
                ? "comparisonFailed"
                : "loadingComparison",
            )}
          </p>
        </div>
      )}
      {!valid && (
        <div className={styles.stageStatus}>
          {status && <p role="status">{status}</p>}
          {failed && !open && (
            <>
              <p className={styles.error} role="alert">
                {detail}
              </p>
              <button type="button" onClick={preview.retry}>
                {t("retry")}
              </button>
            </>
          )}
        </div>
      )}
      {open && (
        <section
          id={id}
          role="dialog"
          aria-label={t("parameters")}
          className={`${styles.panel} ${styles.parameters}`}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              closeParameters();
            }
          }}
        >
          <div className={styles.panelTitle}>
            <h2>{t("parameters")}</h2>
            <button
              ref={close}
              type="button"
              aria-label={t("closeParameters")}
              onClick={closeParameters}
            >
              <CloseIcon aria-hidden="true" />
            </button>
          </div>
          <div className={styles.fields}>
            {preview.fields.map((field) => {
              const key = parameterKey(field);
              return (
                <label key={key} className={styles.field}>
                  <span>
                    {field.label} <small>{field.file}</small>
                  </span>
                  <span className={styles.number}>
                    <input
                      type="number"
                      required
                      step="any"
                      min={field.min}
                      max={field.max}
                      aria-invalid={
                        draft.kind === "invalid" && draft.field === field
                      }
                      value={inputs[key] ?? field.value}
                      disabled={saving}
                      onChange={(event) => {
                        setSaveFailed(false);
                        onInputs({
                          ...inputs,
                          [key]: event.currentTarget.value,
                        });
                      }}
                    />
                    <small>{field.unit}</small>
                  </span>
                </label>
              );
            })}
          </div>
          <div className={styles.parameterFooter}>
            {detail && (
              <p className={styles.error} role="alert">
                {detail}
              </p>
            )}
            {saveFailed && (
              <p className={styles.error} role="alert">
                {t("saveFailed")}
              </p>
            )}
            {valid && !current && <p>{t("showingLastValid")}</p>}
            <div className={styles.actions}>
              {failed && (
                <button type="button" onClick={preview.retry}>
                  {t("retry")}
                </button>
              )}
              <button
                type="button"
                disabled={saving || !Object.keys(inputs).length}
                onClick={() => {
                  setSaveFailed(false);
                  onInputs(noInputs);
                  preview.reset();
                }}
              >
                {t("reset")}
              </button>
              <button
                type="button"
                className={styles.apply}
                title={t("applyHint")}
                disabled={saving || !current || !changed}
                onClick={() => void save()}
              >
                {t("apply")}
              </button>
            </div>
          </div>
        </section>
      )}
      {valid && (dockStatus || change) && (
        <div className={styles.dock}>
          {dockStatus && (
            <span id={dockStatusId} role="status">
              {dockStatus}
            </span>
          )}
          {change && (
            <button
              type="button"
              className={styles.change}
              title={t("draftChangeInChat")}
              disabled={Boolean(changeBlocked)}
              aria-describedby={changeBlocked ? dockStatusId : undefined}
              onClick={draftChange}
            >
              <EditIcon aria-hidden="true" />
              {t("change")}
            </button>
          )}
        </div>
      )}
    </>
  );
}
