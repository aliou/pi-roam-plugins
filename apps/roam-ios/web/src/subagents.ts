import type { createHost } from "@earendil-works/chord";
import { withAbortSignal } from "@earendil-works/chord/context";
import {
  type Context,
  idOf,
  type SessionId,
  ThingsList,
  until,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
  AgentConversation,
  AgentKind,
  SessionSpend,
  type SubagentRow,
} from "@earendil-works/pi-roam/v1/sessions";
import type {
  ConversationView,
  EntryRecord,
} from "@earendil-works/pi-roam/v1/web";
import { sendInput } from "./conversation-input.ts";
import { conversationFailure, messagesOf } from "./transcript.ts";

type Client = Pick<ReturnType<typeof createHost>, "get">;

export function helperMessages(
  page: readonly EntryRecord[],
  live: readonly EntryRecord[],
) {
  const entries = [
    ...new Map([...page, ...live].map((entry) => [entry.id, entry])).values(),
  ];
  return messagesOf(
    entries.sort((a, b) => a.id - b.id),
    true,
  );
}

export type Helper = {
  conversation: string;
  name: string;
  model?: string;
  state: string;
  step?: string;
  rounds?: number;
  startedAt?: number;
  lastActivityAt: number;
  cost?: number;
  lastMessage?: string;
  answerID?: string;
};

export type HelperDetail = {
  conversation: string;
  entries: ReturnType<typeof messagesOf>;
  working: boolean;
  failure?: string;
  canSend: boolean;
  canStop: boolean;
};

export async function sessionAgent(
  client: Client,
  session: SessionId,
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
      const row = watch.value.rows.find(
        ({ available, letIn }) => available && letIn,
      );
      const thing = row && idOf(AgentKind, row);
      if (!thing) throw new Error("Session agent is unavailable");
      return await client.get(
        AgentKind.contract,
        { workspace: session, thing },
        context,
      );
    } finally {
      await watch.stop();
    }
  } finally {
    list.release();
  }
}

export function watchSubagents(
  client: Client,
  session: SessionId,
  detailed: boolean,
  selected: string,
  parent: Context,
  publish: (
    rows: Helper[],
    canStop: boolean,
    canArchive: boolean,
    main: boolean,
  ) => void,
  publishDetail: (detail: HelperDetail) => void,
  failed: (error: unknown) => void,
  owner?: ConversationKey,
) {
  const abort = new AbortController();
  const context = withAbortSignal(abort.signal, parent);
  const cleanups: (() => void)[] = [];
  let rows: readonly SubagentRow[] = [];
  let canStop = false;
  let canArchive = false;
  let main = false;
  let costs: ReadonlyMap<string, number> = new Map();
  const last = new Map<string, { id: string; text: string }>();
  const followed = new Map<string, () => void>();
  const keep = (cleanup: () => void) => {
    if (abort.signal.aborted) cleanup();
    else cleanups.push(cleanup);
  };
  function emit() {
    if (abort.signal.aborted) return;
    publish(
      rows.map(({ conversation, name, model, run, lastActivityAt }) => {
        const work = run.kind === "busy" ? run.work : undefined;
        return {
          conversation,
          name,
          model: model?.model,
          state: run.kind,
          step:
            work?.step.kind === "tools"
              ? work.step.names.join(", ")
              : work?.step.kind,
          rounds: work?.rounds,
          startedAt: work?.startedAt,
          lastActivityAt,
          cost: costs.get(conversation),
          lastMessage: last.get(conversation)?.text,
          answerID: last.get(conversation)?.id,
        };
      }),
      canStop,
      canArchive,
      main,
    );
  }
  async function follow(row: SubagentRow, signal: AbortSignal) {
    const ctx = withAbortSignal(signal, context);
    const feed = await client.get(
      AgentConversation,
      { session, conversation: row.conversation },
      ctx,
    );
    try {
      const read = withTicks<typeof AgentConversation, ["read"]>(feed, "read");
      if (!read) return;
      const watch = await read.view.watch(ctx);
      try {
        const detail = row.conversation === selected;
        const canSend = !!withTicks<typeof AgentConversation, ["send"]>(
          feed,
          "send",
        );
        const canStop = !!withTicks<typeof AgentConversation, ["stop"]>(
          feed,
          "stop",
        );
        let revision = 0;
        const update = async () => {
          const current = ++revision;
          const view = watch.value as ConversationView | null;
          const page = await read.entries(
            { limit: detail ? 100 : 25, order: "descending" },
            ctx,
          );
          if (current !== revision || signal.aborted || abort.signal.aborted)
            return;
          const entries = helperMessages(
            page.items as readonly EntryRecord[],
            view?.entries ?? [],
          );
          const recent = entries.findLast(
            ({ role, text }) => role === "assistant" && text.trim(),
          );
          if (recent) last.set(row.conversation, recent);
          emit();
          if (detail) {
            const live = view?.docs["pi.live"] as { run?: unknown } | undefined;
            publishDetail({
              conversation: row.conversation,
              entries,
              working: live?.run !== undefined,
              failure: conversationFailure(view),
              canSend,
              canStop,
            });
          }
        };
        watch.start(async () => {
          await update().catch(() => undefined);
        });
        await update();
        if (!signal.aborted)
          await new Promise<void>((resolve) =>
            signal.addEventListener("abort", () => resolve(), { once: true }),
          );
      } finally {
        await watch.stop();
      }
    } finally {
      feed.release();
    }
  }
  async function spend() {
    const feed = await client.get(SessionSpend, { session }, context);
    keep(() => feed.release());
    const read = withTicks<typeof SessionSpend, ["read"]>(feed, "read");
    if (!read) return;
    const watch = await read.spend.watch(context);
    keep(() => {
      void watch.stop();
    });
    const update = async () => {
      costs = new Map(
        watch.value?.conversations.map((row) => [
          row.conversation,
          row.costs.total,
        ]),
      );
      emit();
    };
    watch.start(update);
    await update();
  }
  async function start() {
    const agent = await sessionAgent(client, session, context);
    keep(() => agent.release());
    const read = withTicks<typeof AgentKind.contract, ["read"]>(agent, "read");
    if (!read) throw new Error("Subagents are unavailable");
    canStop = !!withTicks<typeof AgentKind.contract, ["stop"]>(agent, "stop");
    canArchive = !!withTicks<typeof AgentKind.contract, ["archive"]>(
      agent,
      "archive",
    );
    const root = await until(read.main, (value) => value !== null, context);
    main = owner === undefined || root === owner;
    if (!main) {
      emit();
      return;
    }
    const watch = await read.subagents.watch(context);
    keep(() => {
      void watch.stop();
    });
    const update = async () => {
      if (abort.signal.aborted) return;
      rows = watch.value.rows;
      emit();
      if (!detailed) return;
      const wanted = new Set(rows.map(({ conversation }) => conversation));
      for (const [key, close] of followed) {
        if (key !== selected && !wanted.has(key as ConversationKey)) {
          close();
          followed.delete(key);
        }
      }
      for (const row of rows) {
        if (followed.has(row.conversation)) continue;
        const controller = new AbortController();
        const close = () => controller.abort();
        followed.set(row.conversation, close);
        void follow(row, controller.signal).catch((error) => {
          if (row.conversation === selected && !controller.signal.aborted)
            failed(error);
        });
      }
    };
    watch.start(update);
    await update();
    if (detailed) void spend().catch(() => undefined);
  }
  void start().catch((error) => {
    if (!abort.signal.aborted) failed(error);
  });
  return () => {
    abort.abort();
    for (const close of followed.values()) close();
    for (const cleanup of cleanups.reverse()) cleanup();
  };
}

export async function helperAction(
  client: Client,
  session: SessionId,
  key: string,
  command: string,
  text: string,
  context: Context,
) {
  const agent = await sessionAgent(client, session, context);
  try {
    const read = withTicks<typeof AgentKind.contract, ["read"]>(agent, "read");
    if (!read) throw new Error("Subagents are unavailable");
    const watch = await read.subagents.watch(context);
    try {
      const targets = watch.value.rows.filter((row) =>
        key ? row.conversation === key : row.run.kind === "busy",
      );
      if (command === "archive") {
        const archive = withTicks<typeof AgentKind.contract, ["archive"]>(
          agent,
          "archive",
        );
        if (!archive || !targets[0])
          throw new Error("Archiving is unavailable");
        await archive.archiveAgent(
          { conversation: targets[0].conversation, archived: true },
          context,
        );
        return;
      }
      const results = await Promise.allSettled(
        targets.map(async ({ conversation }) => {
          const feed = await client.get(
            AgentConversation,
            { session, conversation },
            context,
          );
          try {
            if (command === "stop") {
              const stop = withTicks<typeof AgentConversation, ["stop"]>(
                feed,
                "stop",
              );
              if (!stop) throw new Error("Stopping is unavailable");
              await stop.abort(context);
            } else if (command === "send" || command === "queue") {
              const sender = withTicks<typeof AgentConversation, ["send"]>(
                feed,
                "send",
              );
              if (!sender) throw new Error("Sending is unavailable");
              await sendInput(
                sender,
                text,
                command === "queue" ? "followUp" : "steer",
                context,
              );
            }
          } finally {
            feed.release();
          }
        }),
      );
      if (results.some(({ status }) => status === "rejected"))
        throw new Error("Could not update every helper");
    } finally {
      await watch.stop();
    }
  } finally {
    agent.release();
  }
}
