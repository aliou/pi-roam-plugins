import type { createHost } from "@earendil-works/chord";
import {
  ArchivedList,
  ArchivedPlace,
  type Context,
  idOf,
  isChordError,
  type KindName,
  mayMake,
  sessionOf,
  ThingsList,
  Workspace,
  type WorkspaceId,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { BoardKind } from "@earendil-works/pi-roam/v1/canvas";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { Machines } from "@earendil-works/pi-roam/v1/environments";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
import {
  type LocationChoiceInputOrNull,
  SessionDefaultsKind,
  SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";

type Client = Pick<ReturnType<typeof createHost>, "get">;
type Row = {
  id: string;
  name: string;
  icon: string;
  detail?: string;
  caption?: string;
  path?: string;
};

export type ProjectOverview = {
  state: "ready" | "archived" | "forbidden" | "unavailable" | "offline";
  canStart?: boolean;
  name?: string;
  location?: string;
  machine?: string;
  path?: string;
  documents?: Row[];
  settings?: Row[];
  archived?: Row[];
  incomplete?: boolean;
};

export async function makeSession(
  client: Client,
  workspace: WorkspaceId,
  context: Context,
  model?: ModelChoice,
  location?: LocationChoiceInputOrNull,
) {
  const place = await client.get(Workspace, { workspace }, context);
  try {
    const make = withTicks<typeof Workspace, ["make"]>(place, "make");
    if (!make?.makeWorkspace) {
      throw new Error("You can’t start a session in this place.");
    }
    const input: {
      nameFromFirstMessage: boolean;
      model?: ModelChoice;
      location?: LocationChoiceInputOrNull;
    } = {
      nameFromFirstMessage: true,
    };
    if (model) input.model = model;
    if (location !== undefined) input.location = location;
    const made = await make.makeWorkspace(
      {
        kind: SessionWorkspace.name,
        name: "New session",
        input,
      },
      context,
    );
    return sessionOf(made.workspace);
  } finally {
    place.release();
  }
}

async function thingRows(
  client: Client,
  workspace: WorkspaceId,
  kind: KindName,
  from: "" | "here",
  context: Context,
) {
  const held = await client.get(ThingsList, { workspace, kind, from }, context);
  try {
    const list = await held.list.watch(context);
    try {
      return list.value.rows.filter(
        (row) => row.available && row.letIn && !row.hidden,
      );
    } finally {
      await list.stop();
    }
  } finally {
    held.release();
  }
}

export async function archive(
  client: Client,
  workspace: WorkspaceId,
  screen: string,
  context: Context,
) {
  const held = await client.get(ArchivedList, { workspace, screen }, context);
  try {
    const list = await held.list.watch(context);
    try {
      while (list.value.moreAfter) {
        const length = list.value.rows.length;
        await held.more(context);
        if (list.value.rows.length <= length) break;
      }
      return list.value.rows;
    } finally {
      await list.stop();
    }
  } finally {
    held.release();
  }
}

async function defaults(
  client: Client,
  workspace: WorkspaceId,
  context: Context,
) {
  const rows = await thingRows(
    client,
    workspace,
    SessionDefaultsKind.name,
    "",
    context,
  );
  const row = rows.at(-1);
  const thing = row && idOf(SessionDefaultsKind, row);
  if (!thing) return;
  const held = await client.get(
    SessionDefaultsKind.contract,
    { workspace, thing },
    context,
  );
  try {
    const read = withTicks<typeof SessionDefaultsKind.contract, ["read"]>(
      held,
      "read",
    );
    if (!read) return;
    const watch = await read.defaults.watch(context);
    try {
      const location = watch.value.location;
      let folder: string | undefined;
      let machineName: string | undefined;
      if (location?.kind === "folder") {
        folder = location.location.folder;
        const { machine } = location.location;
        const machines = await client
          .get(Machines, { workspace }, context)
          .catch(() => undefined);
        const list = await machines?.machines
          .watch(context)
          .catch(() => undefined);
        try {
          machineName = list?.value.rows.find(
            (row) => row.machine === machine,
          )?.name;
        } finally {
          try {
            await list?.stop();
          } finally {
            machines?.release();
          }
        }
      }
      return {
        name: row.name,
        folder,
        machine: machineName,
        model: watch.value.model?.model,
      };
    } finally {
      await watch.stop();
    }
  } finally {
    held.release();
  }
}

export async function readProject(
  client: Client,
  workspace: WorkspaceId,
  context: Context,
): Promise<ProjectOverview> {
  const place = await client
    .get(Workspace, { workspace }, context)
    .catch(() => undefined);
  if (!place) {
    const archived = await client
      .get(ArchivedPlace, { workspace }, context)
      .catch(() => undefined);
    if (archived) {
      archived.release();
      return { state: "archived" };
    }
    return { state: "unavailable" };
  }
  try {
    const info = place.info.value;
    if (!info.present) return { state: "forbidden" };
    if (info.kind !== Project.name) return { state: "unavailable" };
    const [documents, boards, instructions, effective, archived] =
      await Promise.allSettled([
        thingRows(client, workspace, DocumentKind.name, "here", context),
        thingRows(client, workspace, BoardKind.name, "here", context),
        thingRows(client, workspace, InstructionsKind.name, "", context),
        defaults(client, workspace, context),
        archive(client, workspace, "iphone-project", context),
      ]);
    const incomplete = [
      documents,
      boards,
      instructions,
      effective,
      archived,
    ].some(
      (result) =>
        result.status === "rejected" &&
        !isChordError(result.reason, "unavailable"),
    );
    const settings: Row[] = [];
    const resolved =
      effective.status === "fulfilled" ? effective.value : undefined;
    const projectPath = `/at/w/${encodeURIComponent(workspace)}`;
    const settingsPath = `${projectPath}/settings`;
    if (resolved)
      settings.push({
        id: "defaults",
        name: resolved.name,
        icon: "slider.horizontal.3",
        detail: resolved.model,
        path: settingsPath,
      });
    if (instructions.status === "fulfilled" && instructions.value.length) {
      settings.push({
        id: "instructions",
        name: "Instructions",
        icon: "book",
        detail: String(instructions.value.length),
        path: settingsPath,
      });
    }
    const items = (
      result: typeof documents,
      caption: string,
      icon: string,
    ): Row[] =>
      result.status === "fulfilled"
        ? result.value.map((row) => ({
            id: row.thing,
            name: row.name,
            caption,
            icon,
            path: `${projectPath}/t/${encodeURIComponent(row.thing)}`,
          }))
        : [];
    return {
      state: "ready",
      name: info.name,
      canStart:
        place.makes !== undefined &&
        mayMake(place.makes.value, SessionWorkspace),
      location: resolved?.folder,
      machine: resolved?.machine,
      path: projectPath,
      documents: [
        ...items(documents, "Document", "doc.text"),
        ...items(boards, "Board", "square.grid.2x2"),
      ],
      settings,
      archived:
        archived.status === "fulfilled"
          ? archived.value
              .filter(
                (row) =>
                  row.kind === SessionWorkspace.name &&
                  row.parent === workspace,
              )
              .map((row) => ({
                id: row.workspace,
                name: row.name,
                icon: "archivebox",
              }))
          : undefined,
      incomplete,
    };
  } finally {
    place.release();
  }
}
