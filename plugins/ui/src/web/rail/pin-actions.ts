import type { Context } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { KeepIcon, KeepOffIcon } from "@earendil-works/pi-roam/v1/web";
import type {
  RailAction,
  RailRow,
} from "@earendil-works/pi-roam/v1/web/coding";
import { uiPlugin } from "../../../plugin.ts";
import { messages } from "../../messages.ts";
import { takeMarks } from "./marks-hold.ts";
import { isPinnedRow } from "./recent-rows.ts";
import { PINNED_MARK } from "./selections.ts";

function isProject(
  row: RailRow,
): row is Extract<RailRow, { readonly kind: "workspace" }> {
  return row.kind === "workspace" && row.workspaceKind === Project.name;
}

export const PinProject: RailAction = {
  appliesTo: (row) =>
    isProject(row) && row.presence.kind === "present" && !isPinnedRow(row),
  icon: KeepIcon,
  id: uiPlugin.id("pin-project"),
  order: 2,
  run: (row, ctx) => setPin(row, ctx, true),
  title: messages.message("pinProject"),
};

export const UnpinProject: RailAction = {
  appliesTo: (row) => isProject(row) && isPinnedRow(row),
  icon: KeepOffIcon,
  id: uiPlugin.id("unpin-project"),
  order: 2,
  run: (row, ctx) => setPin(row, ctx, false),
  title: messages.message("unpinProject"),
};

async function setPin(
  row: RailRow,
  ctx: Context,
  value: boolean,
): Promise<void> {
  if (row.kind !== "workspace") return;
  const marks = takeMarks();
  if (marks === undefined) {
    throw new Error(messages.in(undefined)("pinNotReady"));
  }
  await marks.set(
    { workspace: row.workspace, row: row.workspace, mark: PINNED_MARK, value },
    ctx,
  );
}
