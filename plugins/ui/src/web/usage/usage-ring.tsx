import { Popover, useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { messages } from "../../messages.ts";
import { ShareRing } from "../components/share-ring.tsx";
import type { ConversationPlace } from "../model/use-model.ts";
import { formatShare } from "./format.ts";
import { UsageDetail } from "./usage-detail.tsx";
import styles from "./usage-ring.module.css";
import { useUsage } from "./use-usage.ts";

export function UsageRing({
  where: { session, conversation },
}: ComposerButtonProps) {
  if (session === undefined || conversation === undefined) return null;
  return <Ring conversation={conversation} session={session} />;
}

function Ring(place: ConversationPlace) {
  const { t } = useMessages(messages);
  const popup = usePopup();
  const usage = useUsage(place);
  if (usage === undefined) return null;
  const { share } = usage;
  return (
    <Popover.Root popup={popup}>
      <Popover.Trigger
        aria-label={
          share === undefined
            ? t("usageUnknown")
            : t("usage", formatShare(share))
        }
        className={styles.trigger}
        data-ad-usage=""
      >
        <ShareRing share={share} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" side="top" sideOffset={4}>
          <Popover.Popup initialFocus={false}>
            <UsageDetail place={place} usage={usage} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
