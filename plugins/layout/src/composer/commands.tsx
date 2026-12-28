import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import {
  type ComposerButtonProps,
  ComposerParts,
  type TextItem,
  type TextSourceProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useMemo, useState } from "react";

type Source = {
  readonly part: string;
  readonly component: React.ComponentType<TextSourceProps>;
};

function useCommandSources(): readonly Source[] {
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

export function useCommands(where: ComposerButtonProps["where"]) {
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
  const search = sources.map(({ part, component }) => (
    <CommandSource
      Source={component}
      key={part}
      onFound={report}
      part={part}
      where={where}
    />
  ));
  return { commands, search };
}

function CommandSource({
  part,
  where,
  Source,
  onFound,
}: {
  readonly part: string;
  readonly where: ComposerButtonProps["where"];
  readonly Source: Source["component"];
  readonly onFound: (part: string, items: readonly TextItem[]) => void;
}) {
  const scope = useMemo(
    () => ({ workspace: where.workspace }),
    [where.workspace],
  );
  const report = useCallback<TextSourceProps["report"]>(
    ({ items }) => onFound(part, items),
    [onFound, part],
  );
  return <Source query="" report={report} scope={scope} where={where} />;
}
