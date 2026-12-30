import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { ConversationChoice } from "@earendil-works/pi-roam/v1/sessions";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";

const MODEL = ["model"] as const;

export type ConversationPlace = {
  readonly session: SessionId;
  readonly conversation: ConversationKey;
};

export function useModel({ session, conversation }: ConversationPlace) {
  const choice = useHeld(ConversationChoice, { session, conversation }, MODEL);
  const models = useSessionModels(session, "own");
  const chosen = choice.kind === "ready" ? choice.held.data.model : null;
  if (chosen === null || models.kind !== "ready") return undefined;
  return { chosen, providers: models.rows };
}
