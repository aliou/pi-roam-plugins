import { SessionInfoPane } from "@earendil-works/pi-roam/v1/web/debug";
import { FilesPane } from "@earendil-works/pi-roam/v1/web/files";
import { TerminalsPane } from "@earendil-works/pi-roam/v1/web/terminals";
import { ChangesPaneToken } from "@earendil-works/pi-roam/v1/web/vcs";
import { ViewItem } from "./view-item.tsx";

export { ChangesItem } from "./changes-item.tsx";

export const VIEW_PARTS: ReadonlySet<string> = new Set([
  ChangesPaneToken.part,
  SessionInfoPane.part,
  FilesPane.part,
  TerminalsPane.part,
]);

export function FilesItem() {
  return <ViewItem part={FilesPane.part} />;
}

export function TerminalsItem() {
  return <ViewItem part={TerminalsPane.part} />;
}

export function SessionInfoItem() {
  return <ViewItem part={SessionInfoPane.part} />;
}
