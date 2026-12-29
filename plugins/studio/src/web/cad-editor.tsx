import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useRef, useState } from "react";
import type { Revision } from "../contract.ts";
import { messages } from "../messages.ts";
import type { Project } from "../project.ts";
import { CadDownloads } from "./cad-downloads.tsx";
import { type ParameterEdit, parameterKey } from "./cad-draft.ts";
import styles from "./pane.module.css";
import { useCadPreview } from "./use-cad-preview.ts";
import { SceneViewer } from "./viewer/scene-viewer.tsx";

export function CadEditor({
  project,
  name,
  apply,
  pastRevision,
  onEdit,
  onSaved,
}: {
  project: Project;
  name: string;
  apply:
    | ((edits: ParameterEdit[]) => Promise<Revision | undefined>)
    | undefined;
  pastRevision: boolean;
  onEdit: () => void;
  onSaved: (revision: Revision) => void;
}) {
  const { t } = useMessages(messages);
  const preview = useCadPreview(project);
  const { draft, valid, failed, current, pending } = preview;
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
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
  const detail =
    draft.kind === "invalid"
      ? `${draft.field.label}: ${draft.field.min}–${draft.field.max} ${draft.field.unit}`
      : draft.kind === "error"
        ? draft.detail
        : draft.kind === "tooManyEdits"
          ? t("tooManyEdits")
          : failed?.detail;
  const status = pending
    ? t("compiling")
    : current
      ? t(changed ? "previewUnsaved" : "previewReady")
      : t("previewFailed");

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
      <div className={styles.canvas}>
        {valid && (
          <SceneViewer
            source=""
            parts={valid.output.parts}
            onSelectPart={setPicked}
          />
        )}
      </div>
      <div className={styles.inspector}>
        <div className={styles.toolbar}>
          <div className={styles.status} role="status">
            {saving ? t("saving") : status}
            {pastRevision && <small>{t("readOnlyRevision")}</small>}
            {valid && !current && <small>{t("showingLastValid")}</small>}
          </div>
          {failed && (
            <button type="button" onClick={preview.retry}>
              {t("retry")}
            </button>
          )}
          <CadDownloads
            name={valid?.modified ? `${name}-preview` : name}
            project={valid?.project ?? project}
            output={valid?.output}
            part={part}
          />
        </div>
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
        {preview.fields.length > 0 && (
          <fieldset className={styles.parameters} aria-label={t("parameters")}>
            <div className={styles.toolbar}>
              <b>{t("parameters")}</b>
              <div className={styles.actions}>
                <button
                  type="button"
                  disabled={saving || !Object.keys(preview.inputs).length}
                  onClick={() => {
                    setSaveFailed(false);
                    preview.reset();
                  }}
                >
                  {t("reset")}
                </button>
                {apply && (
                  <button
                    type="button"
                    className={styles.apply}
                    title={t("applyHint")}
                    disabled={saving || !current || !changed}
                    onClick={() => void save()}
                  >
                    {t("apply")}
                  </button>
                )}
              </div>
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
                        value={preview.inputs[key] ?? field.value}
                        disabled={saving || pastRevision}
                        onChange={(event) => {
                          setSaveFailed(false);
                          onEdit();
                          preview.change(key, event.currentTarget.value);
                        }}
                      />
                      <small>{field.unit}</small>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
      </div>
    </>
  );
}
