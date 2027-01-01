import type { createHost } from "@earendil-works/chord";
import {
  appendedPath,
  type Context,
  checkValue,
  obj,
  parentPath,
  type SessionId,
  type Static,
  TypedPath,
  until,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { MachineId, Machines } from "@earendil-works/pi-roam/v1/environments";
import { Files, FolderListing } from "@earendil-works/pi-roam/v1/files";
import {
  type ConversationKey,
  inputMentions,
} from "@earendil-works/pi-roam/v1/harness";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/web";
import createDOMPurify from "dompurify";
import { marked } from "marked";
import type { Changes } from "./changes.ts";
import { conversationLocation } from "./changes-bridge.ts";
import { machineWorkspace } from "./machine-settings.ts";

type Client = Pick<ReturnType<typeof createHost>, "get">;
const FileSubject = obj({ machine: MachineId, path: TypedPath });

export function fileMarkdown(text: string) {
  return createDOMPurify(window).sanitize(
    marked.parse(text, { async: false, gfm: true }),
    {
      FORBID_TAGS: ["style", "form", "img", "video", "audio"],
    },
  );
}

export function fileSubject(
  type: string,
  value: unknown,
): Static<typeof FileSubject> | undefined {
  if (type !== "pi.files.file" || checkValue(FileSubject, value) !== undefined)
    return undefined;
  return value as Static<typeof FileSubject>;
}

function nameOf(path: string) {
  return path.split(/[/\\]/).filter(Boolean).at(-1) ?? path;
}

function pathOf(path: string): TypedPath {
  if (checkValue(TypedPath, path) !== undefined)
    throw new Error("Invalid file path");
  return path as TypedPath;
}

function steps(root: string, path: string) {
  const result = [];
  let step = path;
  while (step !== root) {
    result.push({ path: step, name: nameOf(step) });
    const parent = parentPath(step);
    if (!parent || parent === step)
      throw new Error("Folder is outside this session's place");
    step = parent;
  }
  return [{ path: root, name: nameOf(root) }, ...result.reverse()];
}

async function folderRows(
  client: Client,
  workspace: WorkspaceId,
  machine: MachineId,
  path: TypedPath,
  pages: number,
  context: Context,
  hidden = false,
) {
  const listing = await client.get(
    FolderListing,
    {
      workspace,
      machine,
      path,
      folders: false,
      hidden,
      screen: "iphone-files",
    },
    context,
  );
  try {
    const entries = await listing.entries.watch(context);
    try {
      const state = await until(
        listing.status,
        (value) => value !== undefined && value.kind !== "reading",
        context,
      );
      if (state?.kind !== "read")
        return { rows: [], more: false, missing: true };
      for (let page = 1; page < pages && entries.value.moreAfter; page += 1) {
        const before = entries.value.rows.length;
        await listing.more({}, context);
        await until(
          listing.entries,
          (value) => value.rows.length > before || !value.moreAfter,
          context,
        );
      }
      const value = await until(
        listing.entries,
        (value) => value.rows.length >= Math.min(state.count, 200),
        context,
      );
      return { rows: [...value.rows], more: value.moreAfter, missing: false };
    } finally {
      await entries.stop();
    }
  } finally {
    listing.release();
  }
}

export async function browseFiles(
  client: Client,
  session: SessionId,
  key: ConversationKey,
  path: string,
  query: string,
  pages: number,
  cached: Changes,
  entries: readonly EntryRecord[],
  context: Context,
) {
  const at = await conversationLocation(client, session, key, context);
  if (!at) return { kind: "no-folder" };
  const files = await client.get(
    Files,
    { workspace: session, machine: at.machine },
    context,
  );
  try {
    const root = await files.folder({ path: at.folder }, context);
    const folder = path
      ? await files.folder({ path: pathOf(path) }, context)
      : root;
    const crumbs = steps(root, folder);
    const changed = new Map(
      "stack" in cached
        ? cached.files.map((file) => [
            appendedPath(cached.stack.root, file.path),
            { additions: file.additions, deletions: file.deletions },
          ])
        : [],
    );
    const machines = await client.get(
      Machines,
      { workspace: session },
      context,
    );
    const list = await machines.machines.watch(context);
    const machineName =
      list.value.rows.find(({ machine }) => machine === at.machine)?.name ?? "";
    await list.stop();
    machines.release();
    const row = (file: {
      path: string;
      name: string;
      kind: string;
      size?: number;
    }) => ({
      ...file,
      ...changed.get(file.path),
      machine: at.machine,
      workspace: session,
    });
    if (query.trim()) {
      const found = await files.search(
        { folder: root, query: query.trim().slice(0, 200) },
        context,
      );
      return {
        kind: "folder",
        crumbs,
        machineName,
        rows: found.files.flatMap(({ path, kind }) => {
          const full = appendedPath(root, path);
          return full ? [row({ path: full, name: nameOf(path), kind })] : [];
        }),
        more: false,
        partial: found.partial,
        added: [],
      };
    }
    const listing = await folderRows(
      client,
      session,
      at.machine,
      folder,
      pages,
      context,
    );
    if (listing.missing) return { kind: "failed" };
    const added = new Map<
      string,
      { path: string; name: string; kind: string }
    >();
    for (const entry of entries) {
      for (const mention of inputMentions(entry)) {
        const subject = fileSubject(mention.type, mention.subject);
        if (!subject || subject.machine !== at.machine) continue;
        const parts = subject.path.split(/[/\\]/);
        if (
          parts.at(-2) !== session ||
          parts.at(-3) !== "uploads" ||
          !["Pi", "pi"].includes(parts.at(-4) ?? "")
        )
          continue;
        added.set(subject.path, {
          path: subject.path,
          name: nameOf(subject.path).replace(/^[\da-f]{8}-/, ""),
          kind: "file",
        });
      }
    }
    return {
      kind: "folder",
      crumbs,
      machineName,
      rows: listing.rows.map(row),
      added: [...added.values()].map(row),
      more: listing.more,
      partial: false,
    };
  } finally {
    files.release();
  }
}

export async function browseMachineHome(
  client: Client,
  place: WorkspaceId,
  machine: MachineId,
  path: string,
  query: string,
  pages: number,
  context: Context,
) {
  const workspace = await machineWorkspace(client, place, context);
  const files = await client.get(Files, { workspace, machine }, context);
  try {
    const home = await files.home.watch(context);
    try {
      if (home.value.kind !== "found") return { kind: "no-folder" };
      const root = home.value.home;
      const folder = path
        ? await files.folder({ path: pathOf(path) }, context)
        : root;
      const crumbs = steps(root, folder);
      const row = (file: {
        path: string;
        name: string;
        kind: string;
        size?: number;
      }) => ({ ...file, machine, workspace });
      if (query.trim()) {
        const found = await files.search(
          { folder: root, query: query.trim().slice(0, 200) },
          context,
        );
        return {
          kind: "folder",
          crumbs,
          rows: found.files.flatMap(({ path, kind }) => {
            const full = appendedPath(root, path);
            return full ? [row({ path: full, name: nameOf(path), kind })] : [];
          }),
          partial: found.partial,
        };
      }
      const listing = await folderRows(
        client,
        workspace,
        machine,
        folder,
        pages,
        context,
      );
      if (listing.missing) return { kind: "failed" };
      const withHidden = listing.more
        ? null
        : await folderRows(
            client,
            workspace,
            machine,
            folder,
            pages,
            context,
            true,
          );
      const visiblePaths = new Set(listing.rows.map(({ path }) => path));
      const hidden =
        withHidden?.rows.filter(({ path }) => !visiblePaths.has(path)) ?? [];
      return {
        kind: "folder",
        crumbs,
        rows: [
          ...listing.rows.map(row),
          ...hidden.map((file) => ({ ...row(file), hidden: true })),
        ],
        more: listing.more || withHidden?.more === true,
      };
    } finally {
      await home.stop();
    }
  } finally {
    files.release();
  }
}

export async function openFile(
  client: Client,
  workspace: WorkspaceId,
  machine: string,
  path: string,
  download: boolean,
  context: Context,
) {
  if (checkValue(MachineId, machine) !== undefined) return { kind: "failed" };
  const files = await client.get(
    Files,
    { workspace, machine: machine as MachineId },
    context,
  );
  try {
    const target = pathOf(path);
    if (download) {
      const response = await files.download({ path: target }, context);
      return { kind: "download", ...response };
    }
    const info = await files.info({ path: target }, context);
    if (info.kind !== "file") return { kind: "failed" };
    const content = await files.read({ path: target }, context);
    return { ...content, name: info.name };
  } finally {
    files.release();
  }
}
