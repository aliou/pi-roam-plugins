import type { Host, Principal } from "@earendil-works/chord";
import { HostProvider } from "@earendil-works/chord/react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { ConversationChoice } from "@earendil-works/pi-roam/v1/sessions";
import { type EntryRecord, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";

type Place = { session: SessionId; conversation: ConversationKey };
type Model = { name: string; contextWindow?: number };
type Report = (model: Model | undefined) => void;
const MODEL = ["model"] as const;

export function shortModelName(
  name: string,
  model = "",
  ...providerNames: string[]
): string {
  const at = name.lastIndexOf(" · ");
  const suffix = name.slice(at + 3).toLowerCase();
  const slash = model.indexOf("/");
  const namespace = slash > 0 ? model.slice(0, slash).toLowerCase() : undefined;
  return at > 0 &&
    (namespace === suffix ||
      providerNames.some((part) => part.toLowerCase() === suffix))
    ? name.slice(0, at)
    : name;
}

function ModelReader({ place, report }: { place: Place; report: Report }) {
  const choice = useHeld(ConversationChoice, place, MODEL);
  const models = useSessionModels(place.session, "own");
  const chosen = choice.kind === "ready" ? choice.held.data.model : null;
  const provider =
    chosen && models.kind === "ready"
      ? models.rows.find(({ provider }) => provider === chosen.provider)
      : undefined;
  const listed = provider?.models.find(({ model }) => model === chosen?.model);
  const name =
    listed && provider
      ? shortModelName(
          listed.name,
          listed.model,
          provider.provider,
          provider.name,
          provider.providerName,
        )
      : chosen?.model;
  const contextWindow = listed?.contextWindow;
  useEffect(() => {
    report(name ? { name, contextWindow } : undefined);
  }, [name, contextWindow, report]);
  return null;
}

export function watchComposerModel<P extends Principal>(
  host: Host<P>,
  place: Place,
  report: Report,
): () => void {
  const root = createRoot(document.createElement("div"));
  root.render(
    createElement(
      HostProvider<P>,
      { host },
      createElement(ModelReader, { place, report }),
    ),
  );
  return () => root.unmount();
}

export function contextUsed(
  entries: readonly Pick<EntryRecord, "head" | "model">[],
): number | undefined {
  const compacted = entries.findLastIndex(({ head }) => head !== undefined);
  for (const entry of entries.slice(compacted + 1).toReversed()) {
    const answer = entry.model?.findLast(
      (message) =>
        message.role === "assistant" &&
        message.usage.input +
          message.usage.cacheRead +
          message.usage.cacheWrite >
          0,
    );
    if (answer?.role === "assistant") {
      const { totalTokens, input, cacheRead, cacheWrite, output } =
        answer.usage;
      return totalTokens || input + cacheRead + cacheWrite + output;
    }
  }
}

export function usageLabel(
  used?: number,
  size?: number,
  cost?: number,
): string | undefined {
  const percentage =
    used !== undefined && size && size > 0
      ? `${Math.round(Math.min(used / size, 1) * 100)}%`
      : undefined;
  const spend =
    cost && cost > 0 && Number.isFinite(cost)
      ? cost.toLocaleString("en-US", { style: "currency", currency: "USD" })
      : undefined;
  return [percentage, spend].filter(Boolean).join(" · ") || undefined;
}
