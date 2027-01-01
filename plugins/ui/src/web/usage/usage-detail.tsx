import { Popover, useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "../../messages.ts";
import { FigureSection } from "../components/figures.tsx";
import type { ConversationPlace } from "../model/use-model.ts";
import styles from "./usage-detail.module.css";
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
    </div>
  );
}
