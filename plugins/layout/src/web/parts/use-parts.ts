import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { type LayoutPart, LayoutParts } from "../../contract.web.ts";

type PartOf<S extends LayoutPart["slot"]> = Extract<
  LayoutPart,
  { readonly slot: S }
>;

export function useParts<S extends LayoutPart["slot"]>(
  slot: S,
): readonly PartOf<S>[] {
  const parts = useRegistry(LayoutParts);
  return useMemo(
    () => (parts ?? []).filter((part): part is PartOf<S> => part.slot === slot),
    [parts, slot],
  );
}
