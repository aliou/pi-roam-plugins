import { useMessages, useMessageText } from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { messages } from "../../messages.ts";
import { HostMenu } from "./host-menu.tsx";
import { HostsProvider } from "./hosts-provider.tsx";
import { NewProject } from "./new-project.tsx";
import { NewSession } from "./new-session.tsx";
import { PlaceTree } from "./place-tree.tsx";
import { Projects } from "./projects.tsx";
import styles from "./rail.module.css";
import { RailSection } from "./rail-section.tsx";
import { Recents } from "./recents.tsx";
import { useRootPlaces } from "./use-root-places.ts";

const PINNED = "pi.coding.pinned-section";
const REPLACED: ReadonlySet<string> = new Set([
  PINNED,
  "pi.coding.places",
  "pi.coding.archive-section",
]);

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
  return (
    <HostsProvider root={root}>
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
        </div>
        {Pinned === undefined ? null : (
          <RailSection keepMounted name="pinned" title={t("pinned")}>
            <Pinned model={model} root={root} />
          </RailSection>
        )}
        <RailSection
          action={<NewProject root={root} />}
          name="projects"
          title={t("projects")}
        >
          <Projects model={model} places={places} />
        </RailSection>
        {others.length === 0 ? null : (
          <RailSection name="places" title={t("places")}>
            <PlaceTree model={model} rows={others} />
          </RailSection>
        )}
        <RailSection action={<HostMenu />} name="recents" title={t("recents")}>
          <Recents model={model} root={root} />
        </RailSection>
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
