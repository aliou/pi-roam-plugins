import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { type UiPart, UiParts } from "../../contract.web.ts";

type PartOf<S extends UiPart["slot"]> = Extract<UiPart, { readonly slot: S }>;

export function useParts<S extends UiPart["slot"]>(
  slot: S,
): readonly PartOf<S>[] {
  const parts = useRegistry(UiParts);
  return useMemo(
    () => (parts ?? []).filter((part): part is PartOf<S> => part.slot === slot),
    [parts, slot],
  );
}
