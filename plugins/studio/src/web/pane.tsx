import { Button } from "@earendil-works/elanor-react";
import { type SessionId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import {
  CloseIcon,
  useAction,
  useHeld,
  useMessages,
  usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { useSessionTabs } from "@earendil-works/pi-roam/v1/web/coding";
import { usePaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import {
  type SidePartProps,
  type SideTabNameProps,
  useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";
import {
  type CSSProperties,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type SessionPlaceProps,
  SideGroup,
  SideItem,
  useWideSide,
} from "../../../ui/src/contract.web.ts";
import { Library, type Revision } from "../contract.ts";
import { messages } from "../messages.ts";
import { readPlate } from "../plate.ts";
import { readProject } from "../project.ts";
import {
  type CadComparison,
  previousSavedRevision,
  readCadComparison,
} from "./cad-comparison.ts";
import {
  type CadInputs,
  draftInputs,
  noInputs,
  type ParameterEdit,
  withDraftInputs,
} from "./cad-draft.ts";
import { CadEditor } from "./cad-editor.tsx";
import { displayedRevision } from "./cad-revision.ts";
import {
  onDesignOpen,
  revisionPane,
  useDesignSelection,
  useOpenDesign,
  useRestoreDesignTabs,
} from "./design-tabs.ts";
import { ExportMenu } from "./export-menu.tsx";
import styles from "./pane.module.css";
import type { PaneTarget, RevisionTarget } from "./pane-route.ts";
import { PaneViewer } from "./pane-viewer.tsx";
import { VersionHistory } from "./version-history.tsx";
import { floatingChromeInsets } from "./viewer/chrome-insets.ts";

const paneInsets = {
  "--viewer-bottom": `${floatingChromeInsets.bottom}px`,
  "--panel-side": `${floatingChromeInsets.side}px`,
  "--parameters-top": `${floatingChromeInsets.toolbarTop + floatingChromeInsets.popupOffset}px`,
} as CSSProperties;

export function BuildIcon() {
  return (
    <svg
      aria-hidden="true"
      width="1em"
      height="1em"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
    >
      <path d="M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10" />
    </svg>
  );
}
function useLibrary(session: SessionId) {
  const hold = useHeld(Library, { session }, ["manifest"]);
  return hold.kind === "ready" ? hold.held : undefined;
}

function useRevisionSources(
  read: NonNullable<ReturnType<typeof useLibrary>>["can"]["read"] | undefined,
  task: string | undefined,
  previous: string | undefined,
  history: readonly Revision[] | undefined,
) {
  const action = useAction(read);
  const ask = useEffectEvent(action.overlap);
  const [sources, setSources] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const cached = useEffectEvent((task: string) => Boolean(sources.get(task)));
  useEffect(() => {
    if (!read) return;
    const controller = new AbortController();
    const { signal } = controller;
    const tasks = new Set([
      task,
      previous,
      ...(history?.map((row) => row.task).reverse() ?? []),
    ]);
    void (async () => {
      for (const task of tasks) {
        if (signal.aborted) return;
        if (!task || cached(task)) continue;
        const result = await ask((ctx) =>
          read.source({ task }, withAbortSignal(signal, ctx)),
        );
        if (signal.aborted) return;
        const source = result.kind === "done" ? result.value : "";
        setSources((current) => new Map(current).set(task, source));
      }
    })();
    return () => controller.abort();
  }, [task, previous, history, read]);
  return sources;
}

export function BuildName({
  session,
  value,
  onName,
}: SideTabNameProps<PaneTarget>) {
  const rows = useLibrary(session)?.data.manifest.revisions;
  useRestoreDesignTabs(session, value);
  const artifact = typeof value === "string" ? value : value?.artifact;
  const title = rows?.findLast((row) => row.artifact === artifact)?.title;
  useEffect(() => onName(title), [title, onName]);
  return null;
}
function latestDesigns(revisions: readonly Revision[] | undefined) {
  return new Map(revisions?.map((row) => [row.artifact, row]));
}

export function BuildItems({ session }: SessionPlaceProps) {
  const openDesign = useOpenDesign(session);
  const { t } = useMessages(messages);
  const library = useLibrary(session);
  const items = latestDesigns(library?.data.manifest.revisions);
  if (!items.size || !openDesign) return null;
  return (
    <SideGroup title={t("title")}>
      {Array.from(items.values(), (row) => (
        <SideItem
          key={row.artifact}
          icon={BuildIcon}
          title={row.title}
          detail={`v${row.version}`}
          onOpen={() => openDesign(row.artifact)}
        />
      ))}
    </SideGroup>
  );
}
export function BuildPane({
  session,
  conversation,
  route,
}: SidePartProps<PaneTarget>) {
  useWideSide();
  const { t } = useMessages(messages);
  const pinned = typeof route.value === "string" ? undefined : route.value;
  const artifact =
    typeof route.value === "string" ? route.value : pinned?.artifact;
  if (!artifact) return <p role="status">{t("missing")}</p>;
  return (
    <DesignPane
      key={JSON.stringify([session, conversation, artifact])}
      session={session}
      artifact={artifact}
      legacy={pinned}
      replace={route.replace}
    />
  );
}

function DesignPane({
  session,
  artifact,
  legacy,
  replace,
}: {
  session: SessionId;
  artifact: string;
  legacy: RevisionTarget | undefined;
  replace: (target: string) => void;
}) {
  const { t } = useMessages(messages);
  const shown = usePaneShown();
  const area = useSessionSide()?.area;
  const focused = useSessionTabs()?.shown;
  const [selection, select] = useDesignSelection(session, artifact);
  const pinnedTask = legacy?.task ?? (selection || undefined);
  const legacyPane = legacy && revisionPane(legacy);
  useEffect(() => {
    if (!legacyPane || focused !== legacyPane || !pinnedTask) return;
    select(pinnedTask);
    replace(artifact);
  }, [artifact, focused, legacyPane, pinnedTask, replace, select]);
  const library = useLibrary(session);
  const [comparison, compare] = useState<CadComparison | null>(null);
  const [save, setSave] = useState<{
    kind: "applying" | "saved";
    row: Revision;
  }>();
  const [parametersOpen, showParameters] = useState(false);
  const [actions, setActions] = useState<HTMLDivElement | null>(null);
  const [drafts, setDrafts] = useState<ReadonlyMap<string, CadInputs>>(
    () => new Map(),
  );
  const version = useRef<HTMLButtonElement>(null);
  const focusVersion = useRef<{ target: string; version: number }>(undefined);
  const activeLatest = useRef<string>(undefined);
  const target = JSON.stringify([artifact, pinnedTask]);
  const history = usePopup();
  const setHistoryOpen = history.onOpenChange;
  useLayoutEffect(() => {
    activeLatest.current = shown && !pinnedTask ? artifact : undefined;
    if (!shown) focusVersion.current = undefined;
    setHistoryOpen(false);
    showParameters(false);
    compare(null);
  }, [artifact, pinnedTask, shown, setHistoryOpen]);
  useLayoutEffect(() => {
    if (area !== undefined)
      return onDesignOpen(area, artifact, () => compare(null));
  }, [area, artifact]);
  const revisions = library?.data.manifest.revisions;
  const rows = useMemo(
    () => revisions?.filter((row) => row.artifact === artifact) ?? [],
    [artifact, revisions],
  );
  const latest = rows.at(-1);
  const latestSave =
    !pinnedTask && save?.row.artifact === artifact ? save : undefined;
  const awaitingManifest =
    latestSave?.kind === "saved" &&
    (latest?.version ?? 0) < latestSave.row.version;
  const task =
    pinnedTask ??
    comparison?.right.row.task ??
    (latestSave?.kind === "applying" ? latestSave.row.task : "");
  const row = awaitingManifest ? undefined : displayedRevision(rows, task);
  const viewingLatest = pinnedTask === undefined && row === latest;
  const readOnly = !viewingLatest || comparison !== null;
  const previous =
    history.open && !comparison && row
      ? previousSavedRevision(rows, row)
      : undefined;
  const sources = useRevisionSources(
    shown ? library?.can.read : undefined,
    row?.task,
    previous?.task,
    history.open ? rows : undefined,
  );
  const source = row && sources.get(row.task);
  const before = previous && sources.get(previous.task);
  useLayoutEffect(() => {
    if (
      !shown ||
      focusVersion.current?.target !== target ||
      !row ||
      row.version < focusVersion.current.version ||
      source === undefined
    )
      return;
    focusVersion.current = undefined;
    version.current?.focus();
  }, [row, source, shown, target]);
  const send = library?.can.send;
  const applyAction = useAction(send);
  const design = useMemo(() => {
    if (!source) return;
    try {
      const project = readProject(source);
      return project ? { project } : { plate: readPlate(source) };
    } catch (error) {
      return { error: String(error) };
    }
  }, [source]);
  const project = design?.project;
  const pair = useMemo(
    () =>
      before && previous && row && project
        ? readCadComparison({ row: previous, source: before }, { row, project })
        : null,
    [before, previous, row, project],
  );
  const apply =
    row && !readOnly && send
      ? async (edits: ParameterEdit[]) => {
          if (applyAction.pending) return false;
          setSave({ kind: "applying", row });
          try {
            const result = await applyAction.run((ctx) =>
              send.apply(
                { artifact, base: row.version, task: row.task, edits },
                ctx,
              ),
            );
            if (result.kind !== "done") return false;
            setDrafts((drafts) => withDraftInputs(drafts, row.task, noInputs));
            if (activeLatest.current === artifact) {
              focusVersion.current = { target, version: result.value.version };
              compare(null);
              showParameters(false);
              setHistoryOpen(false);
            }
            setSave({ kind: "saved", row: result.value });
            return true;
          } catch {
            return false;
          } finally {
            setSave((current) =>
              current?.kind === "applying" ? undefined : current,
            );
          }
        }
      : undefined;

  function chooseRevision(task: string) {
    compare(null);
    if (task === (pinnedTask ?? "")) return;
    const destination = displayedRevision(rows, task);
    if (destination) {
      focusVersion.current = {
        target: JSON.stringify([artifact, task || undefined]),
        version: destination.version,
      };
    }
    select(task);
  }

  const name = row ? `${row.title}-v${row.version}` : "";
  const { plate, error } = design ?? {};
  const scene = !project && !error ? (plate?.source ?? source) : undefined;
  return (
    <section className={styles.pane} style={paneInsets}>
      {latest && (
        <header className={styles.header}>
          <div className={styles.headerActions} ref={setActions}>
            {scene && source && (
              <ExportMenu
                key={row?.task}
                files={[
                  ...(plate
                    ? [
                        {
                          label: t("plateStl"),
                          filename: `${name}.stl`,
                          type: "model/stl",
                          data: () => new Uint8Array(plate.stl),
                        },
                        {
                          label: t("plateSpec"),
                          filename: `${name}.plate`,
                          type: "text/plain;charset=utf-8",
                          data: () => source,
                        },
                      ]
                    : []),
                  {
                    label: t("sceneSource"),
                    filename: `${name}.js`,
                    type: "text/plain;charset=utf-8",
                    data: () => scene,
                  },
                ]}
              />
            )}
          </div>
          {comparison && (
            <Button
              density="compact"
              hierarchy="tertiary"
              iconStart={<CloseIcon aria-hidden="true" />}
              aria-label={t("exitComparison")}
              onClick={() => {
                compare(null);
                version.current?.focus();
              }}
            >
              {t("exitComparison")}
            </Button>
          )}
          <VersionHistory
            popup={{
              ...history,
              onOpenChange(open, details) {
                if (open) showParameters(false);
                setHistoryOpen(open, details);
              },
            }}
            trigger={version}
            rows={rows}
            latest={latest}
            shown={row}
            viewingLatest={viewingLatest}
            sources={sources}
            compareVersion={pair?.left.row.version}
            onCompare={() => compare(pair)}
            onChoose={chooseRevision}
          />
        </header>
      )}
      {project && row ? (
        <CadEditor
          key={row.task}
          project={project}
          shown={shown}
          comparison={comparison}
          name={name}
          actions={actions}
          apply={apply}
          inputs={draftInputs(drafts, row.task, readOnly)}
          parametersOpen={parametersOpen}
          showParameters={showParameters}
          historyOpen={history.open}
          onInputs={(inputs) =>
            setDrafts((previous) => withDraftInputs(previous, row.task, inputs))
          }
        />
      ) : scene ? (
        shown && <PaneViewer source={scene} menusBlocked={history.open} />
      ) : (
        <div className={styles.stageStatus}>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : (
            <p role="status">
              {t(
                source === "" || (library && !row && !awaitingManifest)
                  ? "missing"
                  : "loading",
              )}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
