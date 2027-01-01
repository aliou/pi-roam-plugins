import type { createHost } from "@earendil-works/chord";
import {
  ArchivedPlace,
  type Context,
  checkValue,
  MyMarks,
  sessionOf,
  Workspace,
  type WorkspaceId,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
  AgentConversation,
  ReadAt,
  ROOT_MAIN,
  SessionSummary,
  SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";

import { PINNED_MARK, writeReadMark } from "./session-marks.ts";

type Client = Pick<ReturnType<typeof createHost>, "get">;
export type RowMutation =
  | "pin"
  | "unpin"
  | "rename"
  | "read"
  | "archive"
  | "restore"
  | "delete"
  | "stop";

async function target(
  client: Client,
  workspace: WorkspaceId,
  context: Context,
) {
  const place = await client.get(Workspace, { workspace }, context);
  const info = place.info.value;
  if (
    !info.present ||
    !info.parent ||
    (info.kind !== SessionWorkspace.name && info.kind !== Project.name)
  ) {
    place.release();
    throw new Error("This row is no longer available.");
  }
  const parent = await client
    .get(Workspace, { workspace: info.parent }, context)
    .catch((error) => {
      place.release();
      throw error;
    });
  const release = () => {
    parent.release();
    place.release();
  };
  try {
    const list = await parent.children.watch(context);
    const rows = list.value.rows;
    await list.stop();
    const presence = rows.find((row) => row.workspace === workspace)?.presence;
    if (presence?.kind !== "present")
      throw new Error("This row is no longer available.");
    const summary = presence.summary;
    const session =
      info.kind === SessionWorkspace.name &&
      checkValue(SessionSummary.schema, summary) === undefined
        ? (summary as SessionSummary)
        : undefined;
    return { place, info, parent, presence, session, release };
  } catch (error) {
    release();
    throw error;
  }
}

async function stopper(
  client: Client,
  workspace: WorkspaceId,
  summary: SessionSummary,
  context: Context,
) {
  const feed = await client.get(
    AgentConversation,
    { session: sessionOf(workspace), conversation: summary.main ?? ROOT_MAIN },
    context,
  );
  return {
    feed,
    stop: withTicks<typeof AgentConversation, ["stop"]>(feed, "stop"),
  };
}

export async function readRowActions(
  client: Client,
  workspace: WorkspaceId,
  pinProjects: boolean,
  context: Context,
) {
  const { place, info, parent, presence, session, release } = await target(
    client,
    workspace,
    context,
  );
  const marks = await client.get(MyMarks, {}, context).catch(() => undefined);
  try {
    const movable =
      withTicks<typeof Workspace, ["move"]>(parent, "move") !== undefined;
    const stop =
      session?.run === "busy"
        ? await stopper(client, workspace, session, context).catch(
            () => undefined,
          )
        : undefined;
    stop?.feed.release();
    const readAt = presence.marks[ReadAt.name];
    return {
      name: info.name,
      parent: info.parent,
      canPin: !!marks && (info.kind !== Project.name || pinProjects),
      pinned: presence.marks[PINNED_MARK] === true,
      canRename:
        withTicks<typeof Workspace, ["rename"]>(place, "rename") !== undefined,
      canArchive: movable,
      canMove:
        movable &&
        withTicks<typeof Workspace, ["share"]>(place, "share") !== undefined,
      canStop: !!stop?.stop,
      canRead:
        !!marks &&
        !!session?.answeredAt &&
        (typeof readAt !== "number" || readAt < session.answeredAt),
    };
  } finally {
    marks?.release();
    release();
  }
}

export async function mutateRow(
  client: Client,
  workspace: WorkspaceId,
  action: RowMutation,
  value: string,
  context: Context,
) {
  if (action === "restore") {
    const archived = await client
      .get(ArchivedPlace, { workspace }, context)
      .catch(() => undefined);
    if (!archived) {
      const current = await target(client, workspace, context);
      current.release();
      return;
    }
    const parent = await client
      .get(Workspace, { workspace: archived.parent.value }, context)
      .finally(() => archived.release());
    try {
      const move = withTicks<typeof Workspace, ["move"]>(parent, "move");
      if (!move) throw new Error("You can’t restore this session.");
      await move.archiveWorkspace({ workspace, archived: false }, context);
    } finally {
      parent.release();
    }
    return;
  }
  const { place, parent, session, release } = await target(
    client,
    workspace,
    context,
  );
  try {
    switch (action) {
      case "pin":
      case "unpin": {
        const marks = await client.get(MyMarks, {}, context);
        await marks
          .set(
            {
              workspace,
              row: workspace,
              mark: PINNED_MARK,
              value: action === "pin",
            },
            context,
          )
          .finally(() => marks.release());
        break;
      }
      case "read":
        if (!session?.answeredAt)
          throw new Error("There is no answer to mark read.");
        await writeReadMark(client, workspace, session.answeredAt, context);
        break;
      case "rename": {
        const rename = withTicks<typeof Workspace, ["rename"]>(place, "rename");
        if (!rename) throw new Error("You can’t rename this session.");
        await rename.setName({ name: value }, context);
        break;
      }
      case "archive":
      case "delete": {
        const move = withTicks<typeof Workspace, ["move"]>(parent, "move");
        if (!move) throw new Error("You can’t change this session.");
        if (action === "archive")
          await move.archiveWorkspace({ workspace, archived: true }, context);
        else await move.removeWorkspace({ workspace }, context);
        break;
      }
      case "stop": {
        if (session?.run !== "busy")
          throw new Error("This session is not running.");
        const { feed, stop } = await stopper(
          client,
          workspace,
          session,
          context,
        );
        try {
          if (!stop) throw new Error("You can’t stop this run.");
          await stop.abort(context);
        } finally {
          feed.release();
        }
        break;
      }
    }
  } finally {
    release();
  }
}
