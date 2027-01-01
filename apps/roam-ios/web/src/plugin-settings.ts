import type { createHost } from "@earendil-works/chord";
import {
  type Context,
  type PluginPath,
  type PluginSourceKey,
  shownVersion,
  until,
} from "@earendil-works/pi-roam/v1";
import {
  ControlPlugins,
  outcomeUnsettled,
  recordFailed,
} from "@earendil-works/pi-roam/v1/control";
import { homePath } from "@earendil-works/pi-roam/v1/web";
import { PluginsApp } from "@earendil-works/pi-roam/v1/web/chrome";

type Client = Pick<ReturnType<typeof createHost>, "get">;

export const pluginsPath = homePath([], PluginsApp);

export async function readPluginSettings(client: Client, context: Context) {
  const ref = await client.get(ControlPlugins, {}, context);
  try {
    const plugins = await ref.plugins.watch(context);
    try {
      while (plugins.value.moreAfter) {
        const length = plugins.value.rows.length;
        await ref.more(context);
        await until(
          ref.plugins,
          (value) => value.rows.length > length || !value.moreAfter,
          context,
        );
      }
      const sources = await ref.sources.watch(context);
      try {
        const pending = await ref.toApply.watch(context);
        try {
          const updates = sources.value.rows.flatMap((source) => {
            const result = source.update?.result;
            return result?.kind === "available"
              ? [
                  {
                    key: source.source,
                    plugins: source.plugins,
                    version: shownVersion(result.to),
                  },
                ]
              : [];
          });
          const rows = plugins.value.rows.map((row) => {
            const update = updates.find(
              ({ plugins }) =>
                row.manifest && plugins.includes(row.manifest.name),
            );
            return {
              id: JSON.stringify([row.plugin, row.root]),
              plugin: row.plugin,
              root: row.root,
              name: row.manifest?.title || row.manifest?.name || row.plugin,
              manifestName: row.manifest?.name ?? "",
              description: row.manifest?.description ?? "",
              version: row.manifest?.version ?? "",
              builtIn: row.origin === "earendil",
              on:
                row.switch && row.switch.kind !== "required"
                  ? row.switch.on
                  : null,
              canSwitch: row.switch?.kind === "free" && !row.rootRequired,
              state: row.state.kind,
              update: update?.version,
              source: update?.key,
            };
          });
          return {
            rows,
            updates: updates.length,
            pending: pending.value,
            path: pluginsPath,
            canManage: true,
          };
        } finally {
          await pending.stop();
        }
      } finally {
        await sources.stop();
      }
    } finally {
      await plugins.stop();
    }
  } finally {
    ref.release();
  }
}

export async function pluginAction(
  client: Client,
  command: string,
  a: string,
  b: string,
  context: Context,
) {
  const ref = await client.get(ControlPlugins, {}, context);
  try {
    if (command === "switch") {
      const result = await ref.switch(
        { plugins: [a], on: b === "on", others: "ask" },
        context,
      );
      return result.kind;
    }
    if (command === "impact") {
      const details = await ref.details(
        { plugin: a as PluginPath, root: b },
        context,
      );
      return details.neededBy;
    }
    if (command === "changes") {
      const changes = await ref.changes({}, context);
      return changes.map((item) =>
        item.kind === "repository"
          ? item.repository
          : item.kind === "named"
            ? item.name
            : (item.name ?? item.plugin),
      );
    }
    if (command === "apply") {
      const result = await ref.apply({}, context);
      const record = await until(
        ref.lastApply,
        (item) => item !== null && item.seq >= result.seq,
        context,
      );
      return record && !recordFailed(record);
    }
    if (command === "update") {
      if (!a) return false;
      const result = await ref.update(
        { source: a as PluginSourceKey },
        context,
      );
      return (
        result.kind === "changed" &&
        result.rollout.kind !== "owed" &&
        result.sources.every(({ outcome }) => !outcomeUnsettled(outcome))
      );
    }
    return null;
  } finally {
    ref.release();
  }
}
