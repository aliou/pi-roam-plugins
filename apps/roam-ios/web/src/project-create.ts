import type { createHost } from "@earendil-works/chord";
import {
  appendedPath,
  type Context,
  checkValue,
  mayMake,
  PI_WORKSPACE,
  parentPath,
  TypedPath,
  Workspace,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project, ProjectInput } from "@earendil-works/pi-roam/v1/coding";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Files } from "@earendil-works/pi-roam/v1/files";

type Client = Pick<ReturnType<typeof createHost>, "get">;

export type ProjectFolders = {
  path: string;
  up: string | null;
  rows: { name: string; path: string }[];
};

async function projectRoot(client: Client, context: Context) {
  const root = await client.get(
    Workspace,
    { workspace: PI_WORKSPACE },
    context,
  );
  if (!root.makes || !mayMake(root.makes.value, Project)) {
    root.release();
    throw new Error("You don’t have permission to create projects.");
  }
  return root;
}

export async function projectFolders(
  client: Client,
  machine: string,
  path: string,
  context: Context,
): Promise<ProjectFolders> {
  if (
    checkValue(MachineId, machine) !== undefined ||
    (path && checkValue(TypedPath, path) !== undefined)
  ) {
    throw new Error("Choose a machine and folder.");
  }
  const root = await projectRoot(client, context);
  try {
    const files = await client.get(
      Files,
      { workspace: root.info.value.workspace, machine: machine as MachineId },
      context,
    );
    try {
      let folder: TypedPath;
      if (path) {
        folder = await files.folder({ path: path as TypedPath }, context);
      } else {
        const home = await files.home.watch(context);
        try {
          if (home.value.kind !== "found")
            throw new Error("This machine’s home folder is unavailable.");
          folder = home.value.home;
        } finally {
          await home.stop();
        }
      }
      const result = await files.complete({ folder, prefix: "" }, context);
      const up = parentPath(result.folder);
      return {
        path: result.folder,
        up: up && up !== result.folder ? up : null,
        rows: result.entries
          .flatMap((entry) => {
            if (entry.kind !== "directory") return [];
            const path =
              entry.placed ?? appendedPath(result.folder, entry.name);
            return path ? [{ name: entry.name, path }] : [];
          })
          .sort(
            (a, b) =>
              Number(a.name.startsWith(".")) - Number(b.name.startsWith(".")),
          ),
      };
    } finally {
      files.release();
    }
  } finally {
    root.release();
  }
}

export async function createProject(
  client: Client,
  name: string,
  machine: string,
  folder: string,
  context: Context,
) {
  const input = { machine, folder };
  if (!name.trim() || checkValue(ProjectInput, input) !== undefined)
    throw new Error("Enter a name and choose a folder.");
  const root = await projectRoot(client, context);
  try {
    const make = withTicks<typeof Workspace, ["make"]>(root, "make");
    if (!make) throw new Error("You don’t have permission to create projects.");
    const result = await make.makeWorkspace(
      { kind: Project.name, name: name.trim(), input },
      context,
    );
    return result.workspace;
  } finally {
    root.release();
  }
}
