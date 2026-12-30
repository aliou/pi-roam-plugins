import { ErrorLine, useKindIcon } from "@earendil-works/pi-roam/v1/web";
import { useSessionTabs } from "@earendil-works/pi-roam/v1/web/coding";
import { SideRow } from "../components/side-row.tsx";
import { artifactsOf } from "./artifacts.ts";

export function StartArtifacts() {
  const kindIcon = useKindIcon();
  const tabs = useSessionTabs();
  if (tabs === undefined || tabs.things.kind === "loading") return null;
  if (tabs.things.kind === "failed")
    return <ErrorLine text={tabs.things.error} />;
  return artifactsOf(tabs.things.rows).map(({ thing, kind, name }) => (
    <SideRow
      icon={kindIcon(kind)}
      key={thing}
      onOpen={() => tabs.open({ kind: "thing", thing })}
      title={name}
    />
  ));
}
