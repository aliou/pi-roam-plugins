import { CheckIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { messages } from "../../messages.ts";
import styles from "./folder-path.module.css";

const COPIED_MS = 1500;

export function FolderPath({ folder }: { readonly folder: string }) {
  const { t } = useMessages(messages);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    await navigator.clipboard.writeText(folder);
    setCopied(true);
  };
  const nameAt = folder.lastIndexOf("/");
  return (
    <button
      aria-label={t("copyFolder", folder)}
      className={styles.path}
      data-ad-folder=""
      onClick={copy}
      title={folder}
      type="button"
    >
      {copied ? (
        <span className={styles.copied} role="status">
          <CheckIcon aria-hidden="true" />
          {t("copied")}
        </span>
      ) : (
        <>
          <span className={styles.parent}>{folder.slice(0, nameAt)}</span>
          <span className={styles.name}>{folder.slice(nameAt)}</span>
        </>
      )}
    </button>
  );
}
