import type { Revision } from "../contract.ts";

export function displayedRevision(rows: readonly Revision[], task: string) {
  return task ? rows.find((row) => row.task === task) : rows.at(-1);
}
