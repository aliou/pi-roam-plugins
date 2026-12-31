import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
  Apps,
  type RegisteredApps,
  useLocate,
  useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { type AppPlaces, opensInCoding } from "./app-places.ts";

export function AppPlaceProbes({
  places,
  tell,
}: {
  readonly places: readonly WorkspaceId[];
  readonly tell: AppPlaces["tell"];
}) {
  return places.map((place) => (
    <AppPlaceProbe key={place} place={place} tell={tell} />
  ));
}

function AppPlaceProbe({
  place,
  tell,
}: {
  readonly place: WorkspaceId;
  readonly tell: AppPlaces["tell"];
}) {
  const apps = useRegistry(Apps);
  const located = useLocate({ kind: "workspace", workspace: place });
  const inCoding = readInCoding(located, apps);
  useEffect(() => {
    if (inCoding !== undefined) tell(place, inCoding);
  }, [inCoding, place, tell]);
  return null;
}

function readInCoding(
  located: ReturnType<typeof useLocate>,
  apps: RegisteredApps | undefined,
): boolean | undefined {
  if (located.kind === "loading" || apps === undefined) return undefined;
  if (located.kind !== "ready") return true;
  return opensInCoding(located.path, (app) => apps.byId.has(app));
}
