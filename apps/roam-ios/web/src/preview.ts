import { requireElement } from "./dom.ts";
import type { RoamEvent, SessionItem } from "./events.ts";
import { conversationFixture, workingFixture } from "./fixtures.ts";
import type { PreviewSession } from "./preview-contract.ts";
import { TranscriptView } from "./render.ts";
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
let sessions: SessionItem[] = scenes.map((scene, index) => ({
  id: scene.id,
  name: scene.name,
  touchedAt: scenes.length - index,
  working: scene.working,
  attention: scene.working ? "working" : "none",
}));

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
);

function publish(): void {
  transcript.render(entries);
  send({
    type: "transcript",
    session: current.id,
    entries: entries.map((entry) => ({ ...entry })),
    working: current.working,
  });
}

function select(id: string): void {
  const selected = scenes.find((scene) => scene.id === id);
  if (!selected) return;
  current = selected;
  entries = messagesOf(current.records).map((entry) =>
    !current.working && entry.status === "Running"
      ? { ...entry, status: "Stopped" }
      : entry,
  );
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
send({ type: "ready" });
select(current.id);

if (window.webkit?.messageHandlers?.roam) {
  window.roam = {
    ...window.roam,
    scrollToMessage: window.roamPreview.scrollToMessage,
    scrollToBottom: window.roamPreview.scrollToBottom,
  };
  let pulse = 0;
  window.setInterval(() => {
    send({
      type: "preview-pulse",
      message: `${++pulse}:${Math.round(window.scrollY)}`,
    });
  }, 500);
}
