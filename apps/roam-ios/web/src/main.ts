import { createHost, webSocketLink } from "@earendil-works/chord";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/chord/context";
import {
  PI_WORKSPACE,
  SelectionList,
  type SessionId,
  sessionOf,
  uuidv7,
  Workspace,
  type WorkspaceId,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import {
  AgentConversation,
  ROOT_MAIN,
  SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";
import type {
  ConversationView,
  EntryRecord,
} from "@earendil-works/pi-roam/v1/web";
import { requireElement } from "./dom.ts";
import type { RoamEvent, SessionItem } from "./events.ts";
import { TranscriptView } from "./render.ts";
import { applyTheme, resolveTheme } from "./theme.ts";
import { watchTheme } from "./theme-preferences.ts";
import { messagesOf } from "./transcript.ts";

type Client = ReturnType<typeof createHost>;

type ActiveConversation = {
  session: SessionId;
  entries: () => Promise<readonly EntryRecord[]>;
  working: () => boolean;
  submit: (text: string) => Promise<void>;
  abort: () => Promise<void>;
  previous: string;
  updating: boolean;
};

let client: Client | undefined;
let active: ActiveConversation | undefined;
let currentSession = "";
type Parent = Awaited<ReturnType<typeof loadParent>>;

function loadParent(client: Client, parentId: WorkspaceId) {
  return client.get(Workspace, { workspace: parentId }, context);
}

let parent: Parent | undefined;
type RecentSelection = Awaited<ReturnType<typeof loadRecentSelection>>;
let recentSelection: RecentSelection;
let refreshTimer: ReturnType<typeof setInterval> | undefined;
let previousSessions = "";
let selectionWarningSent = false;
let connectionGeneration = 0;
let preferences: ReturnType<typeof watchTheme> | undefined;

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
    const transcript = {
      entries: messagesOf(items),
      working: conversation.working(),
    };
    const serialized = JSON.stringify(transcript);
    if (serialized !== conversation.previous) {
      conversation.previous = serialized;
      transcriptView.render(transcript.entries);
      send({
        type: "transcript",
        session: conversation.session,
        ...transcript,
      });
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
);

async function select(session: string): Promise<void> {
  if (!client) throw new Error("Connect to Roam first");
  currentSession = session;
  const feed = await client.get(
    AgentConversation,
    { session: session as SessionId, conversation: ROOT_MAIN },
    context,
  );
  const read = withTicks<typeof AgentConversation, ["read"]>(feed, "read");
  const write = withTicks<typeof AgentConversation, ["send"]>(feed, "send");
  const stop = withTicks<typeof AgentConversation, ["stop"]>(feed, "stop");
  if (!read || !write || !stop)
    throw new Error("Conversation permissions are missing");
  active = {
    session: session as SessionId,
    entries: async () => {
      const { items } = await read.entries(
        { limit: 100, order: "descending" },
        context,
      );
      return items as readonly EntryRecord[];
    },
    working: () => workingOf(read.view.value as ConversationView | null),
    submit: async (text) => {
      await write.submit(
        { parts: [text], whenBusy: "followUp", requestId: uuidv7() },
        context,
      );
    },
    abort: async () => {
      await stop.abort(context);
    },
    previous: "",
    updating: false,
  };
  send({ type: "selected", session });
  await refreshTranscript();
}

async function loadRecentSelection() {
  if (!client) return undefined;
  return client.get(
    SelectionList,
    {
      screen: "iphone-sessions",
      selection: "ad.ui.recent-sessions",
      workspace: PI_WORKSPACE,
    },
    context,
    { follow: ["list"] },
  );
}

function nearbySessions(): SessionItem[] {
  return (parent?.children.value.rows ?? [])
    .filter(
      (row) =>
        row.kind === SessionWorkspace.name &&
        row.presence.kind === "present" &&
        row.name !== "",
    )
    .map((row) => {
      const presence = row.presence;
      if (presence.kind !== "present") throw new Error("Unreachable");
      const summary = presence.summary as { run?: string } | null;
      const working = summary?.run === "busy";
      return {
        id: row.workspace,
        name: row.name,
        touchedAt: presence.touchedAt,
        working,
        attention: working ? "working" : "none",
      };
    });
}

async function refreshSessions(): Promise<void> {
  let sessions = nearbySessions();
  if (!recentSelection) {
    try {
      recentSelection = await loadRecentSelection();
    } catch {
      if (!selectionWarningSent) {
        selectionWarningSent = true;
        reportError(
          new Error(
            "Recent sessions are unavailable. Showing workspace sessions.",
          ),
        );
      }
    }
  }
  const rows = recentSelection?.list.value.rows;
  if (rows) {
    sessions = rows
      .filter((row) => row.kind === SessionWorkspace.name && row.name !== "")
      .map((row) => ({
        id: sessionOf(row.row as WorkspaceId),
        name: row.name,
        touchedAt: row.touchedAt,
        working: row.attention === "working",
        attention: row.attention,
      }));
  }
  sessions.sort((a, b) => b.touchedAt - a.touchedAt);
  const serialized = JSON.stringify(sessions);
  if (serialized !== previousSessions) {
    previousSessions = serialized;
    send({ type: "sessions", sessions });
  }
}

async function create(): Promise<void> {
  if (!parent) throw new Error("Connect to Roam first");
  const make = withTicks<typeof Workspace, ["make"]>(parent, "make");
  if (!make?.makeWorkspace)
    throw new Error("Session creation permission is missing");
  const { workspace } = await make.makeWorkspace(
    {
      kind: SessionWorkspace.name,
      name: "New session",
      input: { nameFromFirstMessage: true },
    },
    context,
  );
  await refreshSessions();
  await select(sessionOf(workspace));
}

async function connect(
  origin: string,
  token: string,
  session: string,
): Promise<void> {
  const generation = ++connectionGeneration;
  preferences = undefined;
  if (refreshTimer) clearInterval(refreshTimer);
  if (client) await client.close(context);
  if (generation !== connectionGeneration) return;
  active = undefined;
  parent = undefined;
  recentSelection = undefined;
  currentSession = session;
  previousSessions = "";
  selectionWarningSent = false;
  send({ type: "connecting" });
  const secureOrigin = origin.replace(/\/$/, "");
  const socket = new WebSocket(`${secureOrigin.replace(/^http/, "ws")}/chord`, [
    "pi-roam",
    `pi.token.${token}`,
  ]);
  socket.addEventListener("open", () => {
    if (generation === connectionGeneration) send({ type: "socket-open" });
  });
  socket.addEventListener("close", () => {
    if (generation !== connectionGeneration) return;
    send({ type: "reconnecting" });
    setTimeout(() => {
      if (generation === connectionGeneration) {
        void connect(secureOrigin, token, currentSession).catch(reportError);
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
  if (generation !== connectionGeneration) return;
  const themePreferences = watchTheme(client, (theme) => {
    if (generation !== connectionGeneration) return;
    applyTheme(theme);
    send({ type: "theme", origin: secureOrigin, theme });
  });
  preferences = themePreferences;
  if (session) {
    const current = await client.get(
      Workspace,
      { workspace: session as WorkspaceId },
      context,
    );
    const parentId = current.info.value?.parent;
    if (!parentId) throw new Error("The session has no parent workspace");
    parent = await client.get(Workspace, { workspace: parentId }, context);
  } else {
    parent = await client.get(Workspace, { workspace: PI_WORKSPACE }, context);
    transcriptView.render([]);
  }
  await parent.children.watch(context);
  await refreshSessions();
  if (session) await select(session);
  if (generation !== connectionGeneration) return;
  send({ type: "connected", origin: secureOrigin });
  refreshTimer = setInterval(() => {
    void refreshTranscript();
    void refreshSessions();
    themePreferences.refresh();
  }, 500);
}

window.roam = {
  connect: (origin, token, session) =>
    connect(origin, token, session).catch((error) => {
      reportError(error);
      throw error;
    }),
  select: (session) =>
    select(session).catch((error) => {
      reportError(error);
      throw error;
    }),
  create: () =>
    create().catch((error) => {
      reportError(error);
      throw error;
    }),
  submit: async (text) => {
    if (!active) throw new Error("Select a session first");
    await active.submit(text);
  },
  abort: async () => {
    if (!active) throw new Error("Select a session first");
    await active.abort();
  },
  setPreference: async (key, value) => {
    if (!preferences) throw new Error("Connect to Roam first");
    await preferences.set(key, value);
  },
  scrollToMessage: (message) => transcriptView.scrollToMessage(message),
  scrollToBottom: () => transcriptView.scrollToBottom(),
};

applyTheme(resolveTheme());
send({ type: "ready" });
