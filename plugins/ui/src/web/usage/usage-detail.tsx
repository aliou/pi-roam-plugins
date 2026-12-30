import { Popover, useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "../../messages.ts";
import { FigureRows, FigureSection } from "../components/figures.tsx";
import { FolderPath } from "../components/folder-path.tsx";
import type { ConversationPlace } from "../model/use-model.ts";
import styles from "./usage-detail.module.css";
import { useLocation } from "./use-location.ts";
import type { Usage } from "./use-usage.ts";
import { useUsageSections } from "./use-usage-sections.ts";

export function UsageDetail({
  place,
  usage,
}: {
  readonly place: ConversationPlace;
  readonly usage: Usage;
}) {
  const { t } = useMessages(messages);
  const { context, cache, cost } = useUsageSections(place.session, usage);
  return (
    <div className={styles.detail} data-ad-usage-detail="">
      <FigureSection
        {...context}
        title={<Popover.Title>{t("context")}</Popover.Title>}
      />
      <FigureSection {...cache} title={<h3>{t("cacheTitle")}</h3>} />
      <FigureSection {...cost} title={<h3>{t("costTitle")}</h3>} />
      <Location {...place} />
    </div>
  );
}

function Location(place: ConversationPlace) {
  const { t } = useMessages(messages);
  const location = useLocation(place);
  if (location === undefined) return null;
  const { folder, host } = location;
  const rows = [{ label: t("folder"), value: <FolderPath folder={folder} /> }];
  return (
    <FigureRows
      rows={
        host === undefined ? rows : [...rows, { label: t("host"), value: host }]
      }
    />
  );
}
