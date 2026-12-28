import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import {
  ComposerParts,
  type TextItem,
  type TextSourceProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { type ComponentType, useCallback, useMemo, useState } from "react";

export type CommandSource = {
  readonly part: string;
  readonly component: ComponentType<TextSourceProps>;
};

function useCommandSources(): readonly CommandSource[] {
  const parts = useRegistry(ComposerParts);
  return useMemo(
    () =>
      [...(parts?.values() ?? [])].flatMap(({ value }) =>
        value.slot === "suggestions" &&
        value.trigger.character === "/" &&
        value.completes.kind === "text"
          ? [{ part: value.part, component: value.completes.source }]
          : [],
      ),
    [parts],
  );
}

export function useCommands() {
  const sources = useCommandSources();
  const [found, setFound] = useState<ReadonlyMap<string, readonly TextItem[]>>(
    new Map(),
  );
  const report = useCallback(
    (part: string, items: readonly TextItem[]) =>
      setFound((before) => new Map(before).set(part, items)),
    [],
  );
  const commands = sources.flatMap(({ part }) => found.get(part) ?? []);
  return { commands, sources, report };
}
