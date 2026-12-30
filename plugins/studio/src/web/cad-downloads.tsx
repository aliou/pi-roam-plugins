import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { CadOutput } from "../cad-output.ts";
import { messages } from "../messages.ts";
import { type Project, projectSource } from "../project.ts";
import { cadStl } from "./cad-stl.ts";
import { ExportMenu } from "./export-menu.tsx";

export function CadDownloads({
  name,
  project,
  output,
  part,
  lastValid,
}: {
  name: string;
  project: Project;
  output: CadOutput | undefined;
  part: CadOutput["parts"][number] | undefined;
  lastValid: boolean;
}) {
  const { t } = useMessages(messages);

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
    <ExportMenu
      files={files}
      note={lastValid ? t("lastValidPreview") : undefined}
    />
  );
}
