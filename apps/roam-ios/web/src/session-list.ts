import type { createHost } from "@earendil-works/chord";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/chord/context";
import {
  checkValue,
  isChordError,
  PI_WORKSPACE,
  RequestInbox,
  SelectionList,
  sessionOf,
  Workspace,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
  ReadAt,
  SessionSummary,
  SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";
import { messageOf } from "@earendil-works/pi-roam/v1/web";
import type { RoamEvent, SessionItem } from "./events.ts";
import { PINNED_MARK, writeReadMark } from "./session-marks.ts";

type Client = Pick<ReturnType<typeof createHost>, "get">;

type RowFacts = {
  summary: unknown;
  marks: Readonly<Record<string, unknown>>;
  touchedAt: number;
};

function summaryOf(value: unknown): SessionSummary | undefined {
  return checkValue(SessionSummary.schema, value) === undefined
    ? (value as SessionSummary)
    : undefined;
}

export function sessionAttention(
  facts: Pick<RowFacts, "summary" | "marks">,
  waiting: boolean,
) {
  const summary = summaryOf(facts.summary);
  const read = facts.marks[ReadAt.name];
  if (waiting) return "needs-you";
  if (summary?.run === "stopped" || summary?.reason === "aborted")
    return "stopped";
  if (summary?.run === "failed") return "failed";
  if (summary?.run === "busy") return "working";
  if (typeof read === "number" && summary && read < summary.answeredAt)
    return "unread";
  return "none";
}

export function browseSessions(client: Client) {
  let dirty = true;
  const invalidate = async () => {
    dirty = true;
  };

  async function workspace(id: WorkspaceId) {
    const held = await client.get(Workspace, { workspace: id }, context);
    const watch = await held.children.watch(context);
    watch.start(invalidate);
    return { held, watch };
  }

  async function selection(name: string) {
    const held = await client.get(
      SelectionList,
      { screen: "iphone-sessions", selection: name, workspace: PI_WORKSPACE },
      context,
    );
    const watch = await held.list.watch(context);
    watch.start(invalidate);
    return held;
  }

  const root = workspace(PI_WORKSPACE);
  const recents = selection("ad.ui.recent-sessions").catch(() => undefined);
  const mixedPins = selection("ad.ui.pinned");
  const pins = mixedPins.catch((error: unknown) => {
    if (
      !isChordError(error, "unavailable") &&
      messageOf(error)?.key !== "selectionUnknown"
    )
      return;
    return selection("pi.coding.pinned-sessions").catch(() => undefined);
  });
  const inbox = client
    .get(RequestInbox, {}, context)
    .then(async (held) => {
      const watch = await held.revision.watch(context);
      watch.start(invalidate);
      return held;
    })
    .catch(() => undefined);
  const children = new Map<WorkspaceId, ReturnType<typeof workspace>>();
  let requests = new Set<string>();
  let revision: unknown = Symbol();
  let seen = new Map<string, SessionSummary["answeredAt"]>();

  async function snapshot(): Promise<RoamEvent | undefined> {
    if (!dirty) return;
    dirty = false;
    const [main, recent, pinned, requestInbox] = await Promise.all([
      root,
      recents,
      pins,
      inbox,
    ]);
    while (pinned?.list.value.moreAfter) {
      const length = pinned.list.value.rows.length;
      await pinned.more(context);
      if (pinned.list.value.rows.length <= length) break;
    }
    if (requestInbox && requestInbox.revision.value !== revision) {
      const observed = requestInbox.revision.value;
      const pending = new Set<string>();
      try {
        let page = await requestInbox.actionablePage({ limit: 100 }, context);
        for (;;) {
          for (const row of page.rows) {
            if (row.canAnswer && row.outcome === null && row.conversation)
              pending.add(row.conversation.session);
          }
          if (page.next === undefined) break;
          page = await requestInbox.actionablePage(
            { limit: 100, after: page.next },
            context,
          );
        }
        requests = pending;
      } catch {
        requests = new Set();
      }
      revision = observed;
    }
    const rows = main.held.children.value.rows;
    const pinnedProjects = new Map(
      pinned?.list.value.rows.flatMap((row) =>
        row.kind === Project.name && row.name
          ? [[row.row as WorkspaceId, row.name] as const]
          : [],
      ),
    );
    const projectNames = new Map(
      rows.flatMap((row) =>
        row.kind === Project.name && row.presence.kind === "present"
          ? [[row.workspace, row.name] as const]
          : [],
      ),
    );
    for (const [id, name] of pinnedProjects) projectNames.set(id, name);
    for (const [id, pending] of children) {
      if (projectNames.has(id)) continue;
      children.delete(id);
      void pending.then(({ watch }) => watch.stop()).catch(() => undefined);
    }
    const counts = await Promise.all(
      [...projectNames].map(async ([id, name]) => {
        let pending = children.get(id);
        if (!pending) {
          pending = workspace(id);
          children.set(id, pending);
        }
        try {
          const { held } = await pending;
          return { id, name, rows: held.children.value.rows };
        } catch {
          children.delete(id);
          return { id, name, rows: undefined };
        }
      }),
    );
    const answers = new Map<string, SessionSummary["answeredAt"]>();
    function item(
      id: WorkspaceId,
      name: string,
      facts: RowFacts,
      parent?: WorkspaceId,
    ): SessionItem {
      const session = sessionOf(id);
      const summary = summaryOf(facts.summary);
      if (summary) answers.set(session, summary.answeredAt);
      const project = parent ? projectNames.get(parent) : undefined;
      return {
        id: session,
        name,
        working: summary?.run === "busy",
        touchedAt: facts.touchedAt,
        attention: sessionAttention(facts, requests.has(session)),
        project,
        actionVersion: JSON.stringify([
          summary?.answeredAt,
          facts.marks[ReadAt.name],
        ]),
      };
    }
    const list = (
      held: Awaited<ReturnType<typeof selection>>,
      recents = false,
    ) =>
      held.list.value.rows.flatMap((row) =>
        row.kind === SessionWorkspace.name &&
        row.name &&
        (!recents ||
          (row.marks[PINNED_MARK] !== true && !pinnedProjects.has(row.parent)))
          ? [
              item(
                row.row as WorkspaceId,
                row.name,
                row,
                row.parent ?? undefined,
              ),
            ]
          : [],
      );
    const favorites = pinned ? list(pinned) : [];
    const pinnedIds = new Set(favorites.map(({ id }) => id));
    const sessions = recent
      ? list(recent, true)
      : rows.flatMap((row) =>
          row.kind === SessionWorkspace.name &&
          row.name &&
          row.presence.kind === "present" &&
          row.presence.marks[PINNED_MARK] !== true
            ? [item(row.workspace, row.name, row.presence)]
            : [],
        );
    const projectItems = counts.map((project) => {
      const members =
        project.rows?.flatMap((row) =>
          row.kind === SessionWorkspace.name && row.presence.kind === "present"
            ? [item(row.workspace, row.name, row.presence, project.id)]
            : [],
        ) ?? [];
      return {
        id: project.id,
        name: project.name,
        pinned: pinnedProjects.has(project.id),
        count: project.rows ? members.length : undefined,
        sessions: members.sort((a, b) => b.touchedAt - a.touchedAt),
      };
    });
    seen = answers;
    return {
      type: "sessions",
      sessions: sessions
        .filter(({ id }) => !pinnedIds.has(id))
        .sort((a, b) => b.touchedAt - a.touchedAt),
      pinned: favorites,
      projects: projectItems,
    };
  }

  return {
    snapshot,
    invalidate,
    async supportsProjectPins() {
      const list = await mixedPins.catch(() => undefined);
      return list !== undefined;
    },
    async markRead(id: string) {
      const answeredAt = seen.get(id);
      if (!answeredAt) return;
      const session = sessionOf(id as WorkspaceId);
      try {
        await writeReadMark(client, session, answeredAt, context);
        await invalidate();
      } catch (error) {
        if (
          !isChordError(error, "unavailable") &&
          !(
            isChordError(error, "invalid") &&
            messageOf(error)?.key === "markBelow"
          )
        )
          throw error;
      }
    },
  };
}
