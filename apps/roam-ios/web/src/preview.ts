import type { SessionId } from "@earendil-works/pi-roam/v1";
import { requireElement } from "./dom.ts";
import type { RoamEvent, SessionItem } from "./events.ts";
import {
  conversationFixture,
  paperConversation,
  workingFixture,
} from "./fixtures.ts";
import type { PreviewSession } from "./preview-contract.ts";
import { queuePreview } from "./queue-preview.ts";
import { queueView } from "./queue-view.ts";
import { TranscriptView } from "./render.ts";
import { searchPreview } from "./search-preview.ts";
import { applyTheme, resolveTheme } from "./theme.ts";
import { messagesOf, type TranscriptEntry } from "./transcript.ts";

type PreviewScene = PreviewSession & {
  records: ReturnType<typeof conversationFixture>;
};

const scenes: PreviewScene[] = [
  {
    id: "conversation",
    name: "iPhone transcript design",
    working: false,
    records: conversationFixture(),
  },
  { id: "empty", name: "New session", working: false, records: [] },
  {
    id: "working",
    name: "Live activity preview",
    working: true,
    records: workingFixture(),
  },
];
const initialScene = scenes[0];
if (!initialScene) throw new Error("The preview needs a session");
let current = initialScene;
let entries: TranscriptEntry[] = messagesOf(current.records);
let draftCount = 0;
const creationPreview = document.documentElement.hasAttribute(
  "data-creation-preview",
);
const queueDesign = document.documentElement.hasAttribute("data-queue-preview");
const mentionDesign = document.documentElement.hasAttribute(
  "data-mention-preview",
);
const queue = queuePreview(queueDesign);
const sent = new Map<string, TranscriptEntry[]>();
let finishCreation: (() => void) | undefined;
let sessions: SessionItem[] = scenes.map((scene, index) => ({
  id: scene.id,
  name: scene.name,
  touchedAt: scenes.length - index,
  working: scene.working,
  attention: scene.working ? "working" : "none",
}));
if (creationPreview) sessions = sessions.filter(({ id }) => id !== "empty");

function send(value: RoamEvent): void {
  if (window.parent === window) {
    window.webkit?.messageHandlers?.roam?.postMessage(value);
    return;
  }
  window.parent.postMessage(
    { source: "roam-preview", event: value },
    window.location.origin,
  );
}

const transcript = new TranscriptView(
  requireElement(document, "transcript"),
  (atBottom) => send({ type: "scroll", atBottom }),
  (type, message) => {
    if (type === "copy" && !window.webkit?.messageHandlers?.roam) {
      void window.navigator.clipboard
        ?.writeText(message)
        .catch(() => undefined);
    } else send({ type, message });
  },
  window.webkit?.messageHandlers?.roam
    ? (message, detail, entries) =>
        send({ type: "steps", message, detail, entries: [...entries] })
    : undefined,
  (message) => send({ type: "session-mention", message, session: current.id }),
);

function publish(): void {
  const queued = queue.messages(current.id);
  const event: RoamEvent = {
    type: "transcript",
    session: current.id,
    entries: entries.map((entry) => ({ ...entry })),
    working: current.working,
    queued,
  };
  if (current.id === "conversation" && window.roamPreview) {
    event.composerModel = current.working ? "Opus 5.6" : "Opus 5.5";
    event.composerUsage = "38% · $0.42";
  }
  send(event);
  transcript.render(
    entries,
    current.working,
    queueView(document, queued, (message, edit) => {
      send({
        type: "queue-action",
        session: current.id,
        queueItem: message.item,
        queueSource: message.source,
        editQueueItem: edit,
      });
    }),
  );
}

function select(id: string): void {
  const selected =
    scenes.find((scene) => scene.id === id) ??
    (window.webkit?.messageHandlers?.roam
      ? { id, name: "Session", working: false, records: [] }
      : undefined);
  if (!selected) return;
  current = selected;
  entries = messagesOf(current.records).map((entry) =>
    !current.working && entry.status === "Running"
      ? { ...entry, status: "Stopped" }
      : entry,
  );
  if (
    id === "conversation" &&
    document.documentElement.hasAttribute("data-design-preview")
  ) {
    entries = queueDesign
      ? [
          { id: "queue-user", role: "user", text: "Everywhere please" },
          {
            id: "queue-run",
            role: "tool",
            text: "",
            status: "Running",
            title: "pnpm test auth",
            model: "Opus 5.5",
            runLabel: "Running pnpm test auth",
            runDetail: "9 steps · 48s",
          },
        ]
      : paperConversation();
    current.working = true;
  }
  if (mentionDesign && id === "conversation") {
    const text =
      "Compare @Live activity preview with @session.ts and @Unavailable session please.";
    entries.push({
      id: "preview-mentions",
      role: "user",
      text,
      mentions: [
        { label: "Live activity preview", session: "working" as SessionId },
        { label: "session.ts" },
        { label: "Unavailable session", session: "unavailable" as SessionId },
      ].map((mention) => {
        const at = text.indexOf(`@${mention.label}`);
        return { ...mention, at, end: at + mention.label.length + 1 };
      }),
    });
  }
  if (window.webkit?.messageHandlers?.roam)
    entries.push(...(sent.get(id) ?? []));
  send({ type: "selected", session: current.id });
  send({ type: "sessions", sessions });
  publish();
}

window.roamPreview = {
  showSession: select,
  submit: (text) => {
    if (!text.trim() || current.working) return;
    draftCount++;
    entries = [
      ...entries,
      { id: `preview-draft-${draftCount}`, role: "user", text },
    ];
    publish();
  },
  stop: () => {
    if (!current.working) return;
    current.working = false;
    sessions = sessions.map((session) =>
      session.id === current.id
        ? { ...session, working: false, attention: "none" }
        : session,
    );
    send({ type: "sessions", sessions });
    entries = entries.map((entry) =>
      entry.status === "Running" ? { ...entry, status: "Stopped" } : entry,
    );
    publish();
  },
  scrollToMessage: (id) => transcript.scrollToMessage(id),
  scrollToBottom: () => transcript.scrollToBottom(),
};

applyTheme(resolveTheme());
select(current.id);

if (window.webkit?.messageHandlers?.roam) {
  const nativePreview = window.roamPreview;
  let detailDefault = 2;
  let created = 0;
  window.roam = {
    ...window.roam,
    select: async (id) => select(id),
    openMention: async (id) => {
      const session = scenes.find((scene) => scene.id === id);
      if (!session)
        throw new Error(
          "This session is no longer available or you don’t have access.",
        );
      select(id);
      return session.name;
    },
    search: async (query) => searchPreview(query),
    cancelSearch: () => {},
    openSearchMessage: async (session, _, entry) => {
      select(session);
      const hit = searchPreview("").messages.find(
        (hit) => hit.entry === Number(entry),
      );
      if (!hit) throw new Error("This message is no longer available.");
      const existing = entries.find(({ text }) => text.includes(hit.text));
      if (existing) {
        transcript.scrollToMessage(existing.id);
        return;
      }
      const id = `search-preview-${entry}`;
      entries.push({
        id,
        role: "assistant",
        text: hit.text,
        timestamp: hit.time,
      });
      publish();
      transcript.scrollToMessage(id);
    },
    projectOverview: async () => ({ state: "unavailable" }),
    conversationPath: async () => "",
    defaultDetail: async () => detailDefault,
    setPreference: async (key, value) => {
      if (key !== "pi.transcript.detail") return;
      if (document.documentElement.hasAttribute("data-fail-detail-write")) {
        document.documentElement.removeAttribute("data-fail-detail-write");
        throw new Error("Could not save your default");
      }
      detailDefault = Number(value);
    },
    mentionFiles: async (query) =>
      query
        ? [
            {
              path: "/code/src/session.ts",
              name: "session.ts",
              folder: "src/auth",
              machine: "preview",
            },
            {
              path: "/code/src/session.test.ts",
              name: "session.test.ts",
              folder: "src/auth",
              machine: "preview",
            },
          ].filter(({ name }) => name.includes(query))
        : [],
    setDetail: (value) => transcript.setDetail(Number(value)),
    rowActions: async () => {
      throw new Error("Row actions are managed by the native preview.");
    },
    mutateRow: async () => {
      throw new Error("Row actions are managed by the native preview.");
    },
    projectFolders: async (_, path) =>
      !path || path === "/home/preview"
        ? {
            path: "/home/preview",
            up: "/home",
            rows: [{ name: "sample", path: "/home/preview/sample" }],
          }
        : { path, up: path.slice(0, path.lastIndexOf("/")) || null, rows: [] },
    createProject: async () =>
      document.documentElement.hasAttribute("data-fail-project-create")
        ? { error: "The folder is no longer available." }
        : { id: "preview-project" },
    create: async (project = "") => {
      const id = `preview-created-${++created}`;
      scenes.push({ id, name: "New session", working: false, records: [] });
      sessions = [
        {
          id,
          name: "New session",
          working: false,
          touchedAt: Date.now(),
          attention: "none",
          project: project || undefined,
        },
        ...sessions,
      ];
      send({ type: "sessions", sessions });
      return id;
    },
    submit: async (text, session, delivery) => {
      const active = session === current.id && current.working;
      if (document.documentElement.hasAttribute("data-slow-input-preview"))
        await new Promise<void>((resolve) => window.setTimeout(resolve, 5_000));
      const entry = queue.send(session, text, active, delivery);
      if (entry) sent.set(session, [...(sent.get(session) ?? []), entry]);
      if (session !== current.id) return;
      if (entry) entries = [...entries, entry];
      current.working = true;
      publish();
    },
    abort: async () => {
      queue.stop(current.id);
      nativePreview.stop();
    },
    takeQueueItem: async (session, item, source) => {
      const taken = queue.take(session, Number(item), source);
      if (session === current.id) publish();
      return taken;
    },
    scrollToMessage: window.roamPreview.scrollToMessage,
    scrollToBottom: window.roamPreview.scrollToBottom,
  };
  if (creationPreview) {
    window.roam.select = async (id) => {
      select(id);
      if (id === "working") finishCreation?.();
    };
    window.roam.create = async () => {
      await new Promise<void>((resolve) => {
        finishCreation = resolve;
      });
      finishCreation = undefined;
      sessions = [
        ...sessions,
        {
          id: "empty",
          name: "New session",
          touchedAt: Date.now(),
          working: false,
          attention: "none",
        },
      ];
      send({ type: "sessions", sessions });
      return "empty";
    };
    window.roam.submit = async (text, session) => {
      const entry: TranscriptEntry = {
        id: `preview-draft-${++draftCount}`,
        role: "user",
        text,
      };
      sent.set(session, [...(sent.get(session) ?? []), entry]);
      if (session === current.id) select(session);
    };
  }
  let pulse = 0;
  window.setInterval(() => {
    send({
      type: "preview-pulse",
      message: `${++pulse}:${Math.round(window.scrollY)}`,
    });
  }, 500);
}
send({ type: "ready" });
