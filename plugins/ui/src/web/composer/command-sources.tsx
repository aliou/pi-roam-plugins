import type {
  ComposerButtonProps,
  TextItem,
  TextSourceProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useMemo } from "react";
import type { CommandSource } from "./use-commands.ts";

type ReportProps = {
  readonly where: ComposerButtonProps["where"];
  readonly onFound: (part: string, items: readonly TextItem[]) => void;
};

export function CommandSources({
  sources,
  ...props
}: ReportProps & { readonly sources: readonly CommandSource[] }) {
  return sources.map((source) => (
    <Reporting key={source.part} source={source} {...props} />
  ));
}

function Reporting({
  source: { part, component: Source },
  where,
  onFound,
}: ReportProps & { readonly source: CommandSource }) {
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
