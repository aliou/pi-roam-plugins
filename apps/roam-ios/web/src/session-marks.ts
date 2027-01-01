import type { createHost } from "@earendil-works/chord";
import {
  type Context,
  type EpochMs,
  MyMarks,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";

export const PINNED_MARK = "pi.coding.pinned";

export async function writeReadMark(
  client: Pick<ReturnType<typeof createHost>, "get">,
  workspace: WorkspaceId,
  answeredAt: EpochMs,
  context: Context,
) {
  const marks = await client.get(MyMarks, {}, context);
  await marks
    .set(
      { workspace, row: workspace, mark: ReadAt.name, value: answeredAt },
      context,
    )
    .finally(() => marks.release());
}
