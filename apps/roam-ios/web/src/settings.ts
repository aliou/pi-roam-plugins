import type { createHost } from "@earendil-works/chord";
import {
  type Context,
  Me,
  PI_WORKSPACE,
  Workspace,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { archive } from "./project-overview.ts";

type Client = Pick<ReturnType<typeof createHost>, "get">;

export const DETAIL_KEY = "pi.transcript.detail";

export async function readDefaultDetail(client: Client, context: Context) {
  const preference = await client.get(
    MyPreferences,
    { key: DETAIL_KEY },
    context,
  );
  try {
    const current = await preference.current.watch(context);
    const value = current.value.value;
    await current.stop();
    return typeof value === "number" && [1, 2, 3, 4].includes(value)
      ? value
      : 2;
  } finally {
    preference.release();
  }
}

export async function writeDefaultDetail(
  client: Client,
  value: number,
  context: Context,
) {
  const preference = await client.get(
    MyPreferences,
    { key: DETAIL_KEY },
    context,
  );
  try {
    const current = await preference.current.watch(context);
    const version = current.value.version;
    await current.stop();
    if (!version || ![1, 2, 3, 4].includes(value))
      throw new Error("Detail preference unavailable");
    await preference.set({ version, value }, context);
  } finally {
    preference.release();
  }
}

export async function readSettings(client: Client, context: Context) {
  const me = await client.get(Me, {}, context);
  try {
    const pi = await client.get(
      Workspace,
      { workspace: PI_WORKSPACE },
      context,
    );
    try {
      const person = me.me.value;
      return {
        account:
          person.kind === "person"
            ? { name: person.name, owner: person.owner }
            : null,
        path: `/at/w/${encodeURIComponent(pi.info.value.workspace)}/settings`,
        archive: await readArchive(client, context),
      };
    } finally {
      pi.release();
    }
  } finally {
    me.release();
  }
}

async function readArchive(client: Client, context: Context) {
  const rows = await archive(client, PI_WORKSPACE, "iphone-settings", context);
  const permissions = new Map<string, Promise<boolean>>();
  return Promise.all(
    rows
      .filter((row) => row.kind === SessionWorkspace.name)
      .map(async (row) => {
        let permission = permissions.get(row.parent);
        if (!permission) {
          permission = client
            .get(Workspace, { workspace: row.parent }, context)
            .then(
              (parent) => {
                try {
                  return !!withTicks<typeof Workspace, ["move"]>(
                    parent,
                    "move",
                  );
                } finally {
                  parent.release();
                }
              },
              () => false,
            );
          permissions.set(row.parent, permission);
        }
        return {
          id: row.workspace,
          name: row.name,
          canRestore: await permission,
        };
      }),
  );
}
