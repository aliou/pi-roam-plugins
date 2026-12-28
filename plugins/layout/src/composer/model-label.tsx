import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { ConversationChoice } from "@earendil-works/pi-roam/v1/sessions";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { modelName } from "./model-name.ts";

const MODEL = ["model"] as const;

export function ModelLabel({
  where: { session, conversation },
}: ComposerButtonProps) {
  if (session === undefined || conversation === undefined) return null;
  return <Label conversation={conversation} session={session} />;
}

function Label({
  session,
  conversation,
}: {
  readonly session: SessionId;
  readonly conversation: ConversationKey;
}) {
  const choice = useHeld(ConversationChoice, { session, conversation }, MODEL);
  const models = useSessionModels(session, "own");
  const chosen = choice.kind === "ready" ? choice.held.data.model : null;
  if (chosen === null || models.kind !== "ready") return null;
  const { model, thinking } = modelName(chosen, models.rows);
  return (
    <span aria-hidden="true" data-ad-model-label="">
      <span>{model}</span>
      <span>{thinking}</span>
    </span>
  );
}
