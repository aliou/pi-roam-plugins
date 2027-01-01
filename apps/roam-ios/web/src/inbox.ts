import type { createHost } from "@earendil-works/chord";
import {
  BACKGROUND_CONTEXT,
  withAbortSignal,
} from "@earendil-works/chord/context";
import {
  checkValue,
  Question,
  Request,
  type RequestId,
  RequestInbox,
  type RequestView,
  type Static,
  withTicks,
} from "@earendil-works/pi-roam/v1";

export type InboxState = {
  status: "loading" | "ready" | "failed";
  waiting: InboxRow[];
  history: InboxRow[];
  moreHistory?: boolean;
};

function parseQuestion(input: RequestView["input"]) {
  return checkValue(Question.input, input) === undefined
    ? (input as Static<typeof Question.input>)
    : undefined;
}

function rowOf(row: RequestView) {
  const question =
    row.type === Question.name ? parseQuestion(row.input) : undefined;
  const title = typeof row.title === "string" ? row.title : undefined;
  const answer =
    row.yourAnswer ??
    (row.outcome?.kind === "resolved" ? row.outcome.result : undefined);
  const answerText =
    question && checkValue(Question.answer, answer) === undefined
      ? (answer as Static<typeof Question.answer>).text
      : undefined;
  const suffix = "'s agent";
  const sessionName =
    row.conversation && row.asker.endsWith(suffix)
      ? row.asker.slice(0, -suffix.length)
      : undefined;
  const place = row.place.replace(/^Root › /, "").split(" › ");
  if (sessionName && (place.at(-1) === sessionName || row.place === "Root"))
    place.pop();
  return {
    id: row.request,
    kind: row.type,
    text: question?.question ?? (row.description || title || ""),
    source: [sessionName, ...place].filter(Boolean).join(" · "),
    session: row.conversation?.session,
    conversation: row.conversation?.key,
    raisedAt: row.raisedAt,
    canAnswer:
      question !== undefined && row.available && row.canAnswer && !row.outcome,
    choices: question?.choices,
    written: question !== undefined && question.choices === undefined,
    why: row.why,
    canDecline:
      row.available &&
      row.canAnswer &&
      !row.outcome &&
      !row.youAnswered &&
      !row.youDeclined,
    webPath: row.workspace
      ? `/at/w/${encodeURIComponent(row.workspace)}/-/~inbox/${encodeURIComponent(row.request)}?app=pi.coding.app`
      : "/-/~inbox?app=pi.coding.app",
    answerLimit: question
      ? (Question.answer.properties as { text: { maxLength: number } }).text
          .maxLength
      : undefined,
    outcome: row.outcome?.kind,
    closedAt: row.outcome?.at,
    declineReason:
      row.outcome?.kind === "declined" ? row.outcome.why : undefined,
    youAnswered: row.youAnswered,
    youDeclined: row.youDeclined,
    answerText,
  };
}

export type InboxRow = ReturnType<typeof rowOf>;

export async function respondToInboxRequest(
  client: Pick<ReturnType<typeof createHost>, "get">,
  id: string,
  response: { kind: "answer"; text: string } | { kind: "decline" },
  context = BACKGROUND_CONTEXT,
) {
  const held = await client.get(Request, { request: id as RequestId }, context);
  try {
    const view = withTicks(held, "view");
    if (!view) throw new Error("This request is no longer available.");
    const readWaiting = async () => {
      const row = await view.read({}, context);
      return row.outcome || row.youAnswered || row.youDeclined
        ? undefined
        : row;
    };
    const row = await readWaiting();
    if (!row) return "closed";
    const reply = withTicks(held, "respond");
    if (!reply || !row.available || !row.canAnswer)
      throw new Error("You can no longer respond to this request.");
    try {
      if (response.kind === "answer") {
        await reply.answer(
          { answer: questionAnswer(row, response.text) },
          context,
        );
      } else {
        await reply.decline({}, context);
      }
      return "sent";
    } catch (error) {
      const current = await readWaiting().catch(() => row);
      if (current === undefined) return "closed";
      throw error;
    }
  } finally {
    held.release();
  }
}

function questionAnswer(row: RequestView, text: string) {
  const question =
    row.type === Question.name ? parseQuestion(row.input) : undefined;
  const answer = { text };
  if (
    !question ||
    checkValue(Question.answer, answer) !== undefined ||
    !text.trim() ||
    (question.choices && !question.choices.includes(text))
  ) {
    throw new Error(
      "Choose an offered answer or enter a reply within the limit.",
    );
  }
  return answer;
}

export function watchInbox(
  client: Pick<ReturnType<typeof createHost>, "get">,
  publish: (state: InboxState) => void,
) {
  const abort = new AbortController();
  const context = withAbortSignal(abort.signal, BACKGROUND_CONTEXT);
  let state: InboxState = { status: "loading", waiting: [], history: [] };
  const report = (next: InboxState) => {
    state = next;
    publish(state);
  };
  report(state);
  let subscription: Awaited<ReturnType<typeof subscribe>> | undefined;
  async function subscribe() {
    const held = await client.get(RequestInbox, {}, context);
    try {
      const watch = await held.revision.watch(context);
      if (!abort.signal.aborted)
        watch.start(async () => {
          void refresh();
        });
      return { held, watch };
    } catch (error) {
      held.release();
      throw error;
    }
  }

  async function allPages(held: Awaited<ReturnType<typeof subscribe>>["held"]) {
    const rows = new Map<string, InboxRow>();
    let after: RequestId | undefined;
    do {
      const cursor: { limit: number; after?: RequestId } = { limit: 100 };
      if (after !== undefined) cursor.after = after;
      const page = await held.actionablePage(cursor, context);
      for (const row of page.rows) rows.set(row.request, rowOf(row));
      after = page.next;
    } while (after !== undefined);
    return [...rows.values()];
  }

  let loaded: string | undefined;
  let historyAfter: RequestId | undefined;
  let running: Promise<void> | undefined;
  function refresh(force = false) {
    if (abort.signal.aborted) return Promise.resolve();
    if (running) return running;
    running = (async () => {
      try {
        subscription ??= await subscribe();
        const { held } = subscription;
        while (!abort.signal.aborted) {
          const revision = held.revision.value;
          if (!force && loaded === revision) return;
          const waiting = await allPages(held);
          const history = await held.page({ closed: true, limit: 25 }, context);
          if (abort.signal.aborted) return;
          if (revision !== held.revision.value) continue;
          loaded = revision;
          historyAfter = history.next;
          report({
            status: "ready",
            waiting,
            history: history.rows.map(rowOf),
            moreHistory: historyAfter !== undefined,
          });
          return;
        }
      } catch {
        if (!abort.signal.aborted) report({ ...state, status: "failed" });
      }
    })().finally(() => {
      running = undefined;
    });
    return running;
  }

  void refresh();
  return {
    refresh: () => refresh(true),
    async waitingRequest(id: string) {
      await refresh(true);
      return state.status === "ready"
        ? (state.waiting.find((row) => row.id === id) ?? null)
        : null;
    },
    async moreHistory() {
      await running;
      if (!subscription || !historyAfter || abort.signal.aborted) return;
      const { held } = subscription;
      const revision = loaded;
      const rows = new Map(state.history.map((row) => [row.id, row]));
      try {
        let after: RequestId | undefined = historyAfter;
        do {
          const page = await held.page(
            { closed: true, limit: 100, after },
            context,
          );
          if (
            abort.signal.aborted ||
            revision !== loaded ||
            revision !== held.revision.value
          )
            return;
          for (const row of page.rows) rows.set(row.request, rowOf(row));
          after = page.next;
        } while (after !== undefined);
        historyAfter = undefined;
        report({ ...state, history: [...rows.values()], moreHistory: false });
      } catch {
        if (!abort.signal.aborted && revision === loaded)
          report({ ...state, status: "failed" });
      }
    },
    async stop() {
      abort.abort();
      await running;
      if (!subscription) return;
      const { held, watch } = subscription;
      subscription = undefined;
      try {
        await watch.stop();
      } finally {
        held.release();
      }
    },
  };
}
