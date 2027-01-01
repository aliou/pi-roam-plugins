import type { ShellTheme } from "./theme.ts";
import type { TranscriptEntry } from "./transcript.ts";

export type SessionItem = {
  id: string;
  name: string;
  touchedAt: number;
  working: boolean;
  attention: string;
};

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
    | "preview-pulse"
    | "scroll";
  theme?: ShellTheme;
  message?: string;
  session?: string;
  origin?: string;
  sessions?: SessionItem[];
  entries?: TranscriptEntry[];
  working?: boolean;
  atBottom?: boolean;
};

export type RoamCommands = {
  connect: (origin: string, token: string, session: string) => Promise<void>;
  select: (session: string) => Promise<void>;
  create: () => Promise<void>;
  submit: (text: string) => Promise<void>;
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
