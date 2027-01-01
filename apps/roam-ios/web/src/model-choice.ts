import type { createHost } from "@earendil-works/chord";
import {
  type Context,
  checkValue,
  idOf,
  type SessionId,
  ThingsList,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import {
  type ConversationKey,
  ModelChoice,
} from "@earendil-works/pi-roam/v1/harness";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";

export function modelChoice(json: string): ModelChoice | undefined {
  if (json === "") return undefined;
  const value: unknown = JSON.parse(json);
  if (checkValue(ModelChoice, value) !== undefined)
    throw new Error("Invalid model choice.");
  return value as ModelChoice;
}

export async function setConversationModel(
  client: Pick<ReturnType<typeof createHost>, "get">,
  session: SessionId,
  conversation: ConversationKey,
  model: ModelChoice,
  context: Context,
) {
  const list = await client.get(
    ThingsList,
    { workspace: session, kind: AgentKind.name, from: "here" },
    context,
  );
  try {
    const watch = await list.list.watch(context);
    try {
      const row = watch.value.rows.find(({ from }) => from === null);
      const thing = row && idOf(AgentKind, row);
      if (!thing) throw new Error("This conversation’s agent is unavailable.");
      const held = await client.get(
        AgentKind.contract,
        { workspace: session, thing },
        context,
      );
      try {
        const configure = withTicks<typeof AgentKind.contract, ["configure"]>(
          held,
          "configure",
        );
        if (!configure?.setModel)
          throw new Error("You don’t have permission to change this model.");
        await configure.setModel({ conversation, model }, context);
      } finally {
        held.release();
      }
    } finally {
      await watch.stop();
    }
  } finally {
    list.release();
  }
}
