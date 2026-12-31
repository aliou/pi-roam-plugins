import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { useMessages, useMessageText } from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { useMemo } from "react";
import { messages } from "../../messages.ts";
import { AppPlaceProbes } from "./app-place-probes.tsx";
import { HostsProvider } from "./hosts-provider.tsx";
import { MarksHold } from "./marks-hold.tsx";
import { NewProject } from "./new-project.tsx";
import { NewSession } from "./new-session.tsx";
import { OtherPlaces } from "./other-places.tsx";
import { PinnedList } from "./pinned-list.tsx";
import { Projects } from "./projects.tsx";
import styles from "./rail.module.css";
import { RailSection } from "./rail-section.tsx";
import { Recents } from "./recents.tsx";
import { useAppPlaces } from "./use-app-places.ts";
import { setInboxElement } from "./use-inbox-slot.ts";
import { usePinned } from "./use-pinned.ts";
import { useRootPlaces } from "./use-root-places.ts";

const PINNED = "pi.coding.pinned-section";
const REPLACED: ReadonlySet<string> = new Set([
  PINNED,
  "pi.coding.places",
  "pi.coding.archive-section",
]);

const NO_ROWS: readonly never[] = [];

export function Rail({ model }: { readonly model: RailModel }) {
  const { t } = useMessages(messages);
  const text = useMessageText();
  const { root, sections } = model;
  const Pinned = sections.find(({ part }) => part === PINNED)?.component;
  const headers = sections.filter(({ slot }) => slot === "header");
  const places = useRootPlaces(model);
  const others = places.kind === "ready" ? places.others : [];
  const added = sections.filter(
    ({ slot, part }) => slot === "body" && !REPLACED.has(part),
  );
  const appPlaces = useAppPlaces();
  const pinned = usePinned(root, appPlaces.inCoding);
  const pinnedRows = pinned.kind === "ready" ? pinned.rows : NO_ROWS;
  const pinnedProjects = useMemo(() => {
    const projects = new Set<WorkspaceId>();
    for (const row of pinnedRows) {
      if (row.kind === "workspace" && row.workspaceKind === Project.name) {
        projects.add(row.workspace);
      }
    }
    return projects;
  }, [pinnedRows]);
  const showPinned =
    pinned.kind === "failed" ||
    (pinned.kind === "ready" && pinned.rows.length > 0);
  return (
    <HostsProvider root={root}>
      <MarksHold />
      {pinned.kind === "ready" ? (
        <AppPlaceProbes places={pinned.places} tell={appPlaces.tell} />
      ) : null}
      <nav
        aria-label={t("sidebar")}
        className={styles.rail}
        data-coding-rail={root}
      >
        <div className={styles.top}>
          <NewSession root={root} />
          {headers.map(({ part, component: Header }) => (
            <Header key={part} model={model} root={root} />
          ))}
          <div className={styles.inboxSlot} ref={setInboxElement} />
        </div>
        {showPinned ? (
          <RailSection name="pinned" title={t("pinned")}>
            <PinnedList model={model} pinned={pinned} />
          </RailSection>
        ) : null}
        <RailSection
          action={<NewProject root={root} />}
          name="projects"
          title={t("projects")}
        >
          <Projects model={model} places={places} />
        </RailSection>
        {Pinned === undefined ? null : (
          <div hidden>
            <Pinned model={model} root={root} />
          </div>
        )}
        {others.length === 0 ? null : (
          <RailSection name="places" title={t("places")}>
            <OtherPlaces model={model} rows={others} />
          </RailSection>
        )}
        <Recents
          appPlaces={appPlaces}
          model={model}
          pinnedProjects={pinnedProjects}
          root={root}
        />
        {added.map(({ part, title, component: Other }) => (
          <RailSection
            key={part}
            name={part}
            title={title === undefined ? part : text(title)}
          >
            <Other model={model} root={root} />
          </RailSection>
        ))}
      </nav>
    </HostsProvider>
  );
}
