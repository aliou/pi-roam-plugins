import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { type ConversationView, useHeld } from "@earendil-works/pi-roam/v1/web";
import { type ConversationPlace, useModel } from "../model/use-model.ts";
import { contextOf } from "./usage.ts";

const VIEW = ["view"] as const;

export type Usage = {
  readonly view: ConversationView;
  readonly used: number | undefined;
  readonly size: number | undefined;
  readonly share: number | undefined;
};

function useContextWindow(place: ConversationPlace): number | undefined {
  const choice = useModel(place);
  return choice?.providers
    .find((row) => row.provider === choice.chosen.provider)
    ?.models.find((row) => row.model === choice.chosen.model)?.contextWindow;
}

export function useUsage(place: ConversationPlace): Usage | undefined {
  const size = useContextWindow(place);
  const hold = useHeld(AgentConversation, place, VIEW);
  const view =
    hold.kind === "ready"
      ? (hold.held.data.view as ConversationView | null | undefined)
      : undefined;
  if (view === undefined || view === null) return undefined;
  const used = contextOf(view.entries);
  const share =
    size === undefined || used === undefined
      ? undefined
      : Math.min(used / size, 1);
  return { view, used, size, share };
}
