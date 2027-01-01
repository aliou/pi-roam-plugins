import type { Host, Principal } from "@earendil-works/chord";
import { HostProvider } from "@earendil-works/chord/react";
import {
  Locate,
  NOT_ASKED,
  PI_WORKSPACE,
  Workspace,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
  builtInModelProviders,
  CompatibleKind,
  type ListedProvider,
  type ModelInfo,
  type ProviderRows,
  SessionModels,
} from "@earendil-works/pi-roam/v1/providers";
import { useHeld, useMessageText } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { createElement, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { modelOrigin, shortModelName } from "./composer-model.ts";

export type ModelReference = { provider: string; model: string };

type PickerModel = ModelReference &
  Pick<ModelInfo, "name" | "thinkingLevels"> & {
    source: string;
  };

type Source = {
  id: string;
  name: string;
  issue: string | null;
  models: PickerModel[];
};

export type ModelCatalog = {
  status: "loading" | "ready" | "failed";
  issue: string | null;
  recent: PickerModel[];
  sources: Source[];
};

type Place = { workspace: WorkspaceId; agents: "own" | "new" };
type Report = (catalog: ModelCatalog) => void;
const LIST = ["listed"] as const;
const LOCATION = ["located"] as const;
const INFO = ["info"] as const;
const kinds = [...builtInModelProviders(), CompatibleKind];

type ReaderProps = {
  place: Place;
  recent: readonly ModelReference[];
  report: Report;
};

function CatalogRoot(props: ReaderProps) {
  const { place, report } = props;
  const root = useHeld(
    Workspace,
    place.workspace === PI_WORKSPACE ? { workspace: PI_WORKSPACE } : undefined,
    INFO,
  );
  const workspace =
    place.workspace ||
    (root.kind === "ready" ? root.held.data.info.workspace : undefined);
  useEffect(() => {
    if (workspace) return;
    const issue =
      root.kind === "failed"
        ? root.error
        : root.kind === "unavailable"
          ? (root.why ?? "Models are unavailable here.")
          : null;
    report({
      status: issue ? "failed" : "loading",
      issue,
      recent: [],
      sources: [],
    });
  }, [workspace, root, report]);
  return workspace
    ? createElement(ModelReader, {
        ...props,
        place: { workspace, agents: place.agents },
      })
    : null;
}

function modelsOf(rows: ProviderRows, source: string): PickerModel[] {
  const { provider } = rows;
  return rows.models.map(({ model, name: label, thinkingLevels }) => ({
    provider,
    model,
    name: label,
    source,
    thinkingLevels,
  }));
}

export function pickerSources(
  sources: readonly (Source & { providerName?: string })[],
): Source[] {
  const origins = new Map<string, { name?: string; providers: Set<string> }>();
  for (const source of sources) {
    for (const row of source.models) {
      const origin = modelOrigin(row.model);
      if (!origin) continue;
      const entry = origins.get(origin) ?? { providers: new Set<string>() };
      const at = row.name.lastIndexOf(" · ");
      const suffix = at > 0 ? row.name.slice(at + 3) : undefined;
      if (suffix?.toLowerCase() === origin) entry.name ??= suffix;
      entry.providers.add(source.id);
      origins.set(origin, entry);
    }
  }
  return sources.flatMap((source) => {
    const groups = new Map<string, Source>();
    for (const row of source.models) {
      const origin = modelOrigin(row.model);
      const entry = origin ? origins.get(origin) : undefined;
      const id = origin ? JSON.stringify([source.id, origin]) : source.id;
      const label = origin
        ? (entry?.name ?? origin[0]?.toUpperCase() + origin.slice(1))
        : source.name;
      const name =
        entry && entry.providers.size > 1 ? `${label} · ${source.name}` : label;
      const group = groups.get(id) ?? {
        id,
        name,
        issue: source.issue,
        models: [],
      };
      group.models.push({
        ...row,
        name: shortModelName(
          row.name,
          row.model,
          source.id,
          source.name,
          source.providerName ?? "",
        ),
        source: name,
      });
      groups.set(id, group);
    }
    return groups.size ? Array.from(groups.values()) : [source];
  });
}

function SourceStatus({
  workspace,
  source,
  report,
}: {
  workspace: WorkspaceId;
  source: ListedProvider;
  report: (issue: string | null) => void;
}) {
  const text = useMessageText();
  const location = useHeld(
    Locate,
    { ...NOT_ASKED, workspace, thing: source.provider },
    LOCATION,
  );
  const found = location.kind === "ready" ? location.held.data.located : null;
  const row =
    found?.kind === "ready" && "thing" in found.row ? found.row : null;
  const kind = kinds.find(({ name }) => name === row?.kind);
  const hold = useHeld(
    kind?.contract ?? CompatibleKind.contract,
    kind ? { workspace, thing: source.provider } : undefined,
    INFO,
  );
  const info = hold.kind === "ready" ? hold.held.data.info : null;
  const issue =
    info?.catalog.kind === "failed"
      ? text(info.catalog.message)
      : info?.status === "signInAgain"
        ? "Sign in again"
        : hold.kind === "failed"
          ? hold.error
          : null;
  useEffect(() => {
    report(issue);
  }, [issue, report]);
  return null;
}

function ModelReader({ place, recent, report }: ReaderProps) {
  const listing = useHeld(SessionModels, place, LIST);
  const models = useSessionModels(place.workspace, place.agents);
  const listed = listing.kind === "ready" ? listing.held.data.listed.rows : [];
  const [issues, setIssues] = useState<Record<string, string | null>>({});

  useEffect(() => {
    if (models.kind !== "ready") {
      const issue =
        models.kind === "unavailable"
          ? models.why
          : models.kind === "failed"
            ? models.error
            : null;
      report({
        status: models.kind === "loading" ? "loading" : "failed",
        issue,
        recent: [],
        sources: [],
      });
      return;
    }
    const sources = pickerSources(
      listed.map(({ provider, name }) => {
        const rows = models.rows.find((row) => row.provider === provider);
        const issue =
          issues[provider] ?? (rows ? null : "Couldn’t load models.");
        return {
          id: provider,
          name,
          issue,
          providerName: rows?.providerName,
          models: rows && !issue ? modelsOf(rows, name) : [],
        };
      }),
    );
    const available = sources.flatMap((source) => source.models);
    report({
      status: "ready",
      issue: null,
      sources,
      recent: recent.flatMap(({ provider, model }) => {
        const match = available.find(
          (row) => row.provider === provider && row.model === model,
        );
        return match ? [match] : [];
      }),
    });
  }, [listed, models, issues, recent, report]);

  return listed.map((source) =>
    createElement(SourceStatus, {
      key: source.provider,
      workspace: place.workspace,
      source,
      report: (issue) =>
        setIssues((current) =>
          current[source.provider] === issue
            ? current
            : { ...current, [source.provider]: issue },
        ),
    }),
  );
}

export function watchModels<P extends Principal>(
  host: Host<P>,
  place: Place,
  recent: readonly ModelReference[],
  report: Report,
): () => void {
  const root = createRoot(document.createElement("div"));
  root.render(
    createElement(
      HostProvider<P>,
      { host },
      createElement(CatalogRoot, { place, recent, report }),
    ),
  );
  return () => root.unmount();
}
