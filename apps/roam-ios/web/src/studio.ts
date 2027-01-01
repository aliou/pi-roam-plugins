import "./preview-contract.ts";
import type { RoamEvent, SessionItem } from "./events.ts";
import { applyTheme, resolveTheme } from "./theme.ts";
import type { TranscriptEntry } from "./transcript.ts";

function element<T extends HTMLElement>(id: string): T {
  const value = document.getElementById(id);
  if (!value) throw new Error(`Preview element ${id} is missing`);
  return value as T;
}

const frame = element<HTMLIFrameElement>("preview-frame");
const phone = element("phone");
const draft = element<HTMLTextAreaElement>("draft");
const drawers = [
  element("session-drawer"),
  element("outline-drawer"),
  element("settings-drawer"),
];
const drafts = new Map<string, string>();
let selected = "conversation";
let sessions: SessionItem[] = [];
let entries: TranscriptEntry[] = [];
let working = false;
let atBottom = true;
let hasUnread = false;

function updateLatestButton(): void {
  element("latest-button").hidden = atBottom || frame.hidden;
  element("latest-button").classList.toggle("unread", hasUnread);
}

function updateComposer(): void {
  const send = element<HTMLButtonElement>("send-button");
  send.hidden = working;
  send.disabled = working || draft.value.trim() === "";
  element("stop-button").hidden = !working;
}

function closeDrawers(): void {
  for (const drawer of drawers) drawer.hidden = true;
}

function preview(): Window {
  const content = frame.contentWindow;
  if (!content) throw new Error("The preview is still loading");
  return content;
}

function openDrawer(id: string): void {
  closeDrawers();
  element(id).hidden = false;
}

function drawSessions(): void {
  const query = element<HTMLInputElement>("session-search")
    .value.trim()
    .toLowerCase();
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "#session-list [data-session]",
  )) {
    button.hidden = !(button.textContent ?? "").toLowerCase().includes(query);
  }
}

function renderSessions(): void {
  for (const id of ["session-list", "home-sessions"])
    renderSessionList(element(id));
  drawSessions();
}

function renderSessionList(list: HTMLElement): void {
  list.replaceChildren();
  for (const session of sessions) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `session-row${session.id === selected ? " selected" : ""}`;
    button.dataset.session = session.id;
    const copy = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = session.name;
    const detail = document.createElement("small");
    detail.textContent = session.working
      ? "Working · fixture"
      : "Fixture transcript";
    copy.append(name, detail);
    button.append(copy);
    button.addEventListener("click", () => {
      drafts.set(selected, draft.value);
      selected = session.id;
      preview().roamPreview?.showSession(selected);
      draft.value = drafts.get(selected) ?? "";
      updateComposer();
      showConversation();
      closeDrawers();
      renderSessions();
    });
    list.append(button);
  }
}

function renderOutline(): void {
  const list = element("outline-list");
  list.replaceChildren();
  for (const entry of entries.filter((entry) => entry.role === "user")) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = entry.text;
    button.addEventListener("click", () => {
      preview().roamPreview?.scrollToMessage(entry.id);
      closeDrawers();
    });
    list.append(button);
  }
  element<HTMLButtonElement>("outline-button").disabled = !list.hasChildNodes();
}

function setAppearance(theme: "light" | "dark"): void {
  phone.dataset.theme = theme;
  applyTheme(
    resolveTheme(undefined, undefined, { version: 1, value: theme }),
    phone,
  );
  preview().document.documentElement.style.colorScheme = theme;
}

function showConversation(): void {
  for (const id of ["shell-screen", "shell-tabs"]) element(id).hidden = true;
  for (const id of [
    "preview-frame",
    "composer",
    "home-button",
    "settings-button",
  ]) {
    element(id).hidden = false;
  }
  updateLatestButton();
}

function showTab(tab: string): void {
  for (const id of [
    "preview-frame",
    "composer",
    "home-button",
    "settings-button",
  ]) {
    element(id).hidden = true;
  }
  for (const id of ["shell-screen", "shell-tabs"]) element(id).hidden = false;
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "[data-tab]",
  )) {
    const key = button.dataset.tab ?? "";
    const active = key === tab;
    element(`tab-${key}`).hidden = !active;
    button.setAttribute("aria-pressed", String(active));
    if (active) element("tab-title").textContent = button.textContent;
  }
  updateLatestButton();
}

frame.addEventListener("load", () => {
  preview().roamPreview?.showSession(selected);
  setAppearance(phone.dataset.theme === "dark" ? "dark" : "light");
});

window.addEventListener("message", (message) => {
  if (
    message.origin !== window.location.origin ||
    message.source !== frame.contentWindow
  )
    return;
  const value = message.data as
    | { source?: string; event?: RoamEvent }
    | undefined;
  if (value?.source !== "roam-preview" || !value.event) return;
  const event = value.event;
  if (event.type === "sessions") {
    sessions = event.sessions ?? [];
    renderSessions();
  } else if (event.type === "selected") {
    selected = event.session ?? selected;
    renderSessions();
  } else if (event.type === "transcript") {
    if (event.session !== selected) return;
    entries = event.entries ?? [];
    working = event.working ?? false;
    element("session-name").textContent =
      sessions.find((session) => session.id === selected)?.name ?? "Session";
    element("session-status").textContent = working
      ? "Working · fixture"
      : "Preview transcript";
    updateComposer();
    renderOutline();
  }
  if (event.type === "transcript" && !atBottom) hasUnread = true;
  if (event.type === "scroll") {
    atBottom = event.atBottom ?? true;
    if (atBottom) hasUnread = false;
  }
  updateLatestButton();
  element("preview-event").textContent =
    `${event.type}${event.entries ? ` · ${event.entries.length} entries` : ""}`;
});

element("sessions-button").addEventListener("click", () =>
  openDrawer("session-drawer"),
);
element("home-button").addEventListener("click", () => showTab("sessions"));
element("shell-search").addEventListener("click", () => {
  openDrawer("session-drawer");
  element("session-search").focus();
});
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-tab]",
)) {
  button.addEventListener("click", () =>
    showTab(button.dataset.tab ?? "sessions"),
  );
}
element("outline-button").addEventListener("click", () =>
  openDrawer("outline-drawer"),
);
element("settings-button").addEventListener("click", () =>
  openDrawer("settings-drawer"),
);
for (const button of document.querySelectorAll("[data-close]"))
  button.addEventListener("click", closeDrawers);
element("session-search").addEventListener("input", drawSessions);
element("new-button").addEventListener("click", () => {
  drafts.set(selected, draft.value);
  selected = "empty";
  preview().roamPreview?.showSession(selected);
  draft.value = drafts.get(selected) ?? "";
  updateComposer();
  showConversation();
  closeDrawers();
});
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-theme]",
)) {
  button.addEventListener("click", () => {
    phone.dataset.theme = button.dataset.theme;
    setAppearance(button.dataset.theme === "dark" ? "dark" : "light");
    closeDrawers();
  });
}
element("stop-button").addEventListener("click", () =>
  preview().roamPreview?.stop(),
);
element("latest-button").addEventListener("click", () => {
  preview().roamPreview?.scrollToBottom();
  atBottom = true;
  hasUnread = false;
  updateLatestButton();
});
element("composer").addEventListener("submit", (submitEvent) => {
  submitEvent.preventDefault();
  preview().roamPreview?.submit(draft.value);
  draft.value = "";
  updateComposer();
});
draft.addEventListener("input", () => {
  draft.style.height = "auto";
  draft.style.height = `${Math.min(draft.scrollHeight, 110)}px`;
  updateComposer();
});
draft.addEventListener("keydown", (keyEvent) => {
  if (keyEvent.key !== "Enter" || keyEvent.shiftKey || keyEvent.isComposing)
    return;
  keyEvent.preventDefault();
  if (!working) {
    preview().roamPreview?.submit(draft.value);
    draft.value = "";
    updateComposer();
  }
});
updateComposer();
showTab("sessions");
document.addEventListener("keydown", (keyEvent) => {
  if (keyEvent.key === "Escape") closeDrawers();
});
