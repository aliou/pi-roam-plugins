import type { createHost } from "@earendil-works/chord";
import type { Context } from "@earendil-works/chord/context";
import {
  idOf,
  ThingsList,
  type WorkspaceId,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { SessionSearch } from "@earendil-works/pi-roam/v1/search";
import { SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";

type Client = Pick<ReturnType<typeof createHost>, "get">;

export type SearchResults = {
  offline?: boolean;
  messages: {
    session: string;
    conversation: string;
    entry: number;
    title: string;
    text: string;
    time: number;
  }[];
  files: {
    path: string;
    name: string;
    folder: string;
    machine?: string;
    workspace?: string;
  }[];
  unavailable: string[];
};

export async function projectFiles(
  client: Client,
  workspace: WorkspaceId,
  query: string,
  context: Context,
) {
  const list = await client.get(
    ThingsList,
    { workspace, kind: SessionDefaultsKind.name, from: "" },
    context,
  );
  try {
    const listing = await list.list.watch(context);
    try {
      const row = listing.value.rows.findLast((item) => !item.hidden);
      if (!row) return [];
      const thing = idOf(SessionDefaultsKind, row);
      if (!thing) return [];
      const defaults = await client.get(
        SessionDefaultsKind.contract,
        { workspace, thing },
        context,
      );
      try {
        const read = withTicks<typeof SessionDefaultsKind.contract, ["read"]>(
          defaults,
          "read",
        );
        if (!read) return [];
        const watch = await read.defaults.watch(context);
        try {
          const location = watch.value.location;
          if (location?.kind !== "folder") return [];
          const { machine, folder } = location.location;
          const files = await client.get(
            Files,
            { workspace, machine },
            context,
          );
          try {
            const matches = await files.search(
              { folder, query: query.slice(0, 200) },
              context,
            );
            return matches.files
              .filter((file) => file.kind === "file")
              .slice(0, 20)
              .map(({ path }) => {
                const parts = path.split(/[/\\]/);
                const name = parts.pop() ?? path;
                const separator = folder.includes("\\") ? "\\" : "/";
                const fullPath =
                  folder.replace(/[/\\]$/, "") + separator + path;
                return {
                  path: fullPath,
                  name,
                  folder: parts.join("/") || ".",
                  machine,
                  workspace,
                };
              });
          } finally {
            files.release();
          }
        } finally {
          await watch.stop();
        }
      } finally {
        defaults.release();
      }
    } finally {
      await listing.stop();
    }
  } finally {
    list.release();
  }
}

export async function searchRoam(
  client: Client,
  workspace: WorkspaceId | undefined,
  query: string,
  context: Context,
): Promise<SearchResults> {
  const [messages, files] = await Promise.allSettled([
    client
      .get(SessionSearch, {}, context)
      .then((search) => search.search({ query, limit: 100 }, context)),
    workspace
      ? projectFiles(client, workspace, query, context)
      : Promise.resolve([]),
  ]);
  return {
    messages:
      messages.status === "fulfilled"
        ? messages.value.map((hit) => ({
            session: hit.session,
            conversation: hit.conversation,
            entry: hit.entry,
            title: hit.place.title,
            text: hit.snippet,
            time: hit.messageAt,
          }))
        : [],
    files: files.status === "fulfilled" ? files.value : [],
    unavailable: [
      messages.status === "rejected" ? "Messages" : "",
      files.status === "rejected" ? "Files" : "",
    ].filter(Boolean),
  };
}
