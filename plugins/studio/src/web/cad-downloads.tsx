import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import type { CadOutput } from "../cad-output.ts";
import { messages } from "../messages.ts";
import { type Project, projectSource } from "../project.ts";
import { cadStl } from "./cad-stl.ts";
import styles from "./pane.module.css";

export function CadDownloads({
  name,
  project,
  output,
  part,
}: {
  name: string;
  project: Project;
  output: CadOutput | undefined;
  part: CadOutput["parts"][number] | undefined;
}) {
  const { t } = useMessages(messages);
  const placement = useId();
  const [failed, setFailed] = useState(false);

  function download(filename: string, type: string, data: () => BlobPart) {
    setFailed(false);
    try {
      const url = URL.createObjectURL(new Blob([data()], { type }));
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setFailed(true);
    }
  }

  const files = [
    ...(output
      ? [
          {
            label: t("step"),
            filename: `${name}.step`,
            type: "model/step",
            data: () => new Uint8Array(output.step),
          },
          {
            label: t("stl"),
            filename: `${name}.stl`,
            type: "model/stl",
            data: () => cadStl(output.parts),
          },
        ]
      : []),
    ...(part
      ? [
          {
            label: `${t("partStl")} · ${part.name}`,
            filename: `${name}-${part.name}.stl`,
            type: "model/stl",
            data: () => cadStl([part]),
          },
        ]
      : []),
    {
      label: t("projectSource"),
      filename: `${name}.partdown-project`,
      type: "text/plain;charset=utf-8",
      data: () => projectSource(project),
    },
  ];
  return (
    <fieldset className={styles.exports} aria-label={t("exports")}>
      {files.map(({ label, filename, type, data }) => (
        <button
          key={filename}
          type="button"
          aria-describedby={type === "model/stl" ? placement : undefined}
          onClick={() => download(filename, type, data)}
        >
          {label}
        </button>
      ))}
      {output && (
        <small id={placement} className={styles.exportHint}>
          {t("stlPlacement")}
        </small>
      )}
      {failed && (
        <p className={styles.error} role="alert">
          {t("downloadFailed")}
        </p>
      )}
    </fieldset>
  );
}
