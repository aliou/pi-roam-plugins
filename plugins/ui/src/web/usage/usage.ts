import type { Spend } from "@earendil-works/pi-roam/v1/sessions";
import type {
  AssistantMessage,
  EntryRecord,
} from "@earendil-works/pi-roam/v1/web";

export type Usage = AssistantMessage["usage"];
type Prompt = Pick<Usage, "input" | "cacheRead" | "cacheWrite">;
type Costs = Spend["conversations"][number]["costs"];

export function newestUsage(
  entries: readonly EntryRecord[],
): Usage | undefined {
  for (const entry of entries.toReversed()) {
    const answer = (entry.model ?? []).findLast(
      (message) => message.role === "assistant" && promptOf(message.usage) > 0,
    );
    if (answer?.role === "assistant") return answer.usage;
  }
  return undefined;
}

export function contextOf(entries: readonly EntryRecord[]): number | undefined {
  const compacted = entries.findLastIndex((entry) => entry.head !== undefined);
  const usage = newestUsage(entries.slice(compacted + 1));
  return usage === undefined
    ? undefined
    : usage.totalTokens || promptOf(usage) + usage.output;
}

export function promptOf(usage: Prompt): number {
  return usage.input + usage.cacheRead + usage.cacheWrite;
}

export function hitRate(usage: Prompt | undefined): number | undefined {
  if (usage === undefined) return undefined;
  const prompt = promptOf(usage);
  return prompt === 0 ? undefined : usage.cacheRead / prompt;
}

type Ledger = Readonly<
  Record<"models" | "tools", Readonly<Record<string, Usage>>>
>;

export function conversationPrompt({
  docs,
}: {
  readonly docs: Readonly<Record<string, unknown>>;
}): Prompt {
  const ledger = docs["pi.usage"] as Ledger | undefined;
  const total = { input: 0, cacheRead: 0, cacheWrite: 0 };
  for (const usage of [ledger?.models, ledger?.tools].flatMap((bucket) =>
    Object.values(bucket ?? {}),
  )) {
    total.input += usage.input;
    total.cacheRead += usage.cacheRead;
    total.cacheWrite += usage.cacheWrite;
  }
  return total;
}

export type SessionCost = {
  readonly costs: Costs;
  readonly last: number | undefined;
};

export function sessionCost(spend: Spend): SessionCost {
  const costs = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  let newest: { readonly entry: number; readonly cost: number } | undefined;
  for (const { costs: each, last } of spend.conversations) {
    costs.input += each.input;
    costs.output += each.output;
    costs.cacheRead += each.cacheRead;
    costs.cacheWrite += each.cacheWrite;
    costs.total += each.total;
    if (last === null || last === "unknown") continue;
    if (newest === undefined || last.entry > newest.entry) newest = last;
  }
  return { costs, last: newest?.cost };
}
