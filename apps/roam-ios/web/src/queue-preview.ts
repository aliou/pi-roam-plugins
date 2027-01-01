import type {
  Delivery,
  QueuedMessage,
  QueueSource,
} from "./conversation-input.ts";
import type { TranscriptEntry } from "./transcript.ts";

export function queuePreview(seed: boolean) {
  let nextItem = 0;
  const queues = new Map<string, QueuedMessage[]>();
  if (seed)
    queues.set("conversation", [
      {
        item: ++nextItem,
        source: "queued",
        text: "Then open a pull request",
        canEdit: true,
      },
      {
        item: ++nextItem,
        source: "queued",
        steering: true,
        text: "Skip the snapshot tests",
        canEdit: true,
      },
    ]);

  return {
    messages: (session: string) => queues.get(session) ?? [],
    send(
      session: string,
      text: string,
      active: boolean,
      delivery: Delivery,
    ): TranscriptEntry | undefined {
      const item = ++nextItem;
      if (active && delivery === "followUp") {
        queues.set(session, [
          ...(queues.get(session) ?? []),
          { item, text, source: "queued", canEdit: true },
        ]);
        return undefined;
      }
      return { id: `native-preview-${item}`, role: "user", text };
    },
    stop(session: string) {
      queues.set(
        session,
        (queues.get(session) ?? []).map((message) => ({
          ...message,
          source: "returned",
        })),
      );
    },
    take(session: string, item: number, source: QueueSource) {
      const messages = queues.get(session) ?? [];
      const remaining = messages.filter(
        (row) => row.item !== item || row.source !== source,
      );
      queues.set(session, remaining);
      return remaining.length !== messages.length;
    },
  };
}
