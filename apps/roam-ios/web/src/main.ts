import { createHost, webSocketLink } from "@earendil-works/chord";
import {
  BACKGROUND_CONTEXT as context,
  withAbortSignal,
} from "@earendil-works/chord/context";
import {
  Me,
  PI_WORKSPACE,
  type SessionId,
  Workspace,
  type WorkspaceId,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import type { ForwardId } from "@earendil-works/pi-roam/v1/ports";
import {
  AgentConversation,
  ROOT_MAIN,
  SessionSpend,
  SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";
import type {
  ConversationView,
  EntryRecord,
} from "@earendil-works/pi-roam/v1/web";
import {
  boardAction,
  holdBoard,
  mayShareBoard,
  readDocument,
  thingsHere,
} from "./board.ts";
import { boardCanvas } from "./board-canvas.ts";
import { changesBridge } from "./changes-bridge.ts";
import {
  type ComposerModel,
  contextUsed,
  usageLabel,
  watchComposerModel,
  watchStartModel,
} from "./composer-model.ts";
import {
  type Delivery,
  queuedMessages,
  sendInput,
  takeQueueItem,
  watchReturned,
} from "./conversation-input.ts";
import { requireElement } from "./dom.ts";
import type { RoamEvent } from "./events.ts";
import {
  browseFiles,
  browseMachineHome,
  fileMarkdown,
  openFile,
} from "./files.ts";
import { respondToInboxRequest, watchInbox } from "./inbox.ts";
import {
  changeMachinePort,
  conversationPorts,
  readMachinePorts,
  readMachines,
} from "./machine-settings.ts";
import { modelChoice, setConversationModel } from "./model-choice.ts";
import { watchModels } from "./models.ts";
import { startLocation, watchPlaces } from "./places.ts";
import { pluginAction, readPluginSettings } from "./plugin-settings.ts";
import { createProject, projectFolders } from "./project-create.ts";
import { makeSession, readProject } from "./project-overview.ts";
import {
  providerBrowser,
  readProviderSettings,
  removeProvider,
  submitProviderKey,
  writeDefaultModel,
} from "./provider-settings.ts";
import { watchPush } from "./push.ts";
import { queueView } from "./queue-view.ts";
import { TranscriptView } from "./render.ts";
import { mutateRow, readRowActions } from "./row-actions.ts";
import { projectFiles, searchRoam } from "./search.ts";
import { browseSessions } from "./session-list.ts";
import {
  DETAIL_KEY,
  readDefaultDetail,
  readSettings,
  writeDefaultDetail,
} from "./settings.ts";
import {
  type HelperDetail,
  helperAction,
  watchSubagents,
} from "./subagents.ts";
import { applyTheme, resolveTheme } from "./theme.ts";
import { watchTheme } from "./theme-preferences.ts";
import { messagesOf } from "./transcript.ts";

type Client = ReturnType<typeof createHost>;

type ActiveConversation = {
  changes: ReturnType<typeof changesBridge>;
  modelState?: ComposerModel;
  contextUsed: () => number | undefined;
  releaseModel?: () => void;
  cost?: () => number | undefined;
  releaseCost?: () => void;
  session: SessionId;
  key: ConversationKey;
  entries: () => Promise<readonly EntryRecord[]>;
  working: () => boolean;
  failure: () => string | undefined;
  queued: () => ReturnType<typeof queuedMessages>;
  take: (item: number, source: "queued" | "returned") => Promise<boolean>;
  close: () => void;
  abort: () => Promise<void>;
  previous: string;
  updating: boolean;
};

let client: Client | undefined;
let active: ActiveConversation | undefined;
let currentSession = "";
let currentKey = ROOT_MAIN;
type Parent = Awaited<ReturnType<typeof loadParent>>;

function loadParent(client: Client, parentId: WorkspaceId) {
  return client.get(Workspace, { workspace: parentId }, context);
}

let parent: Parent | undefined;
let sessionBrowser: ReturnType<typeof browseSessions> | undefined;
let inbox: ReturnType<typeof watchInbox> | undefined;
let releaseModels: (() => void) | undefined;
let modelRequest = "";
let releaseStartModel: (() => void) | undefined;
let releasePlaces: (() => void) | undefined;
let refreshingSessions: typeof sessionBrowser;
let refreshTimer: ReturnType<typeof setInterval> | undefined;
let previousSessions = "";
let selectionWarningSent = false;
let sessionsOrigin = "";
let connectionGeneration = 0;
let selectionGeneration = 0;
let searchRequest: AbortController | undefined;
let online = false;
let releaseHelpers: (() => void) | undefined;
let renderedHelper = "";
let showingBoard:
  | {
      controller: AbortController;
      ticket: string;
      hold?: Awaited<ReturnType<typeof holdBoard>>;
      close?: () => void;
    }
  | undefined;
let boardView: ReturnType<typeof boardCanvas> | undefined;
let preferences: ReturnType<typeof watchTheme> | undefined;
let push: ReturnType<typeof watchPush> | undefined;

function stopHelpers() {
  releaseHelpers?.();
  releaseHelpers = undefined;
}

function closeBoard() {
  const active = showingBoard;
  showingBoard = undefined;
  active?.controller.abort();
  active?.close?.();
  active?.hold?.held.release();
}

function pushCommands() {
  if (!push) throw new Error("Notification settings are unavailable.");
  return push;
}

function send(value: RoamEvent): void {
  const handler = window.webkit?.messageHandlers?.roam;
  if (handler) {
    handler.postMessage(value);
  } else {
    window.dispatchEvent(new CustomEvent("roam:event", { detail: value }));
  }
}

function workingOf(view: ConversationView | null): boolean {
  const live = view?.docs["pi.live"] as { run?: unknown } | undefined;
  return live?.run !== undefined;
}

function reportError(error: unknown): void {
  send({ type: "error", message: String(error) });
}

async function refreshTranscript(): Promise<void> {
  const conversation = active;
  if (!conversation || conversation.updating) return;
  conversation.updating = true;
  try {
    const items = await conversation.entries();
    if (active !== conversation) return;
    const composerUsage = usageLabel(
      conversation.contextUsed(),
      conversation.modelState?.contextWindow ?? undefined,
      conversation.cost?.(),
    );
    const transcript = {
      entries: messagesOf(items),
      composerUsage,
      composerModel: conversation.modelState?.name ?? undefined,
      modelState: conversation.modelState,
      working: conversation.working(),
      failure: conversation.failure(),
      queued: conversation.queued(),
    };
    const serialized = JSON.stringify(transcript);
    if (serialized !== conversation.previous) {
      conversation.previous = serialized;
      send({
        type: "transcript",
        session: conversation.session,
        conversation: String(conversation.key),
        origin: sessionsOrigin,
        ...transcript,
      });
      transcriptView.render(
        transcript.entries,
        transcript.working,
        queueView(document, transcript.queued, (message, edit) => {
          if (active !== conversation) return;
          send({
            type: "queue-action",
            session: conversation.session,
            origin: sessionsOrigin,
            queueItem: message.item,
            queueSource: message.source,
            editQueueItem: edit,
          });
        }),
        transcript.failure,
      );
    }
  } catch (error) {
    if (active === conversation) reportError(error);
  } finally {
    conversation.updating = false;
  }
}

let lastAtBottom = true;
const transcriptView = new TranscriptView(
  requireElement(document, "transcript"),
  (atBottom: boolean) => {
    if (atBottom === lastAtBottom) return;
    lastAtBottom = atBottom;
    send({ type: "scroll", atBottom });
  },
  (type, message) => send({ type, message }),
  (message, detail, entries) =>
    send({ type: "steps", message, detail, entries: [...entries] }),
  (message) => {
    if (active)
      send({
        type: "session-mention",
        message,
        session: active.session,
        conversation: String(active.key),
        origin: sessionsOrigin,
      });
  },
  (file, name) => {
    if (active)
      send({
        type: "file-mention",
        session: active.session,
        conversation: String(active.key),
        origin: sessionsOrigin,
        file: { ...file, name, workspace: active.session, kind: "file" },
      });
  },
);

async function select(
  session: string,
  key = ROOT_MAIN,
  anchor?: number,
): Promise<void> {
  if (!client) throw new Error("Connect to Roam first");
  const generation = connectionGeneration;
  const selection = ++selectionGeneration;
  const feed = await client.get(
    AgentConversation,
    { session: session as SessionId, conversation: key },
    context,
  );
  const read = withTicks<typeof AgentConversation, ["read"]>(feed, "read");
  const stop = withTicks<typeof AgentConversation, ["stop"]>(feed, "stop");
  const sender = withTicks<typeof AgentConversation, ["send"]>(feed, "send");
  const identity = sender
    ? await client.get(Me, {}, context).catch((error) => {
        feed.release();
        throw error;
      })
    : undefined;
  if (
    generation !== connectionGeneration ||
    selection !== selectionGeneration
  ) {
    identity?.release();
    feed.release();
    return;
  }
  if (!read) {
    identity?.release();
    feed.release();
    throw new Error("Conversation read permission is missing");
  }
  let returned: Awaited<ReturnType<typeof watchReturned>> | undefined;
  const around =
    anchor === undefined
      ? undefined
      : await read
          .entries(
            {
              minEntry: Math.max(1, anchor - 25) as EntryRecord["id"],
              maxEntry: (anchor + 25) as EntryRecord["id"],
              order: "descending",
              limit: 60,
            },
            context,
          )
          .catch((error) => {
            identity?.release();
            feed.release();
            throw error;
          });
  const older = (around?.items ?? []) as readonly EntryRecord[];
  if (
    generation !== connectionGeneration ||
    selection !== selectionGeneration
  ) {
    identity?.release();
    feed.release();
    return;
  }
  active?.close();
  stopHelpers();
  currentSession = session;
  currentKey = key;
  const conversation: ActiveConversation = {
    session: session as SessionId,
    key,
    changes: changesBridge(client, session as SessionId, key, context),
    contextUsed: () =>
      contextUsed((read.view.value as ConversationView | null)?.entries ?? []),
    entries: async () => {
      const { items } = await read.entries(
        { limit: 100, order: "descending" },
        context,
      );
      const latest = items as readonly EntryRecord[];
      if (!older.length) return latest;
      return [
        ...new Map(
          [...older, ...latest].map((item) => [item.id, item]),
        ).values(),
      ].sort((a, b) => a.id - b.id);
    },
    working: () => workingOf(read.view.value as ConversationView | null),
    failure: () => {
      const view = read.view.value as ConversationView | null;
      const live = view?.docs["pi.live"] as
        | { runFailure?: { reason?: unknown } }
        | undefined;
      const reason = live?.runFailure?.reason;
      return typeof reason === "string" ? reason : undefined;
    },
    queued: () => {
      const me = identity?.me.value;
      const back = returned?.messages() ?? [];
      const pending = queuedMessages(
        read.view.value as ConversationView | null,
        me?.kind === "person" ? me.person : undefined,
      );
      return [
        ...pending.filter(({ item }) => !back.some((row) => row.item === item)),
        ...back,
      ];
    },
    take: async (item, source) => {
      if (!sender) throw new Error("Conversation send permission is missing");
      return takeQueueItem(sender, item, source, context);
    },
    close: () => {
      conversation.releaseModel?.();
      conversation.releaseCost?.();
      void returned?.stop();
      identity?.release();
      feed.release();
    },
    abort: async () => {
      if (!stop) throw new Error("Conversation stop permission is missing");
      await stop.abort(context);
    },
    previous: "",
    updating: false,
  };
  active = conversation;
  transcriptView.startAtEnd(anchor === undefined);
  conversation.releaseModel = watchComposerModel(
    client,
    { session: conversation.session, conversation: key },
    (model) => {
      if (active !== conversation) return;
      conversation.modelState = model;
    },
  );
  void watchComposerCost(client, conversation).catch(() => undefined);
  if (sender) {
    void watchReturned(sender, context)
      .then((watch) => {
        if (active !== conversation) {
          void watch.stop();
          return;
        }
        returned = watch;
      })
      .catch((error) => {
        if (active === conversation) reportError(error);
      });
  }
  send({
    type: "selected",
    session,
    conversation: String(key),
    origin: sessionsOrigin,
  });
  await refreshTranscript();
}

async function watchComposerCost(
  client: Client,
  conversation: ActiveConversation,
) {
  const { session } = conversation;
  const spend = await client
    .get(SessionSpend, { session }, context)
    .catch(() => undefined);
  if (spend && active === conversation) {
    const read = withTicks<typeof SessionSpend, ["read"]>(spend, "read");
    if (read) {
      const watch = await read.spend.watch(context).catch(() => undefined);
      if (watch && active === conversation) {
        conversation.cost = () =>
          watch.value?.conversations.reduce(
            (total, row) => total + row.costs.total,
            0,
          );
        conversation.releaseCost = () => {
          void watch.stop();
          spend.release();
        };
      } else {
        await watch?.stop();
        spend.release();
      }
    } else spend.release();
  } else spend?.release();
}

async function refreshSessions(): Promise<void> {
  const browser = sessionBrowser;
  if (!browser || refreshingSessions === browser) return;
  refreshingSessions = browser;
  try {
    const snapshot = await browser.snapshot();
    if (!snapshot || sessionBrowser !== browser) return;
    const serialized = JSON.stringify(snapshot);
    if (serialized !== previousSessions) {
      previousSessions = serialized;
      send({ ...snapshot, origin: sessionsOrigin });
    }
  } catch (error) {
    if (sessionBrowser === browser && !selectionWarningSent) {
      selectionWarningSent = true;
      reportError(error);
    }
  } finally {
    if (refreshingSessions === browser) refreshingSessions = undefined;
  }
}

async function create(
  project: string,
  choice = "",
  machine = "",
): Promise<string> {
  if (!online || !parent || !client) throw new Error("Connect to Roam first");
  const generation = connectionGeneration;
  const workspace = project ? (project as WorkspaceId) : PI_WORKSPACE;
  const session = await makeSession(
    client,
    workspace,
    context,
    modelChoice(choice),
    startLocation(project, machine),
  );
  if (generation !== connectionGeneration)
    throw new Error("Connection changed");
  return session;
}

async function submit(
  text: string,
  session: string,
  delivery: Delivery,
  mentions?: string,
): Promise<void> {
  if (!client || !session) throw new Error("Select a session first");
  const generation = connectionGeneration;
  const feed = await client.get(
    AgentConversation,
    {
      session: session as SessionId,
      conversation: active?.session === session ? active.key : ROOT_MAIN,
    },
    context,
  );
  try {
    if (generation !== connectionGeneration)
      throw new Error("Connection changed");
    const write = withTicks<typeof AgentConversation, ["send"]>(feed, "send");
    if (!write) throw new Error("Conversation send permission is missing");
    if (active?.session === session) transcriptView.scrollToBottom();
    await sendInput(write, text, delivery, context, mentions);
  } finally {
    feed.release();
  }
}

function stopInbox() {
  void inbox?.stop().catch(() => undefined);
  inbox = undefined;
}

function stopModels() {
  releaseModels?.();
  releaseModels = undefined;
  modelRequest = "";
}

function stopStartModel() {
  releaseStartModel?.();
  releaseStartModel = undefined;
  releasePlaces?.();
  releasePlaces = undefined;
}

function showPlaces(workspace: WorkspaceId) {
  if (!online || !client) return;
  releasePlaces = watchPlaces(client, workspace, (places) =>
    send({ type: "places", origin: sessionsOrigin, places }),
  );
}

window.addEventListener("pagehide", () => {
  stopInbox();
  stopModels();
  stopStartModel();
});

async function connect(
  origin: string,
  token: string,
  session: string,
  device: string,
  key = ROOT_MAIN,
): Promise<void> {
  stopInbox();
  stopModels();
  stopStartModel();
  push?.stop();
  push = undefined;
  const generation = ++connectionGeneration;
  online = false;
  searchRequest?.abort();
  preferences = undefined;
  if (refreshTimer) clearInterval(refreshTimer);
  const previousClient = client;
  client = undefined;
  closeBoard();
  active?.close();
  stopHelpers();
  active = undefined;
  parent = undefined;
  sessionBrowser = undefined;
  currentSession = session;
  previousSessions = "";
  selectionWarningSent = false;
  transcriptView.render([]);
  send({ type: "connecting" });
  if (previousClient) await previousClient.close(context);
  if (generation !== connectionGeneration) return;
  const secureOrigin = origin.replace(/\/$/, "");
  sessionsOrigin = secureOrigin;
  const socket = new WebSocket(`${secureOrigin.replace(/^http/, "ws")}/chord`, [
    "pi-roam",
    `pi.token.${token}`,
  ]);
  socket.addEventListener("open", () => {
    if (generation === connectionGeneration) send({ type: "socket-open" });
  });
  socket.addEventListener("close", () => {
    if (generation !== connectionGeneration) return;
    stopInbox();
    stopModels();
    stopStartModel();
    stopHelpers();
    closeBoard();
    push?.stop();
    push = undefined;
    online = false;
    searchRequest?.abort();
    send({ type: "reconnecting" });
    setTimeout(() => {
      if (generation === connectionGeneration) {
        void connect(
          secureOrigin,
          token,
          currentSession,
          device,
          currentKey,
        ).catch(reportError);
      }
    }, 3_000);
  });
  client = createHost({
    readyTimeout: 30_000,
    onError: (error) => {
      if (generation === connectionGeneration) reportError(error);
    },
  });
  client.connect(
    webSocketLink(socket),
    { principal: { kind: "server" } },
    context,
  );
  await client.load([], context);
  if (
    generation !== connectionGeneration ||
    socket.readyState >= WebSocket.CLOSING
  )
    return;
  push = watchPush(client, device, (state) => {
    send({ type: "push", origin: secureOrigin, push: state });
  });
  let waiting = new Set<string>();
  const browser = browseSessions(client, (session) => waiting.has(session));
  sessionBrowser = browser;
  inbox = watchInbox(client, (state) => {
    if (generation !== connectionGeneration) return;
    waiting = new Set(
      state.waiting.flatMap((row) => (row.session ? [row.session] : [])),
    );
    void browser.invalidate();
    send({ type: "inbox", origin: secureOrigin, inbox: state });
  });
  const themePreferences = watchTheme(client, (theme) => {
    if (generation !== connectionGeneration) return;
    applyTheme(theme);
    send({ type: "theme", origin: secureOrigin, theme });
  });
  preferences = themePreferences;
  let nextParent: Parent;
  if (session) {
    const current = await client.get(
      Workspace,
      { workspace: session as WorkspaceId },
      context,
    );
    const parentId = current.info.value?.parent;
    if (generation !== connectionGeneration) return;
    if (!parentId) throw new Error("The session has no parent workspace");
    nextParent = await client.get(Workspace, { workspace: parentId }, context);
  } else {
    nextParent = await client.get(
      Workspace,
      { workspace: PI_WORKSPACE },
      context,
    );
  }
  if (generation !== connectionGeneration) return;
  parent = nextParent;
  if (!session) transcriptView.render([]);
  await refreshSessions();
  if (generation !== connectionGeneration) return;
  if (session) await select(session, key);
  if (generation !== connectionGeneration) return;
  const identity = await client.get(Me, {}, context).catch(() => undefined);
  const me = identity?.me.value;
  identity?.release();
  if (
    generation !== connectionGeneration ||
    socket.readyState >= WebSocket.CLOSING
  )
    return;
  online = true;
  send({
    type: "connected",
    origin: secureOrigin,
    person: me?.kind === "person" ? me.person : undefined,
  });
  refreshTimer = setInterval(() => {
    void refreshTranscript();
    void refreshSessions();
    themePreferences.refresh();
  }, 500);
}

async function respondInInbox(
  id: string,
  response: Parameters<typeof respondToInboxRequest>[2],
) {
  if (!online || !client)
    return { error: "Inbox is offline. Reconnect and try again." };
  const current = inbox;
  try {
    return await respondToInboxRequest(client, id, response);
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Could not reach the request.",
    };
  } finally {
    await current?.refresh();
  }
}

window.roam = {
  thingsHere: async (workspace) => {
    if (!client || !online) throw new Error("Roam is offline");
    return await thingsHere(client, workspace as WorkspaceId, context);
  },
  documentText: async (workspace, id) => {
    if (!client || !online) throw new Error("Roam is offline");
    const text = await readDocument(
      client,
      workspace as WorkspaceId,
      id,
      context,
    );
    return text.markdown;
  },
  board: async (command, a, b, c) => {
    if (command === "close") {
      if (showingBoard?.ticket === a) closeBoard();
      return;
    }
    if (!client || !online) throw new Error("Roam is offline");
    if (command !== "open") {
      if (showingBoard?.ticket !== a || !showingBoard.hold)
        throw new Error("Board is closed");
      const scoped = withAbortSignal(showingBoard.controller.signal, context);
      return await boardAction(showingBoard.hold, command, b, scoped);
    }
    closeBoard();
    const host = client;
    const controller = new AbortController();
    const board: NonNullable<typeof showingBoard> = { controller, ticket: c };
    showingBoard = board;
    const scoped = withAbortSignal(controller.signal, context);
    const workspace = a as WorkspaceId;
    try {
      const hold = await holdBoard(host, workspace, b, scoped);
      if (showingBoard !== board) {
        hold.held.release();
        return;
      }
      board.hold = hold;
      const watch = await hold.read.items.watch(scoped);
      if (showingBoard !== board) {
        await watch.stop();
        return;
      }
      board.close = () => {
        void watch.stop();
      };
      const canSend = await mayShareBoard(host, workspace, scoped).catch(
        () => false,
      );
      if (showingBoard !== board) return;
      const publish = async () => {
        if (showingBoard === board)
          send({
            type: "board-state",
            detail: board.ticket,
            origin: sessionsOrigin,
            message: JSON.stringify({
              items: watch.value.rows,
              canDraw: !!hold.draw,
              canSend,
            }),
          });
      };
      watch.start(publish);
      await publish();
    } catch (error) {
      if (showingBoard === board) {
        closeBoard();
        throw error;
      }
    }
  },
  boardCanvas: (command, value, theme) => {
    if (theme) applyTheme(JSON.parse(theme));
    document.documentElement.style.colorScheme = "dark";
    boardView ??= boardCanvas((kind, message) => {
      if (kind === "board-text" || kind === "board-ink")
        send({ type: kind, message });
    });
    if (command === "show") boardView.show(JSON.parse(value));
    if (command === "mode") boardView.mode(value);
    if (command === "region") return JSON.stringify(boardView.region());
  },
  watchHelpers: (session, mode, selected, request) => {
    stopHelpers();
    if (!client || !online || mode === "off" || active?.session !== session)
      return;
    const source = active;
    const identity = { session, origin: sessionsOrigin, detail: request };
    releaseHelpers = watchSubagents(
      client,
      source.session,
      mode === "list",
      selected,
      context,
      (helpers, stopHelpers, archiveHelpers, mainHelpers) => {
        if (active === source)
          send({
            type: "subagents",
            ...identity,
            helpers,
            stopHelpers,
            archiveHelpers,
            mainHelpers,
          });
      },
      (detail) => {
        if (active === source)
          send({
            type: "helper-detail",
            ...identity,
            helperDetail: JSON.stringify(detail),
          });
      },
      () => {
        if (active === source)
          send({
            type: "subagents",
            ...identity,
            message: "Could not read helpers.",
          });
      },
      source.key,
    );
  },
  helperAction: async (session, key, command, text) => {
    if (!client || !online || active?.session !== session)
      throw new Error("Conversation is unavailable");
    await helperAction(client, active.session, key, command, text, context);
  },
  renderHelper: (json, theme) => {
    if (theme) applyTheme(JSON.parse(theme));
    document.documentElement.style.colorScheme = "dark";
    const detail = JSON.parse(json) as HelperDetail;
    if (renderedHelper !== detail.conversation) {
      renderedHelper = detail.conversation;
      transcriptView.startAtEnd();
    }
    transcriptView.render(detail.entries, detail.working);
  },
  fileMarkdown,
  files: async (command, a, b, c) => {
    const host = client;
    if (!online || !host) return { kind: "away" };
    try {
      if (command !== "browse") {
        const generation = connectionGeneration;
        const result = await openFile(
          host,
          a as WorkspaceId,
          b,
          c,
          command === "download",
          context,
        );
        return generation === connectionGeneration
          ? result
          : { kind: "failed" };
      }
      const current = active;
      if (!current) return { kind: "failed" };
      const cached = await current.changes("cached", "");
      const entries = b ? [] : await current.entries();
      const result = await browseFiles(
        host,
        current.session,
        current.key,
        a,
        b,
        Number(c),
        "files" in cached && "stack" in cached ? cached : { kind: "no-folder" },
        entries,
        context,
      );
      return active === current ? result : { kind: "failed" };
    } catch {
      return { kind: "failed" };
    }
  },
  changes: async (session, key, command, value) => {
    if (!online) return { kind: "away" };
    const conversation = active;
    if (
      !conversation ||
      conversation.session !== session ||
      conversation.key !== key
    )
      return { kind: "failed" };
    const result = await conversation.changes(command, value);
    return active === conversation && online ? result : { kind: "failed" };
  },
  answerInboxRequest: (id, text) =>
    respondInInbox(id, { kind: "answer", text }),
  declineInboxRequest: (id) => respondInInbox(id, { kind: "decline" }),
  waitingInboxRequest: async (id) => {
    const row = await inbox?.waitingRequest(id);
    return row ?? null;
  },
  moreInboxHistory: async () => {
    await inbox?.moreHistory();
  },
  refreshInbox: async () => {
    await inbox?.refresh();
  },
  watchModels: (workspace, agents, request, recent) => {
    stopModels();
    modelRequest = request;
    const modelWorkspace = (workspace || PI_WORKSPACE) as WorkspaceId;
    const report = (models: NonNullable<RoamEvent["models"]>) =>
      send({
        type: "models",
        origin: sessionsOrigin,
        modelRequest: request,
        models,
      });
    if (!online || !client) {
      report({
        status: "failed",
        issue: "Models are offline.",
        recent: [],
        sources: [],
      });
      return;
    }
    releaseModels = watchModels(
      client,
      { workspace: modelWorkspace, agents },
      recent,
      report,
    );
  },
  stopModels: (request) => {
    if (modelRequest === request) stopModels();
  },
  watchStartModel: (workspace) => {
    stopStartModel();
    if (!online || !client) return;
    showPlaces(workspace as WorkspaceId);
    releaseStartModel = watchStartModel(
      client,
      workspace as WorkspaceId,
      (startModel) =>
        send({
          type: "start-model",
          origin: sessionsOrigin,
          modelWorkspace: workspace,
          startModel,
        }),
    );
  },
  stopStartModel: () => {
    stopStartModel();
    showPlaces(PI_WORKSPACE);
  },
  projectFolders: async (machine, path) => {
    if (!online || !client) return { error: "Connect to Roam first." };
    try {
      return await projectFolders(client, machine, path, context);
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  },
  createProject: async (name, machine, folder) => {
    if (!online || !client) return { error: "Connect to Roam first." };
    try {
      const id = await createProject(client, name, machine, folder, context);
      return { id };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  },
  changeModel: async (session, conversation, choice) => {
    const target = active;
    if (
      !online ||
      !client ||
      !target ||
      target.session !== session ||
      target.key !== conversation
    )
      return { error: "The conversation is no longer open." };
    try {
      const model = modelChoice(choice);
      if (!model) return { error: "Choose a model first." };
      await setConversationModel(
        client,
        target.session,
        target.key,
        model,
        context,
      );
      return {};
    } catch (error) {
      return {
        error:
          error instanceof Error ? error.message : "Couldn’t change the model.",
      };
    }
  },
  registerDevice: async (registration) => pushCommands().register(registration),
  setPushPreferences: async (preferences) =>
    pushCommands().setPreferences(preferences),
  unregisterDevice: async () => pushCommands().unregister(),
  testPush: async () => pushCommands().test(),
  conversationPath: async () => {
    if (!active) throw new Error("Select a conversation first.");
    const conversation = active;
    const path = `/at/w/${encodeURIComponent(conversation.session)}`;
    if (conversation.key === ROOT_MAIN) return `${path}?app=pi.coding.app`;
    const records = await conversation.entries();
    if (active !== conversation) throw new Error("Conversation changed.");
    const entry = records.reduce(
      (latest, record) => Math.max(latest, record.id),
      0,
    );
    if (!entry)
      throw new Error("This conversation has no addressable message.");
    return `${path}/~c/${encodeURIComponent(conversation.key)}/~entry/${entry}?app=pi.coding.app`;
  },
  defaultDetail: async () => {
    if (!online || !client) throw new Error("Connect to Roam first");
    return readDefaultDetail(client, context);
  },
  mentionFiles: async (query, project) => {
    if (!online || !client || !query) return [];
    return projectFiles(
      client,
      (project || PI_WORKSPACE) as WorkspaceId,
      query,
      context,
    );
  },
  setDetail: (value) => transcriptView.setDetail(Number(value)),
  connect: (origin, token, session, device = "") =>
    connect(origin, token, session, device).catch((error) => {
      reportError(error);
      throw error;
    }),
  select: (session) =>
    select(session).catch((error) => {
      reportError(error);
      throw error;
    }),
  openMention: async (session, conversation) => {
    const host = client;
    const previous = active;
    try {
      if (!host || !online) throw new Error("Not connected");
      const workspace = await host.get(
        Workspace,
        { workspace: session as SessionId },
        context,
      );
      let name: string;
      try {
        const info = workspace.info.value;
        if (!info.present || info.kind !== SessionWorkspace.name)
          throw new Error("Missing session");
        name = info.name;
      } finally {
        workspace.release();
      }
      if (client !== host || active !== previous)
        throw new Error("Conversation changed");
      const key = (conversation || ROOT_MAIN) as ConversationKey;
      await select(session, key);
      if (active?.session !== session || active.key !== key)
        throw new Error("Conversation changed");
      return name;
    } catch {
      throw new Error(
        "This session is no longer available or you don’t have access.",
      );
    }
  },
  openSearchMessage: async (session, conversation, entry) => {
    await select(session, conversation as ConversationKey, Number(entry));
    if (
      active?.session !== session ||
      active.key !== conversation ||
      !transcriptView.scrollToEntry(entry)
    )
      throw new Error("This message is no longer available.");
  },
  search: async (query, project) => {
    if (!client || !online)
      return { offline: true, messages: [], files: [], unavailable: [] };
    searchRequest?.abort();
    const request = new AbortController();
    searchRequest = request;
    const results = await searchRoam(
      client,
      project ? (project as WorkspaceId) : undefined,
      query,
      withAbortSignal(request.signal, context),
    );
    request.signal.throwIfAborted();
    return results;
  },
  cancelSearch: () => searchRequest?.abort(),
  pluginSettings: async (command, a, b) => {
    const host = client;
    const generation = connectionGeneration;
    if (!online || !host) return null;
    try {
      const result =
        command === "list"
          ? await readPluginSettings(host, context)
          : await pluginAction(host, command, a, b, context);
      return generation === connectionGeneration ? result : null;
    } catch {
      return null;
    }
  },
  machineSettings: async (
    command: string,
    workspace: string,
    machine: string,
    a: string,
    b: string,
    c: string,
  ) => {
    const host = client;
    const generation = connectionGeneration;
    if (!online || !host) return null;
    const at = (workspace || PI_WORKSPACE) as WorkspaceId;
    const id = machine as MachineId;
    try {
      if (command === "change") {
        await changeMachinePort(host, at, id, a as ForwardId, b, context);
        return generation === connectionGeneration;
      }
      const result =
        command === "list"
          ? await readMachines(host, context)
          : command === "ports"
            ? await readMachinePorts(host, at, id, context)
            : command === "conversation" && active
              ? await conversationPorts(
                  host,
                  active.session,
                  active.key,
                  context,
                )
              : command === "files"
                ? await browseMachineHome(
                    host,
                    at,
                    id,
                    a,
                    b,
                    Number(c),
                    context,
                  )
                : null;
      return generation === connectionGeneration ? result : null;
    } catch {
      return null;
    }
  },
  providerSettings: async () => {
    if (!online || !client) throw new Error("Connect to Roam first");
    const generation = connectionGeneration;
    const result = await readProviderSettings(client, context);
    if (generation !== connectionGeneration)
      throw new Error("Connection changed");
    return result;
  },
  providerAction: async (action, value) => {
    if (!online || !client) throw new Error("Connect to Roam first");
    if (action === "default") await writeDefaultModel(client, value, context);
    else if (action === "remove") await removeProvider(client, value, context);
  },
  providerBrowser: async (action, type, id, name, ticket, callback, origin) => {
    if (!online || !client) return null;
    try {
      return await providerBrowser(
        client,
        action,
        type,
        id,
        name,
        ticket,
        callback,
        new URL(origin).origin,
        context,
      );
    } catch {
      return null;
    }
  },
  submitProviderKey: async (type, id, key, name, api, baseUrl) => {
    if (!online || !client) return false;
    return submitProviderKey(
      client,
      type,
      id,
      key,
      name,
      api,
      baseUrl,
      context,
    );
  },
  settings: async () => {
    if (!online || !client) throw new Error("Connect to Roam first");
    const generation = connectionGeneration;
    const result = await readSettings(client, context);
    if (generation !== connectionGeneration)
      throw new Error("Connection changed");
    return result;
  },
  projectOverview: async (project) => {
    if (!online || !client || !parent) return { state: "offline" };
    const generation = connectionGeneration;
    const result = await readProject(client, project as WorkspaceId, context);
    if (generation !== connectionGeneration)
      throw new Error("Connection changed");
    return result;
  },
  rowActions: async (id) => {
    if (!online || !client) throw new Error("Roam is offline.");
    const rowClient = client;
    const generation = connectionGeneration;
    const pinProjects = await sessionBrowser?.supportsProjectPins();
    const actions = await readRowActions(
      rowClient,
      id as WorkspaceId,
      !!pinProjects,
      context,
    );
    if (generation !== connectionGeneration)
      throw new Error("Connection changed");
    return actions;
  },
  mutateRow: async (id, action, value) => {
    if (!online || !client)
      throw new Error("Roam is offline. Reconnect and try again.");
    const generation = connectionGeneration;
    await mutateRow(client, id as WorkspaceId, action, value, context);
    if (generation !== connectionGeneration)
      throw new Error("Connection changed");
    if (
      (action === "archive" || action === "delete") &&
      currentSession === id
    ) {
      ++selectionGeneration;
      active?.close();
      stopHelpers();
      active = undefined;
      currentSession = "";
      transcriptView.render([], false);
    }
    await sessionBrowser?.invalidate();
    await refreshSessions();
  },
  create,
  showConversation: async (session) => {
    if (session && active?.session === session)
      await sessionBrowser?.markRead(session);
  },
  submit,
  takeQueueItem: async (session, item, source) => {
    const conversation = active;
    if (!conversation || conversation.session !== session)
      throw new Error("Conversation changed");
    const taken = await conversation.take(Number(item), source);
    if (active === conversation) await refreshTranscript();
    return taken;
  },
  abort: async () => {
    if (!active) throw new Error("Select a session first");
    await active.abort();
  },
  setPreference: async (key, value) => {
    if (key === DETAIL_KEY) {
      if (!online || !client) throw new Error("Connect to Roam first");
      return writeDefaultDetail(client, Number(value), context);
    }
    if (!preferences) throw new Error("Connect to Roam first");
    await preferences.set(key, value);
  },
  scrollToMessage: (message) => transcriptView.scrollToMessage(message),
  scrollToBottom: () => transcriptView.scrollToBottom(),
};

applyTheme(resolveTheme());
send({ type: "ready" });
