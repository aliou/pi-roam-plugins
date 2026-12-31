import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useCallback, useMemo, useState } from "react";
import type { AppPlaces, InCoding } from "./app-places.ts";

export function useAppPlaces(): AppPlaces {
  const [inCoding, setInCoding] = useState<InCoding>(new Map());
  const tell = useCallback(
    (place: WorkspaceId, value: boolean) =>
      setInCoding((before) =>
        before.get(place) === value
          ? before
          : new Map(before).set(place, value),
      ),
    [],
  );
  return useMemo(() => ({ inCoding, tell }), [inCoding, tell]);
}
