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
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
import { raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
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
  boardAction,
  holdBoard,
  readDocument,
  thingsHere,
} from "../src/board.ts";
import {
  type InboxState,
  respondToInboxRequest,
  watchInbox,
} from "../src/inbox.ts";
import { makeSession, readProject } from "../src/project-overview.ts";
import { mutateRow } from "../src/row-actions.ts";
import { browseSessions } from "../src/session-list.ts";

const otherApp = {
  opensWith: { kind: "app", app: ids.view("example.notes.app") },
} as const;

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
      const document = await makeThing.makeThing(
        { kind: DocumentKind.name, name: "Checklist", input: {} },
        context,
      );
      const board = await makeThing.makeThing(
        { kind: BoardKind.name, name: "Sketch", input: {} },
        context,
      );
      await makeThing.makeThing(
        { kind: InstructionsKind.name, name: "Style guide", input: {} },
        context,
      );
      const details = await readProject(client, workspace, context);
      const canvas = await holdBoard(client, workspace, board.thing, context);
      try {
        const fixture = {
          id: "sketch-item",
          x: 16,
          y: 30,
          w: 80,
          h: 20,
          rotation: 0,
          style: { color: "ink", stroke: "thin", fill: "none" },
          body: { kind: "text", text: "Checkout", size: 15 },
        };
        const added = await boardAction(
          canvas,
          "add",
          JSON.stringify(fixture),
          context,
        );
        assert.deepEqual(added, [fixture.id]);
        const read = await canvas.read.readItems({}, context);
        assert.deepEqual(
          read.items.map(({ body }) => body),
          [fixture.body],
        );
        await boardAction(canvas, "undo", JSON.stringify(fixture.id), context);
        const afterUndo = await canvas.read.readItems({}, context);
        assert.deepEqual(afterUndo.items, []);
      } finally {
        canvas.held.release();
      }
      const local = await thingsHere(client, workspace, context);
      assert.equal(local.find(({ id }) => id === board.thing)?.kind, "board");
      assert.equal(
        local.find(({ id }) => id === document.thing)?.kind,
        "document",
      );
      const markdown = await readDocument(
        client,
        workspace,
        document.thing,
        context,
      );
      assert.equal(markdown.markdown, "");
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
