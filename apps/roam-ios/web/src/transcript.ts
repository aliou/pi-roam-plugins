import type { EntryRecord } from "@earendil-works/pi-roam/v1/web";

export type TranscriptEntry = {
  id: string;
  role: "user" | "assistant" | "reasoning" | "tool";
  text: string;
  title?: string;
  status?: string;
};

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

export function messagesOf(entries: readonly EntryRecord[]): TranscriptEntry[] {
  const messages: TranscriptEntry[] = [];
  const tools = new Map<string, TranscriptEntry>();
  for (const entry of entries) {
    if (!entry.model?.length) {
      messages.push(fallback(String(entry.id), "Plugin entry", entry));
      continue;
    }
    for (const [index, message] of entry.model.entries()) {
      const id = `${entry.id}-${index}`;
      if (message.role === "user") {
        const text = textOf(message);
        if (text !== "") messages.push({ id, role: "user", text });
      } else if (message.role === "assistant") {
        const reasoning = message.content
          .map((part) => (part.type === "thinking" ? part.thinking : ""))
          .join("");
        const previous = messages.at(-1);
        if (reasoning !== "" && previous?.role === "reasoning") {
          previous.text += `\n\n${reasoning}`;
        } else if (reasoning !== "") {
          messages.push({
            id: `${id}-reasoning`,
            role: "reasoning",
            title: "Reasoning",
            text: reasoning,
          });
        }
        for (const part of message.content) {
          if (part.type !== "toolCall") continue;
          const tool: TranscriptEntry = {
            id: part.id,
            role: "tool",
            title: toolTitle(part.name, part.arguments),
            text: JSON.stringify(part.arguments, null, 2),
            status: "Running",
          };
          tools.set(part.id, tool);
          messages.push(tool);
        }
        const text = textOf(message);
        if (text !== "") messages.push({ id, role: "assistant", text });
      } else if (message.role === "toolResult") {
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
        } else {
          messages.push({
            id: `${id}-result`,
            role: "tool",
            title: "Tool result",
            text,
            status: message.isError ? "Error" : "Done",
          });
        }
      }
    }
  }
  return messages;
}
