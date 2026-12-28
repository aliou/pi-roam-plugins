import { IconButton } from "@earendil-works/elanor-react";
import {
  ArrowBackIcon,
  CloseIcon,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { messages } from "../../messages.ts";
import styles from "./view-header.module.css";

export function ViewHeader({
  title,
  onBack,
  onClose,
}: {
  readonly title: string;
  readonly onBack: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useMessages(messages);
  return (
    <header className={styles.header} data-ad-view-header="">
      <IconButton aria-label={t("back")} hierarchy="tertiary" onClick={onBack}>
        <ArrowBackIcon />
      </IconButton>
      <h2>{title}</h2>
      <IconButton
        aria-label={t("closeView", title)}
        hierarchy="tertiary"
        onClick={onClose}
      >
        <CloseIcon />
      </IconButton>
    </header>
  );
}
