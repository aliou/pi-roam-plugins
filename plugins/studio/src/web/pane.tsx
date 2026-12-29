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
  const { t } = useMessages(messages);
  const library = useLibrary(session);
  const [selected, select] = useState("");
  const rows =
    library?.data.manifest.revisions.filter(
      (row) => row.artifact === route.value,
    ) ?? [];
  const row = rows.find((item) => item.task === selected) ?? rows.at(-1);
  const task = row?.task;
  const plain = library?.can.read;
  const action = useAction(plain);
  const ask = useEffectEvent(action.overlap);
  const [loaded, setLoaded] = useState<{ task: string; source?: string }>();
  useEffect(() => {
    if (!task || !plain) return;
    let active = true;
    void ask((ctx) => plain.source({ task }, ctx)).then((result) => {
      if (active)
        setLoaded(
          result.kind === "done" ? { task, source: result.value } : { task },
        );
    });
    return () => {
      active = false;
    };
  }, [task, plain]);
  const plate = useMemo(
    () => (loaded?.source ? readPlate(loaded.source) : undefined),
    [loaded],
  );
  if (!row || !loaded || loaded.task !== task)
    return <p>{t(library && !row ? "missing" : "loading")}</p>;
  if (!loaded.source) return <p>{t("missing")}</p>;
  return (
    <section className={styles.pane}>
      <header>
        <strong>{row.title}</strong>
        {plate ? (
          <PlateDownload
            stl={plate.stl}
            name={`${row.title}-v${row.version}.stl`}
          />
        ) : null}
        <select
          aria-label={t("history")}
          value={selected}
          onChange={(event) => select(event.currentTarget.value)}
        >
          <option value="">
            {t("latest")} · v{rows.at(-1)?.version}
          </option>
          {rows
            .slice(0, -1)
            .reverse()
            .map((item) => (
              <option key={item.task} value={item.task}>
                v{item.version}
              </option>
            ))}
        </select>
        <a
          download={`${row.title}-v${row.version}.js`}
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(loaded.source)}`}
        >
          {t("download")}
        </a>
      </header>
      <div className={styles.canvas}>
        <SceneViewer source={plate?.source ?? loaded.source} />
      </div>
    </section>
  );
}
