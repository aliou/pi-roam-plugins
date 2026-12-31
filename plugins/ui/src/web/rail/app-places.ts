import type { PathRow, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";

export type InCoding = ReadonlyMap<WorkspaceId, boolean>;

export type AppPlaces = {
  readonly inCoding: InCoding;
  readonly tell: (place: WorkspaceId, inCoding: boolean) => void;
};

export function opensInCoding(
  path: readonly Pick<PathRow, "opensWith">[],
  isRegistered: (app: string) => boolean,
): boolean {
  const app = path
    .slice(1)
    .map(({ opensWith }) => (opensWith?.kind === "app" ? opensWith.app : null))
    .findLast((candidate) => candidate !== null && isRegistered(candidate));
  return app === undefined || app === CodingApp;
}

export function placeOf(row: RailRow): WorkspaceId | undefined {
  if (row.kind !== "workspace") return undefined;
  return row.workspaceKind === SessionWorkspace.name
    ? row.path.at(-2)
    : row.workspace;
}

export function placesOf(rows: readonly RailRow[]): readonly WorkspaceId[] {
  return [...new Set(rows.flatMap((row) => placeOf(row) ?? []))];
}

export function codingRows(
  rows: readonly RailRow[],
  inCoding: InCoding,
): readonly RailRow[] {
  return rows.filter((row) => {
    const place = placeOf(row);
    return place === undefined || inCoding.get(place) === true;
  });
}
