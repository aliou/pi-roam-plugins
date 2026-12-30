export type SideSizing = {
  readonly pane: string | undefined;
  readonly wide: boolean;
  readonly expanded: boolean;
  readonly manual: boolean;
  readonly override: number | undefined;
  readonly preview: number | undefined;
};

export function sideSizing(
  before: SideSizing | undefined,
  pane: string | undefined,
  wide: boolean,
): SideSizing {
  if (before?.pane === pane && before?.wide === wide) return before;
  return {
    pane,
    wide,
    expanded: before !== undefined && before.pane === pane && before.expanded,
    manual: false,
    override: undefined,
    preview: undefined,
  };
}

export function sideShare(sizing: SideSizing, saved: number): number {
  return (
    sizing.preview ??
    sizing.override ??
    (sizing.wide ? Math.max(72, saved) : saved)
  );
}

export function resizeSide(sizing: SideSizing, share: number): SideSizing {
  return {
    ...sizing,
    manual: true,
    override: sizing.wide ? share : undefined,
    preview: undefined,
  };
}

export function toggleSideExpansion(sizing: SideSizing): SideSizing {
  return { ...sizing, expanded: !sizing.expanded, preview: undefined };
}
