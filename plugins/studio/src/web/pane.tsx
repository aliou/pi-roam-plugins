import { type SessionId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
  useAction,
  useHeld,
  useMessages,
  type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import {
  type SidePartProps,
  type SideTabNameProps,
  useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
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
import { previousSavedRevision, readCadComparison } from "./cad-comparison.ts";
import {
  type CadInputs,
  draftInputs,
  noInputs,
  type ParameterEdit,
  withDraftInputs,
} from "./cad-draft.ts";
import { CadEditor } from "./cad-editor.tsx";
import { displayedRevision } from "./cad-revision.ts";
import { changeName, useChangeComposer } from "./change-composer.ts";
import { ExportMenu } from "./export-menu.tsx";
import styles from "./pane.module.css";
import { Pane, type PaneTarget } from "./pane-route.ts";
import { PaneViewer } from "./pane-viewer.tsx";
import { VersionHistory } from "./version-history.tsx";
import { floatingChromeInsets } from "./viewer/chrome-insets.ts";

const paneInsets = {
  "--dock-clearance": `${floatingChromeInsets.bottom}px`,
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
  const row =
    typeof value === "string"
      ? rows?.findLast((row) => row.artifact === value)
      : value &&
        rows?.find(
          (row) => row.artifact === value.artifact && row.task === value.task,
        );
  const title =
    row &&
    (typeof value === "string" ? row.title : `${row.title} · v${row.version}`);
  useEffect(() => onName(title), [title, onName]);
  return null;
}
function latestDesigns(revisions: readonly Revision[] | undefined) {
  return new Map(revisions?.map((row) => [row.artifact, row]));
}

export function BuildItems({ session }: SessionPlaceProps) {
  const side = useSessionSide();
  const { t } = useMessages(messages);
  const library = useLibrary(session);
  const items = latestDesigns(library?.data.manifest.revisions);
  if (!items.size || !side) return null;
  return (
    <SideGroup title={t("title")}>
      {Array.from(items.values(), (row) => (
        <SideItem
          key={row.artifact}
          icon={BuildIcon}
          title={row.title}
          detail={`v${row.version}`}
          onOpen={() => side.open(Pane, row.artifact)}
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
      key={JSON.stringify([session, conversation, artifact, pinned?.task])}
      session={session}
      conversation={conversation}
      artifact={artifact}
      pinnedTask={pinned?.task}
      go={route.go}
    />
  );
}

function DesignPane({
  session,
  conversation,
  artifact,
  pinnedTask,
  go,
}: {
  session: SessionId;
  conversation: ConversationKey;
  artifact: string;
  pinnedTask: string | undefined;
  go: ViewRoute<PaneTarget>["go"];
}) {
  const { t } = useMessages(messages);
  const library = useLibrary(session);
  const composer = useChangeComposer(session, conversation);
  const [selected, select] = useState("");
  const [comparison, compare] = useState<{
    left: string;
    right: string;
  } | null>(null);
  const [panel, showPanel] = useState<"history" | "parameters" | null>(null);
  const [drafts, setDrafts] = useState<ReadonlyMap<string, CadInputs>>(
    () => new Map(),
  );
  const version = useRef<HTMLButtonElement>(null);
  const focusTask = useRef<string>(undefined);
  const historyId = useId();
  const historyOpen = panel === "history";
  const revisions = library?.data.manifest.revisions;
  const rows = useMemo(
    () => revisions?.filter((row) => row.artifact === artifact) ?? [],
    [artifact, revisions],
  );
  const latest = rows.at(-1);
  const row = displayedRevision(
    rows,
    pinnedTask ?? comparison?.right ?? selected,
  );
  const readOnly =
    pinnedTask !== undefined ||
    historyOpen ||
    (row !== undefined && row !== latest);
  const previous =
    !historyOpen || !row
      ? undefined
      : comparison
        ? rows.find(({ task }) => task === comparison.left)
        : previousSavedRevision(rows, row);
  const sources = useRevisionSources(
    library?.can.read,
    row?.task,
    previous?.task,
    historyOpen ? rows : undefined,
  );
  const source = row && sources.get(row.task);
  const before = previous && sources.get(previous.task);
  useLayoutEffect(() => {
    if (
      panel ||
      !focusTask.current ||
      focusTask.current !== row?.task ||
      source === undefined
    )
      return;
    focusTask.current = undefined;
    version.current?.focus();
  }, [row?.task, source, panel]);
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
          const result = await applyAction.run((ctx) =>
            send.apply(
              { artifact, base: row.version, task: row.task, edits },
              ctx,
            ),
          );
          return result.kind === "done" ? result.value : undefined;
        }
      : undefined;
  const change =
    row && !readOnly && composer
      ? {
          blocked: Array.from(latestDesigns(revisions).values()).some(
            (other) =>
              other.artifact !== artifact &&
              changeName(other.title) === changeName(row.title),
          )
            ? t("changeDuplicateTitle")
            : undefined,
          draft(partName: string | undefined, unsaved: boolean) {
            const prompt = t("changeBase", row.title, row.version);
            const scope = partName ? t("changePart", partName) : "";
            const base = unsaved ? t("changeSavedOnly") : "";
            return composer(
              `${prompt}${scope}${base}\n\n${t("describeChange")}`,
            );
          },
        }
      : undefined;

  function exitComparison() {
    if (!pinnedTask && comparison && comparison.right !== latest?.task)
      select(comparison.right);
    compare(null);
  }

  function closeHistory() {
    exitComparison();
    showPanel(null);
    version.current?.focus();
  }

  function backToEditing() {
    compare(null);
    if (pinnedTask) {
      showPanel(null);
      go(artifact);
      return;
    }
    focusTask.current = latest?.task;
    select("");
    showPanel(null);
  }

  function header(actions: ReactNode) {
    return (
      <header className={styles.header}>
        {row && (
          <button
            ref={version}
            type="button"
            className={styles.version}
            aria-label={t("versionHistory", row.version)}
            aria-haspopup="dialog"
            aria-controls={historyOpen ? historyId : undefined}
            aria-expanded={historyOpen}
            onClick={historyOpen ? closeHistory : () => showPanel("history")}
          >
            v{row.version}
          </button>
        )}
        {actions}
      </header>
    );
  }

  const name = row ? `${row.title}-v${row.version}` : "";
  const { plate, error } = design ?? {};
  const scene = plate?.source ?? source;
  return (
    <section className={styles.pane} style={paneInsets}>
      {project && row ? (
        <CadEditor
          key={row.task}
          project={project}
          comparison={comparison ? pair : null}
          name={name}
          header={header}
          apply={apply}
          change={change}
          inputs={draftInputs(drafts, row.task, readOnly)}
          parametersOpen={panel === "parameters"}
          showParameters={(open) => showPanel(open ? "parameters" : null)}
          onInputs={(inputs) => {
            select(row.task);
            setDrafts((previous) =>
              withDraftInputs(previous, row.task, inputs),
            );
          }}
          onSaved={({ task }) => {
            focusTask.current = task;
            setDrafts((previous) =>
              withDraftInputs(previous, row.task, noInputs),
            );
            select(task);
            compare(null);
            showPanel(null);
          }}
        />
      ) : scene && source && !error ? (
        <>
          {header(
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
            />,
          )}
          <PaneViewer source={scene} />
        </>
      ) : (
        <>
          {header(null)}
          <div className={styles.stageStatus}>
            {error ? (
              <p className={styles.error} role="alert">
                {error}
              </p>
            ) : (
              <p role="status">
                {t(
                  source === "" ||
                    (library && !row && (pinnedTask || !selected))
                    ? "missing"
                    : "loading",
                )}
              </p>
            )}
          </div>
        </>
      )}
      {historyOpen && (
        <VersionHistory
          id={historyId}
          rows={rows}
          shown={row?.task}
          sources={sources}
          comparison={
            pair && (
              <button
                type="button"
                onClick={
                  comparison
                    ? exitComparison
                    : () =>
                        compare({
                          left: pair.left.row.task,
                          right: pair.right.row.task,
                        })
                }
              >
                {comparison
                  ? t("exitComparison")
                  : t("compareVersion", pair.left.row.version)}
              </button>
            )
          }
          onChoose={(chosen) => {
            if (comparison && chosen.task === comparison.right) return;
            compare(null);
            if (!pinnedTask) select(chosen === latest ? "" : chosen.task);
            else if (chosen.task !== pinnedTask) {
              showPanel(null);
              go({ artifact, task: chosen.task });
            }
          }}
          onClose={closeHistory}
        />
      )}
      {readOnly && (
        <div className={styles.dock}>
          <span>{t("viewOnly")}</span>
          <button type="button" onClick={backToEditing}>
            {t("backToEditing")}
          </button>
        </div>
      )}
    </section>
  );
}
