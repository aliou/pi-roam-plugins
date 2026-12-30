import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { modelName } from "./model-name.ts";
import { type ConversationPlace, useModel } from "./use-model.ts";

export function ModelLabel({
  where: { session, conversation },
}: ComposerButtonProps) {
  if (session === undefined || conversation === undefined) return null;
  return <Label conversation={conversation} session={session} />;
}

function Label(place: ConversationPlace) {
  const choice = useModel(place);
  if (choice === undefined) return null;
  const { model, thinking } = modelName(choice.chosen, choice.providers);
  return (
    <span aria-hidden="true" data-ad-model-label="">
      <span>{model}</span>
      <span>{thinking}</span>
    </span>
  );
}
