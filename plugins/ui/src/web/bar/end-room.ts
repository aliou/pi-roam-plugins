type Span = { readonly left: number; readonly right: number };

export function endRoom(free: readonly Span[], end: number): number {
  const [widest] = free.toSorted(
    (a, b) => b.right - b.left - (a.right - a.left),
  );
  return widest === undefined ? 0 : Math.max(0, end - widest.right);
}
