import {
  type Context,
  type Ctx,
  contribute,
  type FacetHost,
  type PersonId,
  PI_WORKSPACE,
  type PiRoamPrincipal,
  type Reference,
  RequestInbox,
  reportError,
  SelectionList,
  type SelectionRow,
  sleep,
  until,
  untilAborted,
  Workspace,
  withCancel,
} from "@earendil-works/pi-roam/v1";
import {
  People,
  ServerRuntime,
  serveSelections,
} from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { pushPlugin } from "../../plugin.ts";
import {
  answerDecision,
  changesOf,
  type Notice,
  newRequests,
  type RequestRow,
  summary,
} from "./decisions.ts";
import { DevicesStore } from "./devices.ts";
import { Ledger } from "./notified.ts";
import { Provider } from "./settings.ts";

const Sessions = pushPlugin.selection("sessions", {
  kinds: [SessionWorkspace],
  depth: "everything",
  sort: [{ by: "touchedAt", dir: "desc" }],
});

const CATCH_UP_MS = 15 * 60_000;
export const PUSH_WAITS = { done: 5_000, question: 3_000 };

function reportFailure(message: string, ctx: Context) {
  if (!ctx.abortSignal?.aborted)
    reportError("Push notifications", message, ctx);
}

async function requests(
  inbox: Reference<typeof RequestInbox>,
  ctx: Context,
): Promise<RequestRow[]> {
  const rows: RequestRow[] = [];
  let page = await inbox.actionablePage({ limit: 100 }, ctx);
  rows.push(...page.rows);
  while (page.next !== undefined) {
    page = await inbox.actionablePage({ limit: 100, after: page.next }, ctx);
    rows.push(...page.rows);
  }
  return rows;
}

async function observe(
  root: Ctx<PiRoamPrincipal>,
  person: PersonId,
  ledger: Reference<typeof Ledger>,
  devices: Reference<typeof DevicesStore>,
  waits: typeof PUSH_WAITS,
) {
  const sessions = await root.get(SelectionList, {
    screen: "push",
    selection: Sessions.name,
    workspace: PI_WORKSPACE,
  });
  const inbox = await root.get(RequestInbox, {});
  const listWatch = await sessions.list.watch(root);
  const inboxWatch = await inbox.revision.watch(root);
  const marker = { person, key: "baseline" };
  let baselined = await ledger.has(marker, root);
  let starting = true;
  const seen = new Set<string>();
  const runs = new Map<string, NonNullable<ReturnType<typeof summary>>>();
  const pending = new Set<Promise<void>>();
  const { context: work, cancel } = withCancel(root);

  async function deliver(notice: Notice) {
    if (notice.event === "done") {
      await sleep(waits.done, work);
      const decide = ({ rows }: { rows: readonly SelectionRow[] }) =>
        answerDecision(
          rows.find(({ row }) => row === notice.session),
          notice.at,
        );
      const ready = await until(
        sessions.list,
        (list) => decide(list) !== "wait",
        work,
      );
      if (decide(ready) !== "send") return;
    }
    if (notice.event === "needs-you") {
      await sleep(waits.question, work);
      const live = await requests(inbox, work);
      const current = live.find((row) => row.request === notice.request);
      if (!current || current.outcome !== null || !current.canAnswer) return;
      if (current.conversation) {
        const { session } = current.conversation;
        const held = await root.get(Workspace, { workspace: session });
        const info = held.info?.value;
        if (info?.present) notice = { ...notice, session, title: info.name };
        else notice = { ...notice, session: "", title: current.place };
      } else {
        notice = { ...notice, session: "", title: current.place };
      }
    }
    if (!work.abortSignal?.aborted)
      await devices.notify({ person, notice }, work);
  }

  function schedule(notice: Notice) {
    const task = deliver(notice).catch(() =>
      reportFailure("Could not deliver a scheduled notification.", work),
    );
    pending.add(task);
    void task.then(() => pending.delete(task));
  }

  async function scanSessions() {
    let { rows, moreAfter } = sessions.list.value;
    while (
      moreAfter &&
      (starting || rows.some((row) => (summary(row)?.busy ?? 0) > 0))
    ) {
      const count = rows.length;
      await sessions.more(work);
      ({ rows, moreAfter } = sessions.list.value);
      if (rows.length === count) break;
    }
    const cutoff = Date.now() - CATCH_UP_MS;
    for (const row of rows) {
      const state = summary(row);
      const known = runs.get(row.row);
      if (
        !state ||
        (state.run === known?.run && state.answeredAt === known.answeredAt)
      )
        continue;
      const previous = await ledger.rememberRun(
        {
          person,
          key: `session:${row.row}`,
          state: { run: state.run, answeredAt: state.answeredAt },
        },
        work,
      );
      runs.set(row.row, state);
      if (!baselined) continue;
      for (const notice of changesOf(previous ?? undefined, row)) {
        if (
          notice.at >= cutoff ||
          (!starting && known && notice.event !== "done")
        )
          schedule(notice);
      }
    }
  }

  async function scanRequests() {
    const rows = await requests(inbox, work);
    const cutoff = await ledger.trimRequests(
      { person, cutoff: Date.now() - CATCH_UP_MS },
      work,
    );
    const freshRows = rows.filter(({ raisedAt }) => raisedAt >= cutoff);
    const actionable = new Set(freshRows.map(({ request }) => String(request)));
    for (const request of seen) {
      if (!actionable.has(request)) seen.delete(request);
    }
    for (const notice of newRequests(seen, freshRows)) {
      const fresh = await ledger.add(
        { person, key: `request:${notice.request}`, raisedAt: notice.at },
        work,
      );
      seen.add(notice.request);
      if (fresh && baselined) schedule(notice);
    }
  }

  async function baseline() {
    await scanSessions();
    await scanRequests();
    if (!baselined) await ledger.add({ ...marker, raisedAt: 0 }, work);
    baselined = true;
    starting = false;
  }

  let tail = baseline();
  const enqueue = (scan: () => Promise<void>) => async () => {
    tail = tail.then(scan).catch(() => {
      reportFailure("Could not scan for notifications.", work);
      cancel();
    });
    await tail;
  };
  listWatch.start(enqueue(scanSessions));
  inboxWatch.start(enqueue(scanRequests));
  try {
    await tail;
    await untilAborted(work);
  } finally {
    cancel();
    await Promise.all([listWatch.stop(), inboxWatch.stop()]);
    await Promise.allSettled([tail, ...pending]);
  }
}

export function serveWatcher(
  host: FacetHost<PiRoamPrincipal>,
  waits: typeof PUSH_WAITS,
) {
  serveSelections(host, [Sessions]);
  contribute(host, pushPlugin.id("watcher"), (self) => {
    const runtime = self.registry(ServerRuntime);
    const provider = self.get(Provider, {});
    const people = self.get(People, {});
    const devices = self.get(DevicesStore, {});
    const ledger = self.get(Ledger, {});
    const configured = self.derive(
      [provider.settings],
      ([settings]) => settings.hasKey,
    );
    self.onLive(async (ctx) => {
      const running = new Map<
        PersonId,
        { cancel: () => void; done: Promise<void> }
      >();
      async function refresh() {
        const persons = new Set(
          configured.value ? await devices.persons({}, ctx) : [],
        );
        for (const [person, run] of running) {
          if (persons.has(person)) continue;
          run.cancel();
          await run.done;
        }
        for (const person of persons) {
          if (running.has(person)) continue;
          const named = await people.named({ person }, ctx);
          if (!named) continue;
          const { context, cancel } = withCancel(ctx);
          const watch = async () => {
            while (!context.abortSignal?.aborted) {
              await runtime.value.host
                .root(
                  (root) => observe(root, person, ledger, devices, waits),
                  context,
                  { principal: { kind: "person", person, name: named.name } },
                )
                .catch(() =>
                  reportFailure(
                    "Could not watch sessions and requests.",
                    context,
                  ),
                );
              await sleep(5_000, context);
            }
          };
          const done = watch()
            .catch(() =>
              reportFailure(
                "The notification watch stopped unexpectedly.",
                context,
              ),
            )
            .finally(() => running.delete(person));
          running.set(person, { cancel, done });
        }
      }
      const revision = await devices.revision.watch(ctx);
      const settings = await configured.watch(ctx);
      let tail = Promise.resolve();
      const refreshUntilReady = async () => {
        while (!ctx.abortSignal?.aborted) {
          try {
            await refresh();
            return;
          } catch {
            reportFailure("Could not refresh notification watches.", ctx);
          }
          await sleep(5_000, ctx);
        }
      };
      const changed = async () => {
        tail = tail
          .then(refreshUntilReady)
          .catch(() =>
            reportFailure(
              "Could not retry refreshing notification watches.",
              ctx,
            ),
          );
        await tail;
      };
      revision.start(changed);
      settings.start(changed);
      try {
        await changed();
        await untilAborted(ctx);
      } finally {
        await Promise.all([revision.stop(), settings.stop()]);
        for (const run of running.values()) run.cancel();
        await Promise.all([...running.values()].map(({ done }) => done));
      }
    });
  });
}
