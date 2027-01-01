import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as context,
  MyMarks,
  PI_WORKSPACE,
  Question,
  Request,
  SessionRequestWrites,
  sessionOf,
  Workspace,
  withAbortSignal,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { BoardKind } from "@earendil-works/pi-roam/v1/canvas";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
import { raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import { ReadAt, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  ids,
  owner,
  person,
  ROOT_CONVERSATION,
  testServer,
  thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { AskElevation } from "@earendil-works/pi-roam/v1/worker";
import {
  type InboxState,
  respondToInboxRequest,
  watchInbox,
} from "../src/inbox.ts";
import { makeSession, readProject } from "../src/project-overview.ts";
import { mutateRow } from "../src/row-actions.ts";
import {
  browseSessions,
  opensInCoding,
  sessionAttention,
} from "../src/session-list.ts";

const facts = (run: string, busy: number, read = 10) => ({
  summary: { run, busy, answeredAt: 20, main: "1" },
  marks: { [ReadAt.name]: read },
});

const otherApp = {
  opensWith: { kind: "app", app: ids.view("example.notes.app") },
} as const;
const coding = { opensWith: { kind: "app", app: CodingApp } } as const;
const unset = { opensWith: null } as const;

test("the phone ignores Global's app and follows the deepest explicit app below it", () => {
  assert.equal(opensInCoding([otherApp]), true);
  assert.equal(opensInCoding([otherApp, unset]), true);
  assert.equal(opensInCoding([unset, coding, otherApp, unset]), false);
  assert.equal(opensInCoding([unset, otherApp, coding]), true);
  assert.equal(
    opensInCoding([
      unset,
      { opensWith: { kind: "view", view: ids.view("example.board") } },
    ]),
    true,
  );
});

test("Home and drawer data follow live app assignments without losing Global sessions", async (t) => {
  const ui = fileURLToPath(new URL("../../../../plugins/ui/", import.meta.url));
  const server = await testServer(
    { bases: "installed", plugins: [ui] },
    context,
  );
  t.after(() => server.close(context));
  const identity = await owner(server, context);
  const client = await server.client(identity, context);
  const store = await thingsStore(server.host, context);
  const root = await client.get(
    Workspace,
    { workspace: PI_WORKSPACE },
    context,
  );
  const make = withTicks<typeof Workspace, ["make"]>(root, "make");
  assert.ok(make);
  const project = await make.makeWorkspace(
    { kind: Project.name, name: "Notebook", input: { folder: process.cwd() } },
    context,
  );
  const pinnedInside = await makeSession(client, project.workspace, context);
  const recentInside = await makeSession(client, project.workspace, context);
  const pinnedGlobal = await makeSession(client, PI_WORKSPACE, context);
  const recentGlobal = await makeSession(client, PI_WORKSPACE, context);
  await mutateRow(client, pinnedInside, "pin", "", context);
  await mutateRow(client, pinnedGlobal, "pin", "", context);
  await store.setOpensWith(
    { workspace: store.pi, opensWith: otherApp.opensWith },
    context,
  );
  const browser = browseSessions(client);
  const initial = await browser.snapshot();
  assert.ok(initial);
  assert.ok(initial.projects?.some(({ id }) => id === project.workspace));
  assert.ok(initial.pinned?.some(({ id }) => id === pinnedInside));
  assert.ok(initial.sessions?.some(({ id }) => id === recentInside));
  await store.setOpensWith(
    { workspace: project.workspace, opensWith: otherApp.opensWith },
    context,
  );
  let hidden: Awaited<ReturnType<typeof browser.snapshot>>;
  for (let attempt = 0; attempt < 30; attempt++) {
    const snapshot = await browser.snapshot();
    if (
      snapshot &&
      !snapshot.projects?.some(({ id }) => id === project.workspace)
    ) {
      hidden = snapshot;
      break;
    }
    await delay(20);
  }
  assert.ok(hidden);
  assert.deepEqual(
    hidden.pinned?.map(({ id }) => id),
    [pinnedGlobal],
  );
  assert.deepEqual(
    hidden.sessions?.map(({ id }) => id),
    [recentGlobal],
  );
  assert.deepEqual(
    new Set(hidden.searchSessions?.map(({ id }) => id)),
    new Set([pinnedInside, recentInside]),
  );
  await mutateRow(client, project.workspace, "pin", "", context);
  const hiddenPin = await browseSessions(client).snapshot();
  assert.ok(!hiddenPin?.projects?.some(({ id }) => id === project.workspace));
});

test("the Inbox reads beyond the first page of waiting and history", {
  timeout: 20_000,
}, async (t) => {
  const server = await testServer({ bases: "installed" }, context);
  t.after(() => server.close(context));
  const identity = await owner(server, context);
  const client = await server.client(identity, context);
  const workspace = await makeSession(client, PI_WORKSPACE, context);
  const raise = (label: string) =>
    server.host.root(async (ctx) => {
      const things = await ctx.get(Things, {});
      return raiseAsServer(
        things,
        Question,
        {
          workspace,
          input: { question: label },
          why: "Review the changes.",
          by: { kind: "plugin", plugin: ids.plugin("test.inbox") },
        },
        ctx,
      );
    }, context);
  for (let i = 0; i < 101; i++) {
    await raise(`Waiting ${i}`);
    const { request } = await raise(`History ${i}`);
    const held = await client.get(Request, { request }, context);
    const respond = withTicks(held, "respond");
    assert.ok(respond);
    await respond.decline({}, context);
    held.release();
  }
  let state: InboxState | undefined;
  const inbox = watchInbox(client, (next) => {
    state = next;
  });
  t.after(async () => {
    await inbox.stop();
    await client.close(context);
  });
  await inbox.refresh();
  assert.equal(state?.status, "ready");
  assert.equal(state.waiting.length, 101);
  assert.equal(state.history.length, 25);
  assert.equal(state.moreHistory, true);
  await inbox.moreHistory();
  assert.equal(state.history.length, 101);
  assert.equal(state.waiting.at(-1)?.text, "Waiting 0");
  assert.equal(state.waiting.at(-1)?.session, undefined);
  assert.equal(state.history.at(-1)?.text, "History 0");
});

test("the request Inbox supplies waiting rows and session marks, then follows answers from another client", {
  timeout: 20_000,
}, async (t) => {
  const server = await testServer({ bases: "installed" }, context);
  t.after(() => server.close(context));
  const identity = await owner(server, context);
  const client = await server.client(identity, context);
  const other = await server.client(identity, context);
  const workspace = await makeSession(client, PI_WORKSPACE, context);
  const session = sessionOf(workspace);
  const raise = (
    invocation: string,
    type: string,
    input: { question?: string; choices?: string[] },
  ) =>
    server.host.root(
      async (ctx) => {
        const writes = await ctx.get(SessionRequestWrites, { session });
        return writes.raise(
          {
            type,
            input,
            why: "Review the changes.",
            invocation,
            origin: {
              conversation: ROOT_CONVERSATION,
              toolCall: `ask-${invocation}`,
            },
          },
          ctx,
        );
      },
      context,
      { principal: { kind: "worker", session } },
    );
  const choices = await raise("1", Question.name, {
    question: "Which label?",
    choices: ["Save", "Done"],
  });
  const written = await raise("2", Question.name, {
    question: "What changed?",
  });
  const access = await raise("3", AskElevation.name, {});

  let state: InboxState | undefined;
  const browser = browseSessions(
    client,
    (id) => state?.waiting.some((row) => row.session === id) === true,
  );
  const inbox = watchInbox(client, (next) => {
    state = next;
    void browser.invalidate();
  });
  t.after(async () => {
    await inbox.stop();
    await Promise.all([client.close(context), other.close(context)]);
  });

  await inbox.refresh();
  assert.equal(state?.status, "ready");
  assert.equal(state.waiting.length, 3);
  const choice = state.waiting.find((row) => row.id === choices.request);
  assert.equal(choice?.session, session);
  assert.equal(choice?.conversation, ROOT_CONVERSATION);
  assert.equal(
    choice?.webPath,
    `/at/w/${encodeURIComponent(workspace)}/-/~inbox/${encodeURIComponent(choices.request)}?app=pi.coding.app`,
  );
  assert.equal(choice?.text, "Which label?");
  assert.deepEqual(choice?.choices, ["Save", "Done"]);
  assert.equal(choice?.written, false);
  assert.equal(choice?.canAnswer, true);
  assert.equal(
    state.waiting.find((row) => row.id === written.request)?.written,
    true,
  );
  const writtenLimit = state.waiting.find(
    (row) => row.id === written.request,
  )?.answerLimit;
  assert.equal(writtenLimit, 4000);
  const role = state.waiting.find((row) => row.id === access.request);
  assert.equal(role?.kind, AskElevation.name);
  assert.equal(role?.canAnswer, false);
  const before = await browser.snapshot();
  assert.equal(
    before?.sessions?.find((row) => row.id === session)?.attention,
    "needs-you",
  );

  const cancelled = withAbortSignal(AbortSignal.abort(), context);
  await assert.rejects(() =>
    respondToInboxRequest(
      client,
      access.request,
      { kind: "decline" },
      cancelled,
    ),
  );
  const accessHold = await other.get(
    Request,
    { request: access.request },
    context,
  );
  const view = withTicks(accessHold, "view");
  assert.ok(view);
  const stillOpen = await view.read({}, context);
  assert.equal(stillOpen.outcome, null);
  const pendingRequest = await inbox.waitingRequest(access.request);
  assert.notEqual(pendingRequest, null);

  await assert.rejects(() =>
    respondToInboxRequest(client, choices.request, {
      kind: "answer",
      text: "Not offered",
    }),
  );
  await assert.rejects(() =>
    respondToInboxRequest(client, written.request, {
      kind: "answer",
      text: "x".repeat(writtenLimit + 1),
    }),
  );
  const reply = await respondToInboxRequest(other, choices.request, {
    kind: "answer",
    text: "Save",
  });
  assert.equal(reply, "sent");
  const stale = await respondToInboxRequest(client, choices.request, {
    kind: "answer",
    text: "Done",
  });
  assert.equal(stale, "closed");
  const settledRequest = await inbox.waitingRequest(choices.request);
  assert.equal(settledRequest, null);
  const typed = await respondToInboxRequest(client, written.request, {
    kind: "answer",
    text: "The label changed.",
  });
  assert.equal(typed, "sent");
  const declined = await respondToInboxRequest(client, access.request, {
    kind: "decline",
  });
  assert.equal(declined, "sent");
  const duplicate = await respondToInboxRequest(client, access.request, {
    kind: "decline",
  });
  assert.equal(duplicate, "closed");
  for (let tries = 0; state.history.length < 3 && tries < 100; tries++)
    await delay(20);
  assert.deepEqual(state.waiting, []);
  assert.equal(state.history.length, 3);
  const resolved = state.history.find((row) => row.id === choices.request);
  assert.equal(resolved?.answerText, "Save");
  assert.equal(resolved?.youAnswered, true);
  assert.equal(resolved?.outcome, "resolved");
  assert.ok(resolved.closedAt && resolved.closedAt >= resolved.raisedAt);
  assert.equal(
    state.history.find((row) => row.id === access.request)?.youDeclined,
    true,
  );
  assert.equal(
    state.history.find((row) => row.id === written.request)?.answerText,
    "The label changed.",
  );
  const after = await browser.snapshot();
  assert.equal(
    after?.sessions?.find((row) => row.id === session)?.attention,
    "none",
  );
});

test("rows show pending requests ahead of run status and read marks", () => {
  assert.equal(sessionAttention(facts("busy", 1), true), "needs-you");
  assert.equal(sessionAttention(facts("busy", 1), false), "working");
  assert.equal(sessionAttention(facts("failed", 0), false), "failed");
});

test("the server's stop status and abort reason are separate from failure and unread status", () => {
  assert.equal(sessionAttention(facts("stopped", 0), false), "stopped");
  const failed = facts("failed", 0);
  assert.equal(
    sessionAttention(
      { ...failed, summary: { ...failed.summary, reason: "aborted" } },
      false,
    ),
    "stopped",
  );
  assert.equal(sessionAttention(facts("idle", 0), false), "unread");
  assert.equal(sessionAttention(facts("idle", 0, 20), false), "none");
});

test("an answer without a stored read mark is not unread", () => {
  assert.equal(
    sessionAttention({ summary: facts("idle", 0).summary, marks: {} }, false),
    "none",
  );
});

test("mixed Roam pins keep sessions of pinned projects out of Recents", async () => {
  const ui = fileURLToPath(new URL("../../../../plugins/ui/", import.meta.url));
  const server = await testServer(
    { bases: "installed", plugins: [ui] },
    context,
  );
  try {
    const identity = await owner(server, context);
    const client = await server.client(identity, context);
    try {
      const root = await client.get(
        Workspace,
        { workspace: PI_WORKSPACE },
        context,
      );
      const maker = withTicks<typeof Workspace, ["make"]>(root, "make");
      assert.ok(maker);
      const { workspace } = await maker.makeWorkspace(
        {
          kind: Project.name,
          name: "Project",
          input: { folder: process.cwd() },
        },
        context,
      );
      const nested = await makeSession(client, workspace, context);
      const personal = await makeSession(client, PI_WORKSPACE, context);
      const ordinary = await makeSession(client, PI_WORKSPACE, context);
      for (const id of [workspace, personal]) {
        await mutateRow(client, id, "pin", "", context);
      }
      const state = await browseSessions(client).snapshot();
      const project = state?.projects?.find(({ id }) => id === workspace);
      assert.equal(project?.pinned, true);
      assert.deepEqual(
        project?.sessions.map(({ id }) => id),
        [nested],
      );
      assert.deepEqual(
        state?.pinned?.map(({ id }) => id),
        [personal],
      );
      assert.deepEqual(
        state?.sessions?.map(({ id }) => id),
        [ordinary],
      );
      await mutateRow(client, workspace, "unpin", "", context);
      await mutateRow(client, personal, "unpin", "", context);
      const after = await browseSessions(client).snapshot();
      assert.deepEqual(after?.pinned, []);
      assert.equal(
        after?.projects?.find(({ id }) => id === workspace)?.pinned,
        false,
      );
      assert.ok(after?.sessions?.some(({ id }) => id === nested));
    } finally {
      await client.close(context);
    }
  } finally {
    await server.close(context);
  }
});

test("Roam places a session below the requested project and falls back to native session pins", async () => {
  const server = await testServer({ bases: "installed" }, context);
  try {
    const identity = await owner(server, context);
    const client = await server.client(identity, context);
    try {
      const root = await client.get(
        Workspace,
        { workspace: PI_WORKSPACE },
        context,
      );
      const maker = withTicks<typeof Workspace, ["make"]>(root, "make");
      assert.ok(maker);
      const { workspace } = await maker.makeWorkspace(
        {
          kind: Project.name,
          name: "Project",
          input: { folder: process.cwd() },
        },
        context,
      );
      const overview = await readProject(client, workspace, context);
      assert.equal(overview.state, "ready");
      assert.equal(overview.canStart, true);
      assert.ok(overview.location?.endsWith(process.cwd()));
      assert.deepEqual(overview.documents, []);
      const reader = await person(
        server,
        { name: "Reader", in: [workspace], role: "viewer" },
        context,
      );
      const viewer = await server.client(reader, context);
      try {
        const view = await readProject(viewer, workspace, context);
        assert.equal(view.state, "ready");
        assert.equal(view.canStart, false);
        await assert.rejects(
          makeSession(viewer, workspace, context),
          /can’t start/,
        );
      } finally {
        await viewer.close(context);
      }
      const place = await client.get(Workspace, { workspace }, context);
      const makeThing = withTicks<typeof Workspace, ["make"]>(place, "make");
      assert.ok(makeThing);
      await makeThing.makeThing(
        { kind: DocumentKind.name, name: "Checklist", input: {} },
        context,
      );
      await makeThing.makeThing(
        { kind: BoardKind.name, name: "Sketch", input: {} },
        context,
      );
      await makeThing.makeThing(
        { kind: InstructionsKind.name, name: "Style guide", input: {} },
        context,
      );
      const details = await readProject(client, workspace, context);
      assert.deepEqual(
        details.documents?.map(({ name }) => name),
        ["Checklist", "Sketch"],
      );
      assert.equal(
        details.settings?.find(({ id }) => id === "instructions")?.detail,
        "1",
      );
      const session = await makeSession(client, workspace, context);
      const created = await client.get(
        Workspace,
        { workspace: session },
        context,
      );
      assert.equal(created.info.value.parent, workspace);
      const marks = await client.get(MyMarks, {}, context);
      await marks.set(
        {
          workspace: session,
          row: session,
          mark: "pi.coding.pinned",
          value: true,
        },
        context,
      );
      const state = await browseSessions(client).snapshot();
      assert.deepEqual(
        state?.pinned?.map(({ id }) => id),
        [session],
      );
      assert.equal(
        state?.projects?.find(({ id }) => id === workspace)?.sessions[0]?.id,
        session,
      );
      const archive = withTicks<typeof Workspace, ["move"]>(root, "move");
      assert.ok(archive);
      await archive.archiveWorkspace({ workspace, archived: true }, context);
      const archived = await readProject(client, workspace, context);
      assert.equal(archived.state, "archived");
      await archive.removeWorkspace({ workspace }, context);
      const removed = await readProject(client, workspace, context);
      assert.equal(removed.state, "unavailable");
    } finally {
      await client.close(context);
    }
  } finally {
    await server.close(context);
  }
});

test("a project watch invalidates the snapshot, not an idle refresh", async () => {
  function watched<T>(value: T) {
    let notify = async () => {};
    return {
      value,
      watch: async () => ({
        start: (next: typeof notify) => {
          notify = next;
        },
        stop: async () => {
          notify = async () => {};
        },
      }),
      change: () => notify(),
    };
  }
  const project = {
    workspace: "project",
    name: "Project",
    kind: "pi.coding.project",
    presence: { kind: "present" },
  };
  const root = watched({ rows: [project] });
  const member = {
    workspace: "session",
    name: "Session",
    kind: SessionWorkspace.name,
    presence: { kind: "present", touchedAt: 10, ...facts("idle", 0) },
  };
  const children = watched({ rows: [member] });
  const client: unknown = {
    get: async (contract: unknown, key: { workspace: string }) => {
      if (contract !== Workspace) throw new Error("Unavailable");
      return {
        info: { value: { workspace: key.workspace } },
        children: key.workspace === PI_WORKSPACE ? root : children,
      };
    },
  };
  const browser = browseSessions(
    client as Parameters<typeof browseSessions>[0],
  );

  const initial = await browser.snapshot();
  assert.equal(initial?.projects?.[0]?.name, "Project");
  const idle = await browser.snapshot();
  assert.equal(idle, undefined);
  member.presence.summary.answeredAt += 1;
  await children.change();
  const changed = await browser.snapshot();
  assert.equal(changed?.projects?.length, 1);
  const before = initial?.projects?.[0]?.sessions[0];
  const after = changed?.projects?.[0]?.sessions[0];
  assert.ok(before?.actionVersion && after?.actionVersion);
  assert.equal(after.touchedAt, before.touchedAt);
  assert.equal(after.attention, before.attention);
  assert.notEqual(after.actionVersion, before.actionVersion);
  const settled = await browser.snapshot();
  assert.equal(settled, undefined);
  root.value = { rows: [] };
  await root.change();
  const removed = await browser.snapshot();
  assert.deepEqual(removed?.projects, []);
  await children.change();
  const afterRemoval = await browser.snapshot();
  assert.equal(afterRemoval, undefined);
});
