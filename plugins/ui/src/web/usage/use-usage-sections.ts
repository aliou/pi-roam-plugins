import type { SessionId } from "@earendil-works/pi-roam/v1";
import { SessionSpend } from "@earendil-works/pi-roam/v1/sessions";
import { useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "../../messages.ts";
import type { FigurePart, FigureSectionProps } from "../components/figures.tsx";
import { formatCost, formatShare, formatTokens } from "./format.ts";
import {
  conversationPrompt,
  hitRate,
  newestUsage,
  promptOf,
  type SessionCost,
  sessionCost,
} from "./usage.ts";
import type { Usage } from "./use-usage.ts";

type Section = Omit<FigureSectionProps, "title">;

const SPEND = ["spend"] as const;

function useSessionCost(session: SessionId): SessionCost | undefined {
  const hold = useHeld(SessionSpend, { session }, SPEND);
  const spend = hold.kind === "ready" ? hold.held.data.spend : null;
  return spend === null ? undefined : sessionCost(spend);
}

export function useUsageSections(
  session: SessionId,
  { view, used, size, share }: Usage,
): Readonly<Record<"context" | "cache" | "cost", Section>> {
  const { t } = useMessages(messages);
  const cost = useSessionCost(session);
  const last = newestUsage(view.entries);
  const shown = (
    value: number | undefined,
    format: (value: number) => string,
  ) => (value === undefined ? t("unknown") : format(value));
  const part = (
    kind: FigurePart["kind"],
    label: string,
    value: number | undefined,
    format: (value: number) => string,
  ): FigurePart => ({
    kind,
    label,
    value: value ?? 0,
    shown: shown(value, format),
  });
  const known = size !== undefined && used !== undefined;
  return {
    context: {
      figure:
        share === undefined
          ? t("unknown")
          : t("contextShare", formatShare(share)),
      foot: {
        label: t("contextFree"),
        value: known ? formatTokens(Math.max(size - used, 0)) : t("unknown"),
        note: known ? t("contextOf", formatTokens(size)) : undefined,
      },
      parts: [part("read", t("contextUsed"), used, formatTokens)],
      whole: size ?? used ?? 1,
    },
    cache: {
      figure: shown(hitRate(last), formatShare),
      foot: {
        label: t("cacheConversation"),
        value: shown(hitRate(conversationPrompt(view)), formatShare),
      },
      parts: [
        part("read", t("cacheRead"), last?.cacheRead, formatTokens),
        part("written", t("cacheWritten"), last?.cacheWrite, formatTokens),
        part("input", t("cacheMissed"), last?.input, formatTokens),
      ],
      whole: last === undefined ? 1 : promptOf(last),
    },
    cost: {
      figure: shown(cost?.costs.total, formatCost),
      foot: { label: t("costLast"), value: shown(cost?.last, formatCost) },
      parts: [
        part("input", t("costInput"), cost?.costs.input, formatCost),
        part("output", t("costOutput"), cost?.costs.output, formatCost),
        part("read", t("costCacheRead"), cost?.costs.cacheRead, formatCost),
        part(
          "written",
          t("costCacheWrite"),
          cost?.costs.cacheWrite,
          formatCost,
        ),
      ],
      whole: cost?.costs.total ?? 1,
    },
  };
}
