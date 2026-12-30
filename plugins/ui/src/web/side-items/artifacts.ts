import { BoardKind } from "@earendil-works/pi-roam/v1/canvas";
import { WidgetKind } from "@earendil-works/pi-roam/v1/html-widgets";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";

const ARTIFACTS: ReadonlySet<string> = new Set([
  DocumentKind.name,
  BoardKind.name,
  WidgetKind.name,
]);

export function artifactsOf<
  T extends { readonly kind: string; readonly name: string },
>(things: readonly T[]): readonly T[] {
  return things
    .filter(({ kind }) => ARTIFACTS.has(kind))
    .toSorted((a, b) => a.name.localeCompare(b.name));
}
