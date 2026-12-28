import type { ComposeContext, RegistryTable } from "@earendil-works/pi-roam/v1";
import type { LayoutPart } from "../../contract.web.ts";

export function composeParts(
  table: RegistryTable<readonly LayoutPart[]>,
  { report }: Pick<ComposeContext, "report">,
): readonly LayoutPart[] {
  const owners = new Map<string, string>();
  const parts: LayoutPart[] = [];
  for (const { value, plugin } of table) {
    for (const part of value) {
      const owner = owners.get(part.part);
      if (owner !== undefined) {
        report({
          message: `"${part.part}" is contributed twice`,
          plugins: [owner, plugin],
        });
        continue;
      }
      owners.set(part.part, plugin);
      parts.push(part);
    }
  }
  return parts.sort((a, b) => a.order - b.order);
}
