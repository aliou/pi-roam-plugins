import {
  arr,
  checkValue,
  int,
  lit,
  obj,
  opt,
  type SessionId,
  type Static,
  str,
} from "@earendil-works/pi-roam/v1";
import {
  INPUT_ENTRY,
  inputMentions,
  saidParts,
} from "@earendil-works/pi-roam/v1/harness";
import {
  SessionMention,
  type SessionSubject,
} from "@earendil-works/pi-roam/v1/sessions";
import { ReviewComments } from "@earendil-works/pi-roam/v1/vcs";
import type {
  ConversationView,
  EntryRecord,
} from "@earendil-works/pi-roam/v1/web";
import { fileSubject } from "./files.ts";

const reviewData = obj({
  root: str(),
  comments: arr(
    obj({
      comment: str(),
      path: str(),
      side: str(),
      line: int(),
      endLine: int(),
      quote: arr(str()),
      body: str(),
      reply: opt(lit(true)),
    }),
  ),
});

function reviewText(data: unknown): string {
  if (!data || typeof data !== "object" || !("drawn" in data)) return "";
  if (checkValue(reviewData, data.drawn) !== undefined) return "";
  const { comments } = data.drawn as Static<typeof reviewData>;
  return comments
    .map(({ path, line, endLine, quote, body }) => {
      const lines = line === endLine ? String(line) : `${line}–${endLine}`;
      return [
        `${path}:${lines}`,
        ...quote.map((text) => `> ${text}`),
        "",
        body,
      ].join("\n");
    })
    .join("\n\n");
}

export type TranscriptEntry = {
  id: string;
  role: "user" | "assistant" | "reasoning" | "tool";
  text: string;
  mentions?: {
    label: string;
    at: number;
    end: number;
    session?: SessionId;
    file?: { machine: string; path: string };
  }[];
  review?: boolean;
  title?: string;
  status?: string;
  timestamp?: number;
  endedAt?: number;
  model?: string;
  runNote?: boolean;
  runLabel?: string;
  runDetail?: string;
  tool?: string;
};

const LIVE = Number.MAX_SAFE_INTEGER as EntryRecord["id"];

type ModelMessage = NonNullable<EntryRecord["model"]>[number];

function textOf(message: ModelMessage): string {
  const text =
    typeof message.content === "string"
      ? message.content
      : message.content
          .map((part) => (part.type === "text" ? part.text : ""))
          .join("");
  return text.replace(/^<sender\b[^>]*\/>\s*/, "");
}

function toolTitle(name: string, arguments_: Record<string, unknown>): string {
  const primary = ["path", "command", "query", "pattern", "url"].find(
    (key) => typeof arguments_[key] === "string",
  );
  if (primary === undefined) return name;
  return `${name} ${String(arguments_[primary]).replace(/\s+/g, " ")}`;
}

function fallback(id: string, title: string, value: unknown): TranscriptEntry {
  return {
    id,
    role: "tool",
    title,
    text: JSON.stringify(value, null, 2) ?? String(value),
    status: "Data",
  };
}

export type AssistantMessage = Extract<ModelMessage, { role: "assistant" }>;

export function messagesOf(
  entries: readonly EntryRecord[],
  helper = false,
  live?: AssistantMessage,
): TranscriptEntry[] {
  const messages: TranscriptEntry[] = [];
  const tools = new Map<string, TranscriptEntry>();
  const records: readonly Pick<
    EntryRecord,
    "id" | "kind" | "data" | "model"
  >[] = live
    ? [...entries, { id: LIVE, kind: "live", data: null, model: [live] }]
    : entries;
  for (const entry of records) {
    if (entry.kind === ReviewComments.kind) {
      const text = reviewText(entry.data);
      if (text)
        messages.push({
          id: String(entry.id),
          role: "user",
          text,
          review: true,
        });
      continue;
    }
    if (!entry.model?.length) {
      messages.push(fallback(String(entry.id), "Plugin entry", entry));
      continue;
    }
    for (const [index, message] of entry.model.entries()) {
      const id = `${entry.id}-${index}`;
      if (message.role === "user") {
        const mentions = inputMentions(entry).map(
          ({ label, at, end, type, subject }) => ({
            label,
            at,
            end,
            file: fileSubject(type, subject),
            session:
              type === SessionMention.name &&
              checkValue(SessionMention.subject, subject) === undefined
                ? (subject as SessionSubject).session
                : undefined,
          }),
        );
        const text =
          entry.kind === INPUT_ENTRY && Array.isArray(message.content)
            ? saidParts(message.content, entry)
                .map((part) => (part.type === "text" ? part.text : ""))
                .join("")
            : textOf(message);
        if (text !== "")
          messages.push({
            id,
            role: "user",
            text,
            mentions,
            timestamp: message.timestamp,
          });
      } else if (message.role === "assistant") {
        const reasoning = message.content
          .map((part) => (part.type === "thinking" ? part.thinking : ""))
          .join("");
        const previous = messages.at(-1);
        if (reasoning !== "" && previous?.role === "reasoning") {
          previous.text += `\n\n${reasoning}`;
          previous.endedAt = message.timestamp;
        } else if (reasoning !== "") {
          messages.push({
            id: `${id}-reasoning`,
            role: "reasoning",
            title: "Reasoning",
            text: reasoning,
            timestamp: message.timestamp,
          });
        }
        for (const part of message.content) {
          if (part.type !== "toolCall") continue;
          const tool: TranscriptEntry = {
            id: part.id,
            role: "tool",
            title: toolTitle(part.name, part.arguments),
            tool: part.name,
            text: JSON.stringify(part.arguments, null, 2),
            status: "Running",
            timestamp: message.timestamp,
          };
          tools.set(part.id, tool);
          messages.push(tool);
        }
        const text = textOf(message);
        if (text !== "")
          messages.push({
            id,
            role: "assistant",
            text,
            timestamp: message.timestamp,
            model: message.model,
            runNote: message.content.some((part) => part.type === "toolCall"),
          });
      } else if (message.role === "toolResult") {
        if (
          helper &&
          message.toolName === "reply" &&
          !message.isError &&
          message.details &&
          typeof message.details === "object" &&
          "reply" in message.details
        ) {
          const value: unknown = message.details.reply;
          if (value !== undefined)
            messages.push({
              id: `${id}-reply`,
              role: "assistant",
              text: typeof value === "string" ? value : JSON.stringify(value),
              timestamp: message.timestamp,
            });
        }
        const text =
          typeof message.content === "string"
            ? message.content
            : message.content
                .map((part) => (part.type === "text" ? part.text : ""))
                .join("");
        const tool = tools.get(message.toolCallId);
        if (tool) {
          tool.status = message.isError ? "Error" : "Done";
          tool.text = text;
          tool.endedAt = message.timestamp;
        } else {
          messages.push({
            id: `${id}-result`,
            role: "tool",
            title: "Tool result",
            tool: message.toolName,
            text,
            status: message.isError ? "Error" : "Done",
            timestamp: message.timestamp,
          });
        }
      }
    }
  }
  return messages;
}
export function conversationFailure(
  view: ConversationView | null,
): string | undefined {
  const live = view?.docs["pi.live"] as
    | { runFailure?: { reason?: unknown } }
    | undefined;
  const reason = live?.runFailure?.reason;
  return typeof reason === "string" ? reason : undefined;
}
