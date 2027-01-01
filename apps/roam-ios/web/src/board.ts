import type { createHost } from "@earendil-works/chord";
import {
  type Context,
  checkValue,
  NO_KIND,
  sessionOf,
  ThingsList,
  Workspace,
  type WorkspaceId,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import {
  BoardId,
  BoardKind,
  ItemId,
  NewItem,
  SendArgs,
} from "@earendil-works/pi-roam/v1/canvas";
import {
  DocumentId,
  DocumentKind,
} from "@earendil-works/pi-roam/v1/markdown-documents";
import {
  type AgentKind,
  SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";
import { sessionAgent } from "./subagents.ts";

type Client = Pick<ReturnType<typeof createHost>, "get">;

export async function thingsHere(
  client: Client,
  workspace: WorkspaceId,
  context: Context,
) {
  const held = await client.get(
    ThingsList,
    { workspace, from: "here", kind: NO_KIND },
    context,
  );
  try {
    const watch = await held.list.watch(context);
    try {
      return watch.value.rows
        .filter(
          (row) => row.available && row.letIn && !row.hidden && !row.fixed,
        )
        .map((row) => ({
          id: row.thing,
          name: row.name,
          kind:
            row.kind === BoardKind.name
              ? "board"
              : row.kind === DocumentKind.name
                ? "document"
                : "web",
          caption:
            row.kind === BoardKind.name
              ? "Board"
              : row.kind === DocumentKind.name
                ? "Document"
                : row.kind,
          icon: row.kind === BoardKind.name ? "square.grid.2x2" : "doc.text",
          path: `/at/w/${encodeURIComponent(workspace)}/t/${encodeURIComponent(row.thing)}`,
        }));
    } finally {
      await watch.stop();
    }
  } finally {
    held.release();
  }
}

export async function readDocument(
  client: Client,
  workspace: WorkspaceId,
  id: string,
  context: Context,
) {
  if (checkValue(DocumentId, id) !== undefined)
    throw new Error("Invalid document");
  const doc = await client.get(
    DocumentKind.contract,
    { workspace, thing: id as DocumentId },
    context,
  );
  try {
    const read = withTicks<typeof DocumentKind.contract, ["read"]>(doc, "read");
    if (!read) throw new Error("Document unavailable");
    return await read.readText({}, context);
  } finally {
    doc.release();
  }
}

export async function holdBoard(
  client: Client,
  workspace: WorkspaceId,
  id: string,
  context: Context,
) {
  if (checkValue(BoardId, id) !== undefined) throw new Error("Invalid board");
  const held = await client.get(
    BoardKind.contract,
    { workspace, thing: id as BoardId },
    context,
  );
  const read = withTicks<typeof BoardKind.contract, ["read"]>(held, "read");
  const draw = withTicks<typeof BoardKind.contract, ["draw"]>(held, "draw");
  if (!read) {
    held.release();
    throw new Error("Board unavailable");
  }
  return { held, read, draw };
}

export async function mayShareBoard(
  client: Client,
  workspace: WorkspaceId,
  context: Context,
) {
  const place = await client.get(Workspace, { workspace }, context);
  try {
    const info = place.info.value;
    if (!info.present) return false;
    if (info.kind !== SessionWorkspace.name) return false;
    const session = sessionOf(workspace);
    const agent = await sessionAgent(client, session, context);
    try {
      return !!withTicks<typeof AgentKind.contract, ["send"]>(agent, "send");
    } finally {
      agent.release();
    }
  } finally {
    place.release();
  }
}

export async function boardAction(
  board: Awaited<ReturnType<typeof holdBoard>>,
  command: string,
  value: string,
  context: Context,
) {
  const parsed = JSON.parse(value);
  if (
    command === "add" &&
    board.draw &&
    checkValue(NewItem, parsed) === undefined
  ) {
    return await board.draw.add({ items: [parsed] }, context);
  }
  if (
    command === "undo" &&
    board.draw &&
    checkValue(ItemId, parsed) === undefined
  ) {
    return await board.draw.erase({ items: [parsed] }, context);
  }
  if (command === "send" && checkValue(SendArgs, parsed) === undefined) {
    return await board.read.send(parsed, context);
  }
  throw new Error("Board action unavailable");
}
