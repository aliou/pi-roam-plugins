import type { Host, Principal } from "@earendil-works/chord";
import { HostProvider } from "@earendil-works/chord/react";
import {
  mayMake,
  PI_WORKSPACE,
  type SessionId,
  Workspace,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
  type ConversationKey,
  type ModelChoice,
  THINKING_LEVELS,
} from "@earendil-works/pi-roam/v1/harness";
import {
  ConversationChoice,
  SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";
import { type EntryRecord, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import {
  useNearestDefaults,
  useSessionAgent,
} from "@earendil-works/pi-roam/v1/web/sessions";
import { createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";

type Place = { session: SessionId; conversation: ConversationKey };
export type ComposerModel = {
  name: string | null;
  choice: ModelChoice | null;
  thinking: string | null;
  contextWindow: number | null;
  canChoose: boolean;
};
type Report = (model: ComposerModel) => void;
const MODEL = ["model"] as const;
const WORKSPACE = ["info", "makes"] as const;

export function modelOrigin(model: string): string | undefined {
  return /^([a-z0-9][a-z0-9._-]*)\//i.exec(model)?.[1]?.toLowerCase();
}

export function shortModelName(
  name: string,
  model = "",
  ...providerNames: string[]
): string {
  if (name === model) return name;
  const at = name.lastIndexOf(" · ");
  const suffix = name.slice(at + 3).toLowerCase();
  const namespace = modelOrigin(model);
  return at > 0 &&
    (namespace === suffix ||
      providerNames.some((part) => part.toLowerCase() === suffix))
    ? name.slice(0, at)
    : name;
}

function ModelReader({ place, report }: { place: Place; report: Report }) {
  const choice = useHeld(ConversationChoice, place, MODEL);
  const agent = useSessionAgent(place.session, []);
  const models = useSessionModels(place.session, "own");
  const chosen = choice.kind === "ready" ? choice.held.data.model : null;
  const canChoose =
    agent.kind === "ready" && !!agent.held.can.configure?.setModel;
  useReport(chosen, models, canChoose, report);
  return null;
}

function useReport(
  chosen: ModelChoice | null,
  models: ReturnType<typeof useSessionModels>,
  canChoose: boolean,
  report: Report,
) {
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
      : (chosen?.model ?? null);
  const contextWindow = listed?.contextWindow ?? null;
  const levels = listed?.thinkingLevels ?? [];
  const thinking =
    chosen && levels.length > 1
      ? (levels.find(
          (level) =>
            THINKING_LEVELS.indexOf(level) >=
            THINKING_LEVELS.indexOf(chosen.thinking),
        ) ??
        levels.at(-1) ??
        null)
      : null;
  useEffect(() => {
    report({ name, choice: chosen, thinking, contextWindow, canChoose });
  }, [name, chosen, thinking, contextWindow, canChoose, report]);
}

function StartReader({
  workspace,
  canChoose,
  report,
}: {
  workspace: WorkspaceId;
  canChoose: boolean;
  report: Report;
}) {
  const defaults = useNearestDefaults(workspace);
  const models = useSessionModels(workspace, "new");
  useReport(
    defaults.kind === "ready" ? (defaults.defaults?.model ?? null) : null,
    models,
    canChoose,
    report,
  );
  return null;
}

function StartWorkspace({
  workspace,
  report,
}: {
  workspace: WorkspaceId;
  report: Report;
}) {
  const hold = useHeld(Workspace, { workspace }, WORKSPACE);
  if (hold.kind !== "ready") return null;
  return createElement(StartReader, {
    workspace: hold.held.data.info.workspace,
    canChoose: mayMake(hold.held.data.makes, SessionWorkspace),
    report,
  });
}

export function watchStartModel<P extends Principal>(
  host: Host<P>,
  workspace: WorkspaceId,
  report: Report,
): () => void {
  const root = createRoot(document.createElement("div"));
  root.render(
    createElement(
      HostProvider<P>,
      { host },
      createElement(StartWorkspace, {
        workspace: workspace || PI_WORKSPACE,
        report,
      }),
    ),
  );
  return () => root.unmount();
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
    cost !== undefined && cost >= 0.005 && Number.isFinite(cost)
      ? cost.toLocaleString("en-US", { style: "currency", currency: "USD" })
      : undefined;
  return [percentage, spend].filter(Boolean).join(" · ") || undefined;
}
