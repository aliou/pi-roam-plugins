import { Button } from "@earendil-works/elanor-react";
import {
  DownloadIcon,
  Menu,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import { messages } from "../messages.ts";
import styles from "./pane.module.css";

type ExportFile = {
  label: string;
  filename: string;
  type: string;
  data: () => BlobPart;
};

export function ExportMenu({
  files,
  note,
}: {
  files: ExportFile[];
  note?: string;
}) {
  const { t } = useMessages(messages);
  const notice = useId();
  const placement = useId();
  const [failed, setFailed] = useState(false);
  const hasStl = files.some(({ type }) => type === "model/stl");

  function download({ filename, type, data }: ExportFile) {
    setFailed(false);
    try {
      const url = URL.createObjectURL(new Blob([data()], { type }));
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      link.click();
    } catch {
      setFailed(true);
    }
  }

  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        aria-label={t("exports")}
        render={
          <Button
            density="compact"
            hierarchy="tertiary"
            iconStart={<DownloadIcon aria-hidden="true" />}
          />
        }
      >
        {t("exports")}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4}>
          <Menu.Popup
            aria-label={t("exports")}
            className={styles.exportMenu}
            aria-describedby={note ? notice : undefined}
          >
            {note && (
              <p id={notice} className={styles.exportHint}>
                {note}
              </p>
            )}
            {files.map((file) => (
              <Menu.Item
                key={file.filename}
                aria-describedby={
                  file.type === "model/stl" ? placement : undefined
                }
                closeOnClick={false}
                onClick={() => download(file)}
              >
                {file.label}
              </Menu.Item>
            ))}
            {hasStl && (
              <p id={placement} className={styles.exportHint}>
                {t("stlPlacement")}
              </p>
            )}
            {failed && (
              <p className={styles.exportError} role="alert">
                {t("downloadFailed")}
              </p>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
