import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { ConversationPlace } from "../model/use-model.ts";

export function useLocation({
  session,
  conversation,
}: Pick<ConversationPlace, "session"> & {
  readonly conversation: ConversationPlace["conversation"] | undefined;
}) {
  const where = useConversationLocation(session, conversation);
  const machines = useMachines(session);
  if (where.kind !== "ready" || where.chosen === null) return undefined;
  const { machine, folder } = where.chosen;
  const host =
    machines.kind === "ready"
      ? machines.rows.find((row) => row.machine === machine)?.name
      : undefined;
  return { folder, host };
}
