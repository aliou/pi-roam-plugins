import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
  AgentConversation,
  ConversationChoice,
} from "@earendil-works/pi-roam/v1/sessions";
import {
  type ConversationView,
  Popover,
  useHeld,
  useMessages,
  usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { messages } from "../messages.ts";
import { formatShare } from "./format.ts";
import { contextOf } from "./usage.ts";
import { UsageDetail } from "./usage-detail.tsx";
import styles from "./usage-ring.module.css";

const VIEW = ["view"] as const;
const MODEL = ["model"] as const;

type Place = {
  readonly session: SessionId;
  readonly conversation: ConversationKey;
};

export function UsageRing({
  where: { session, conversation },
}: ComposerButtonProps) {
  if (session === undefined || conversation === undefined) return null;
  return <Ring conversation={conversation} session={session} />;
}

function useContextWindow({
  session,
  conversation,
}: Place): number | undefined {
  const choice = useHeld(ConversationChoice, { session, conversation }, MODEL);
  const models = useSessionModels(session, "own");
  const chosen = choice.kind === "ready" ? choice.held.data.model : null;
  if (chosen === null || models.kind !== "ready") return undefined;
  const provider = models.rows.find((row) => row.provider === chosen.provider);
  return provider?.models.find((row) => row.model === chosen.model)
    ?.contextWindow;
}

function Ring(place: Place) {
  const { t } = useMessages(messages);
  const popup = usePopup();
  const size = useContextWindow(place);
  const hold = useHeld(AgentConversation, place, VIEW);
  const view =
    hold.kind === "ready"
      ? (hold.held.data.view as ConversationView | null | undefined)
      : undefined;
  if (view === undefined || view === null) return null;
  const used = contextOf(view.entries);
  const share =
    size === undefined || used === undefined
      ? undefined
      : Math.min(used / size, 1);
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
        <svg aria-hidden="true" className={styles.ring} viewBox="0 0 16 16">
          <circle className={styles.track} cx="8" cy="8" r="6" />
          <circle
            className={styles.fill}
            cx="8"
            cy="8"
            data-level={
              share !== undefined && share >= 0.8 ? "high" : undefined
            }
            pathLength="100"
            r="6"
            strokeDasharray={`${(share ?? 0) * 100} 100`}
          />
        </svg>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" side="top" sideOffset={4}>
          <Popover.Popup initialFocus={false}>
            <UsageDetail {...place} size={size} used={used} view={view} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
