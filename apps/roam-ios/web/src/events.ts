import type { TestResult } from "@aliou/pi-roam-push/contract";
import type {
  Delivery,
  QueuedMessage,
  QueueSource,
} from "./conversation-input.ts";
import type { InboxRow, InboxState } from "./inbox.ts";
import type { ProjectOverview } from "./project-overview.ts";
import type { PushPreferences, PushRegistration, PushState } from "./push.ts";
import type { RowMutation, readRowActions } from "./row-actions.ts";
import type { SearchResults } from "./search.ts";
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
    | "preview-pulse"
    | "queue-action"
    | "session-mention"
    | "quote"
    | "copy"
    | "steps"
    | "scroll";
  theme?: ShellTheme;
  push?: PushState;
  inbox?: InboxState;
  message?: string;
  session?: string;
  conversation?: string;
  composerUsage?: string;
  composerModel?: string;
  origin?: string;
  sessions?: SessionItem[];
  pinned?: SessionItem[];
  projects?: ProjectItem[];
  entries?: TranscriptEntry[];
  working?: boolean;
  queued?: QueuedMessage[];
  queueItem?: number;
  queueSource?: QueueSource;
  editQueueItem?: boolean;
  detail?: string;
  atBottom?: boolean;
};

export type RoamCommands = {
  connect: (
    origin: string,
    token: string,
    session: string,
    device?: string,
  ) => Promise<void>;
  refreshInbox?: () => Promise<void>;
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
  create: (project: string) => Promise<string>;
  projectOverview: (project: string) => Promise<ProjectOverview>;
  rowActions: (
    id: string,
  ) => Promise<Awaited<ReturnType<typeof readRowActions>>>;
  mutateRow: (id: string, action: RowMutation, value: string) => Promise<void>;
  showConversation: (session: string) => Promise<void>;
  conversationPath: () => Promise<string>;
  defaultDetail: () => Promise<number>;
  setDetail: (value: string) => void;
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
  scrollToMessage: (message: string) => void;
  scrollToBottom: () => void;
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
