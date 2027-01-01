import type { Context } from "@earendil-works/chord/context";
import {
  arr,
  checkValue,
  int,
  obj,
  opt,
  type PersonId,
  type Schema,
  type Static,
  str,
  unknown,
  uuidv7,
  type WithTicks,
} from "@earendil-works/pi-roam/v1";
import {
  inputAuthor,
  inputMentions,
  saidParts,
} from "@earendil-works/pi-roam/v1/harness";
import {
  type AgentConversation,
  type Send,
  SendPart,
} from "@earendil-works/pi-roam/v1/sessions";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";

export type Delivery = Static<typeof Send>["whenBusy"];
export type QueueSource = "queued" | "returned";
export type QueuedMessage = {
  item: number;
  source: QueueSource;
  text: string;
  canEdit: boolean;
  steering?: boolean;
  draftText?: string;
  mentions?: SendPart[];
};

type Sender = WithTicks<typeof AgentConversation, ["send"]>;

const inbox = { ...obj({ items: arr(unknown()) }), additionalProperties: true };
const queued = {
  ...obj({
    id: int(),
    mode: str(),
    content: arr(unknown()),
    entry: {
      ...obj({ kind: str(), data: unknown() }),
      additionalProperties: true,
    },
  }),
  additionalProperties: true,
};
const textPart = {
  ...obj({ type: str(), text: opt(str()) }),
  additionalProperties: true,
};

function matches<T>(schema: Schema<T>, value: unknown): value is T {
  return checkValue(schema, value) === undefined;
}

const placedMention = obj({
  kind: str(),
  type: str(),
  label: str(),
  subject: unknown(),
  at: int({ min: 0 }),
  end: int({ min: 1 }),
});

function editableMentions(
  text: string,
  mentions: readonly {
    type: string;
    label: string;
    subject: unknown;
    at: number;
    end: number;
  }[],
) {
  if (!mentions.length) return { canEdit: !!text };
  const parts: (Exclude<SendPart, string> & { at: number; end: number })[] = [];
  for (const mention of mentions) {
    const part = {
      kind: "mention",
      type: mention.type,
      label: mention.label,
      subject: mention.subject,
    };
    const subjectSchema =
      mention.type === "pi.sessions.session"
        ? obj({ session: str() })
        : obj({ machine: str(), path: str() });
    if (
      !matches(SendPart, part) ||
      checkValue(subjectSchema, part.subject) !== undefined
    )
      return { canEdit: false };
    parts.push({ ...part, at: mention.at, end: mention.end });
  }
  return {
    canEdit: true,
    draftText: text,
    mentions: parts,
  };
}

export function queuedMessages(
  view: ConversationView | null,
  person: PersonId | undefined,
): QueuedMessage[] {
  const value = view?.docs["pi.inbox"];
  if (!person || !matches(inbox, value)) return [];
  return value.items.flatMap((item) => {
    if (!matches(queued, item) || item.mode === "write") return [];
    const author = inputAuthor(item.entry);
    if (author?.kind !== "person" || author.person !== person) return [];
    const parts = saidParts(item.content, item.entry);
    const words = parts.flatMap((part) =>
      matches(textPart, part) && part.type === "text" && part.text !== undefined
        ? [part.text]
        : [],
    );
    const text = words.join("");
    return [
      {
        item: item.id,
        source: "queued",
        steering: item.mode === "steer",
        text,
        ...editableMentions(text, inputMentions(item.entry)),
        canEdit:
          words.length === parts.length &&
          editableMentions(text, inputMentions(item.entry)).canEdit,
      },
    ];
  });
}

export async function sendInput(
  send: Sender,
  text: string,
  whenBusy: Delivery,
  context: Context,
  mentions = "[]",
): Promise<void> {
  const parsed: unknown = JSON.parse(mentions);
  const schema = arr(placedMention, { max: 100 });
  if (!matches(schema, parsed)) throw new Error("Invalid message mentions.");
  const parts: SendPart[] = [];
  let offset = 0;
  for (const { at, end, ...mention } of parsed) {
    if (
      !matches(SendPart, mention) ||
      at < offset ||
      end > text.length ||
      text.slice(at, end) !== `@${mention.label}`
    ) {
      throw new Error("Invalid message mention position.");
    }
    if (at > offset) parts.push(text.slice(offset, at));
    parts.push(mention);
    offset = end;
  }
  if (offset < text.length) parts.push(text.slice(offset));
  await send.submit({ parts, whenBusy, requestId: uuidv7() }, context);
}

export async function takeQueueItem(
  send: Sender,
  item: number,
  source: QueueSource,
  context: Context,
): Promise<boolean> {
  if (source === "returned") return send.take({ item }, context);
  const result = await send.withdraw({ item }, context);
  return result === "withdrawn";
}

export async function watchReturned(send: Sender, context: Context) {
  const watch = await send.returned.watch(context);
  watch.start(async () => {});
  return {
    messages: (): QueuedMessage[] =>
      watch.value.map(({ item, said, mentions }) => ({
        item,
        source: "returned",
        text: said,
        ...editableMentions(said, mentions),
      })),
    stop: () => watch.stop(),
  };
}
