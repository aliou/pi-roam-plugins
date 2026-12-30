import {
  CloseIcon,
  EditIcon,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import {
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Revision } from "../contract.ts";
import { messages } from "../messages.ts";
import type { Project } from "../project.ts";
import { CadDownloads } from "./cad-downloads.tsx";
import {
  type CadInputs,
  noInputs,
  type ParameterEdit,
  parameterKey,
} from "./cad-draft.ts";
import styles from "./pane.module.css";
import { useCadPreview } from "./use-cad-preview.ts";
import { SceneViewer } from "./viewer/scene-viewer.tsx";

export function CadEditor({
  project,
  name,
  header,
  apply,
  inputs,
  changeOpen,
  showChange,
  onInputs,
  onSaved,
}: {
  project: Project;
  name: string;
  header: (downloads: ReactNode) => ReactNode;
  apply:
    | ((edits: ParameterEdit[]) => Promise<Revision | undefined>)
    | undefined;
  inputs: CadInputs;
  changeOpen: boolean;
  showChange: (open: boolean) => void;
  onInputs: (inputs: CadInputs) => void;
  onSaved: (revision: Revision) => void;
}) {
  const { t } = useMessages(messages);
  const preview = useCadPreview(project, inputs);
  const { draft, valid, failed, current, pending } = preview;
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const canChange = Boolean(apply && preview.fields.length);
  const open = changeOpen && canChange;
  useLayoutEffect(() => {
    if (open) close.current?.focus();
  }, [open]);
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const part = valid?.output.parts.find(({ id }) => id === picked);
  if (valid && picked !== null && !part) setPicked(null);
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

  function closeParameters() {
    showChange(false);
    trigger.current?.focus();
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
        <CadDownloads
          name={valid?.modified ? `${name}-preview` : name}
          project={valid?.project ?? project}
          output={valid?.output}
          part={part}
          lastValid={Boolean(valid && !current)}
        />,
      )}
      <div className={styles.canvas}>
        {valid && (
          <SceneViewer
            source=""
            parts={valid.output.parts}
            onSelectPart={setPicked}
          />
        )}
      </div>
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
      {canChange && (
        <div className={styles.dock}>
          {status && valid && <span role="status">{status}</span>}
          <button
            ref={trigger}
            type="button"
            className={styles.change}
            aria-haspopup="dialog"
            aria-controls={open ? id : undefined}
            aria-expanded={open}
            onClick={() => showChange(!open)}
          >
            <EditIcon aria-hidden="true" />
            {t("change")}
          </button>
        </div>
      )}
    </>
  );
}
