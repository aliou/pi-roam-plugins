import type { TestResult } from "@aliou/pi-roam-push/contract";
import type { ComposerModel } from "./composer-model.ts";
import type {
  Delivery,
  QueuedMessage,
  QueueSource,
} from "./conversation-input.ts";
import type { InboxRow, InboxState } from "./inbox.ts";
import type { ModelCatalog, ModelReference } from "./models.ts";
import type { Places } from "./places.ts";
import type { ProjectFolders } from "./project-create.ts";
import type { ProjectOverview } from "./project-overview.ts";
import type {
  providerBrowser,
  readProviderSettings,
} from "./provider-settings.ts";
import type { PushPreferences, PushRegistration, PushState } from "./push.ts";
import type { RowMutation, readRowActions } from "./row-actions.ts";
import type { SearchResults } from "./search.ts";
import type { readSettings } from "./settings.ts";
import type { Helper } from "./subagents.ts";
import type { ShellTheme } from "./theme.ts";
import type { TranscriptEntry } from "./transcript.ts";

export type SessionItem = {
  id: string;
  name: string;
  touchedAt: number;
  working: boolean;
  attention: string;
  project?: string;
  actionVersion?: string;
};

export type ProjectItem = {
  id: string;
  name: string;
  count?: number;
  pinned: boolean;
  sessions: SessionItem[];
};

export type InboxReply = "sent" | "closed" | { error: string };

export type RoamEvent = {
  type:
    | "error"
    | "ready"
    | "connecting"
    | "connected"
    | "socket-open"
    | "reconnecting"
    | "selected"
    | "sessions"
    | "transcript"
    | "theme"
    | "push"
    | "inbox"
    | "models"
    | "start-model"
    | "places"
    | "queue-action"
    | "session-mention"
    | "file-mention"
    | "subagents"
    | "helper-detail"
    | "board-state"
    | "board-text"
    | "board-ink"
    | "quote"
    | "copy"
    | "steps"
    | "scroll-to"
    | "scroll";
  theme?: ShellTheme;
  push?: PushState;
  inbox?: InboxState;
  models?: ModelCatalog;
  modelRequest?: string;
  startModel?: ComposerModel;
  places?: Places;
  modelWorkspace?: string;
  modelState?: ComposerModel;
  person?: string;
  message?: string;
  helpers?: Helper[];
  stopHelpers?: boolean;
  archiveHelpers?: boolean;
  mainHelpers?: boolean;
  helperDetail?: string;
  file?: {
    path: string;
    machine: string;
    name: string;
    workspace: string;
    kind: "file";
  };
  session?: string;
  conversation?: string;
  composerUsage?: string;
  composerModel?: string;
  origin?: string;
  sessions?: SessionItem[];
  searchSessions?: SessionItem[];
  pinned?: SessionItem[];
  projects?: ProjectItem[];
  entries?: TranscriptEntry[];
  order?: string[];
  reset?: boolean;
  failure?: string;
  moreMessages?: boolean;
  working?: boolean;
  queued?: QueuedMessage[];
  queueItem?: number;
  queueSource?: QueueSource;
  editQueueItem?: boolean;
  detail?: string;
  atBottom?: boolean;
};

export type RoamCommands = {
  thingsHere?: (workspace: string) => Promise<unknown>;
  documentText?: (workspace: string, id: string) => Promise<string>;
  board?: (
    command: string,
    a: string,
    b: string,
    c: string,
  ) => Promise<unknown>;
  boardCanvas?: (command: string, value: string, theme: string) => unknown;
  watchHelpers?: (
    session: string,
    mode: string,
    selected: string,
    request: string,
  ) => void;
  helperAction?: (
    session: string,
    key: string,
    command: string,
    text: string,
  ) => Promise<void>;
  renderHelper?: (json: string, theme: string) => void;
  fileMarkdown?: (text: string) => string;
  files?: (
    command: string,
    a: string,
    b: string,
    c: string,
  ) => Promise<unknown>;
  changes?: (
    session: string,
    conversation: string,
    command: string,
    value: string,
  ) => Promise<unknown>;
  connect: (
    origin: string,
    token: string,
    session: string,
    device?: string,
  ) => Promise<void>;
  refreshInbox?: () => Promise<void>;
  watchModels?: (
    workspace: string,
    agents: "own" | "new",
    request: string,
    recent: ModelReference[],
  ) => void;
  stopModels?: (request: string) => void;
  watchStartModel?: (workspace: string) => void;
  stopStartModel?: () => void;
  projectFolders?: (
    machine: string,
    path: string,
  ) => Promise<ProjectFolders | { error: string }>;
  createProject?: (
    name: string,
    machine: string,
    folder: string,
  ) => Promise<{ id: string } | { error: string }>;
  changeModel?: (
    session: string,
    conversation: string,
    model: string,
  ) => Promise<{ error?: string }>;
  answerInboxRequest?: (id: string, text: string) => Promise<InboxReply>;
  declineInboxRequest?: (id: string) => Promise<InboxReply>;
  waitingInboxRequest?: (id: string) => Promise<InboxRow | null>;
  moreInboxHistory?: () => Promise<void>;
  registerDevice?: (registration: PushRegistration) => Promise<unknown>;
  setPushPreferences?: (preferences: PushPreferences) => Promise<unknown>;
  unregisterDevice?: () => Promise<unknown>;
  testPush?: () => Promise<TestResult>;
  select: (session: string) => Promise<void>;
  openMention: (session: string, conversation: string) => Promise<string>;
  openSearchMessage: (
    session: string,
    conversation: string,
    entry: string,
  ) => Promise<void>;
  search: (query: string, project: string) => Promise<SearchResults>;
  mentionFiles: (
    query: string,
    project: string,
  ) => Promise<SearchResults["files"]>;
  cancelSearch: () => void;
  create: (
    project: string,
    model?: string,
    machine?: string,
  ) => Promise<string>;
  projectOverview: (project: string) => Promise<ProjectOverview>;
  settings?: () => ReturnType<typeof readSettings>;
  pluginSettings?: (command: string, a: string, b: string) => Promise<unknown>;
  machineSettings?: (
    command: string,
    workspace: string,
    machine: string,
    a: string,
    b: string,
    c: string,
  ) => Promise<unknown>;
  providerSettings?: () => ReturnType<typeof readProviderSettings>;
  providerBrowser?: (
    action: string,
    type: string,
    id: string,
    name: string,
    ticket: string,
    callback: string,
    origin: string,
  ) => ReturnType<typeof providerBrowser>;
  providerAction?: (action: string, value: string) => Promise<void>;
  submitProviderKey?: (
    type: string,
    id: string,
    key: string,
    name: string,
    api: string,
    baseUrl: string,
  ) => Promise<boolean>;
  rowActions: (
    id: string,
  ) => Promise<Awaited<ReturnType<typeof readRowActions>>>;
  mutateRow: (id: string, action: RowMutation, value: string) => Promise<void>;
  showConversation: (session: string) => Promise<void>;
  conversationPath: () => Promise<string>;
  defaultDetail: () => Promise<number>;
  olderMessages: () => Promise<void>;
  submit: (
    text: string,
    session: string,
    delivery: Delivery,
    mentions?: string,
  ) => Promise<void>;
  takeQueueItem: (
    session: string,
    item: string,
    source: QueueSource,
  ) => Promise<boolean>;
  abort: () => Promise<void>;
  setPreference: (key: string, value: string) => Promise<void>;
};

declare global {
  interface Window {
    webkit?: {
      messageHandlers?: {
        roam?: { postMessage: (value: RoamEvent) => void };
      };
    };
    roam: RoamCommands;
  }
}
