import { type SessionId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import {
  plugin,
  type RouteShape,
  useAction,
  useHeld,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import {
  type SidePartProps,
  type SideTabNameProps,
  useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";
import {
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
import { studioPlugin } from "../../plugin.ts";
import { Library, type Revision } from "../contract.ts";
import { messages } from "../messages.ts";
import { readPlate } from "../plate.ts";
import { readProject } from "../project.ts";
import {
  type CadInputs,
  draftInputs,
  noInputs,
  type ParameterEdit,
  withDraftInputs,
} from "./cad-draft.ts";
import { CadEditor } from "./cad-editor.tsx";
import { displayedRevision } from "./cad-revision.ts";
import { ExportMenu } from "./export-menu.tsx";
import styles from "./pane.module.css";
import { VersionHistory } from "./version-history.tsx";
import { SceneViewer } from "./viewer/scene-viewer.tsx";

export const Pane = plugin(studioPlugin.name).sidePart<string>("pane");
export const route: RouteShape<string> = {
  parse: ([value, ...inner]) =>
    value && /^[a-f0-9-]{36}$/.test(value) ? { value, inner } : undefined,
  format: (value) => [value],
};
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
}: SideTabNameProps<string>) {
  const rows = useLibrary(session)?.data.manifest.revisions;
  const title = rows?.findLast((row) => row.artifact === value)?.title;
  useEffect(() => onName(title), [title, onName]);
  return null;
}
export function BuildItems({ session }: SessionPlaceProps) {
  const side = useSessionSide();
  const { t } = useMessages(messages);
  const library = useLibrary(session);
  const items = new Map(
    library?.data.manifest.revisions.map((row) => [row.artifact, row]),
  );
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
export function BuildPane({ session, route }: SidePartProps<string>) {
  useWideSide();
  return (
    <DesignPane
      key={`${session}:${route.value}`}
      session={session}
      artifact={route.value}
    />
  );
}

function DesignPane({
  session,
  artifact,
}: {
  session: SessionId;
  artifact: string;
}) {
  const { t } = useMessages(messages);
  const library = useLibrary(session);
  const [selected, select] = useState("");
  const [panel, showPanel] = useState<"history" | "change" | null>(null);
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
  const row = displayedRevision(rows, selected);
  const readOnly = historyOpen || (row !== undefined && row !== latest);
  const previous = historyOpen && row ? rows[rows.indexOf(row) - 1] : undefined;
  const sources = useRevisionSources(
    library?.can.read,
    row?.task,
    previous?.task,
    historyOpen ? rows : undefined,
  );
  const source = row && sources.get(row.task);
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

  function closeHistory() {
    showPanel(null);
    version.current?.focus();
  }

  function backToEditing() {
    focusTask.current = latest?.task;
    select("");
    showPanel(null);
  }

  function header(downloads: ReactNode) {
    return (
      <header className={styles.header}>
        <span className={styles.editor}>
          <BuildIcon />
          {t("editor")}
        </span>
        <div className={styles.headerActions}>
          {row && (
            <button
              ref={version}
              type="button"
              className={styles.version}
              aria-label={t("versionHistory", row.version)}
              aria-haspopup="dialog"
              aria-controls={historyOpen ? historyId : undefined}
              aria-expanded={historyOpen}
              onClick={() => showPanel(historyOpen ? null : "history")}
            >
              v{row.version}
            </button>
          )}
          {downloads}
        </div>
      </header>
    );
  }

  const name = row ? `${row.title}-v${row.version}` : "";
  const { project, plate, error } = design ?? {};
  const scene = plate?.source ?? source;
  return (
    <section className={styles.pane}>
      {project && row ? (
        <CadEditor
          key={row.task}
          project={project}
          name={name}
          header={header}
          apply={apply}
          inputs={draftInputs(drafts, row.task, readOnly)}
          changeOpen={panel === "change"}
          showChange={(open) => showPanel(open ? "change" : null)}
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
          <div className={styles.canvas}>
            <SceneViewer source={scene} />
          </div>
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
                  source === "" || (library && !row && !selected)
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
          onChoose={(chosen) => select(chosen === latest ? "" : chosen.task)}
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
