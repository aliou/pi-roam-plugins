import type { SessionId } from "@earendil-works/pi-roam/v1";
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
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import {
  type SessionPlaceProps,
  SideGroup,
  SideItem,
  useWideSide,
} from "../../../ui/src/contract.web.ts";
import { studioPlugin } from "../../plugin.ts";
import { Library } from "../contract.ts";
import { messages } from "../messages.ts";
import { readPlate } from "../plate.ts";
import { readProject } from "../project.ts";
import type { ParameterEdit } from "./cad-draft.ts";
import { CadEditor } from "./cad-editor.tsx";
import { displayedRevision } from "./cad-revision.ts";
import styles from "./pane.module.css";
import { PlateDownload } from "./plate-download.tsx";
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
  const rows =
    library?.data.manifest.revisions.filter(
      (row) => row.artifact === artifact,
    ) ?? [];
  const latest = rows.at(-1);
  const row = displayedRevision(rows, selected);
  const task = row?.task;
  const plain = library?.can.read;
  const action = useAction(plain);
  const send = library?.can.send;
  const applyAction = useAction(send);
  const ask = useEffectEvent(action.overlap);
  const [loaded, setLoaded] = useState<{ task: string; source?: string }>();
  useEffect(() => {
    if (!task || !plain) return;
    let active = true;
    void ask((ctx) => plain.source({ task }, ctx)).then((result) => {
      if (!active) return;
      if (result.kind === "done") setLoaded({ task, source: result.value });
      else setLoaded((last) => (last?.task === task ? last : { task }));
    });
    return () => {
      active = false;
    };
  }, [task, plain]);
  const source = loaded?.source;
  const design = useMemo(() => {
    if (!source) return;
    try {
      const project = readProject(source);
      return project ? { project } : { plate: readPlate(source) };
    } catch (error) {
      return { error: String(error) };
    }
  }, [source]);
  if (!row || !loaded || loaded.task !== task)
    return (
      <p role="status">
        {t(library && !row && !selected ? "missing" : "loading")}
      </p>
    );
  if (!loaded.source || !design) return <p>{t("missing")}</p>;
  const { project, plate, error } = design;
  const name = `${row.title}-v${row.version}`;
  const pastRevision = row.task !== latest?.task;
  const apply =
    !pastRevision && send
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
  return (
    <section className={styles.pane}>
      <header>
        <strong>{row.title}</strong>
        {plate ? <PlateDownload stl={plate.stl} name={`${name}.stl`} /> : null}
        <select
          aria-label={t("history")}
          value={selected}
          onChange={(event) => select(event.currentTarget.value)}
        >
          <option value="">
            {t("latest")} · v{latest?.version}
          </option>
          {rows.toReversed().map((item) => (
            <option key={item.task} value={item.task}>
              v{item.version}
            </option>
          ))}
        </select>
        {!project && !error && (
          <a
            download={`${name}.js`}
            href={`data:text/plain;charset=utf-8,${encodeURIComponent(loaded.source)}`}
          >
            {t("download")}
          </a>
        )}
      </header>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : project ? (
        <CadEditor
          key={row.task}
          project={project}
          name={name}
          apply={apply}
          pastRevision={pastRevision}
          onEdit={() => select(row.task)}
          onSaved={({ task }) => select(task)}
        />
      ) : (
        <div className={styles.canvas}>
          <SceneViewer source={plate?.source ?? loaded.source} />
        </div>
      )}
    </section>
  );
}
