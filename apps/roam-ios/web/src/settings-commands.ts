import type { createHost } from "@earendil-works/chord";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/chord/context";
import {
  PI_WORKSPACE,
  type SessionId,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import type { ForwardId } from "@earendil-works/pi-roam/v1/ports";
import type { RoamCommands } from "./events.ts";
import { browseMachineHome } from "./files.ts";
import {
  changeMachinePort,
  conversationPorts,
  readMachinePorts,
  readMachines,
} from "./machine-settings.ts";
import { pluginAction, readPluginSettings } from "./plugin-settings.ts";
import {
  providerBrowser,
  readProviderSettings,
  removeProvider,
  submitProviderKey,
  writeDefaultModel,
} from "./provider-settings.ts";
import { readSettings } from "./settings.ts";

export function settingsCommands(
  connection: () => {
    client: ReturnType<typeof createHost> | undefined;
    online: boolean;
    generation: number;
  },
  conversation: () => { session: SessionId; key: ConversationKey } | undefined,
): Pick<
  RoamCommands,
  | "pluginSettings"
  | "machineSettings"
  | "providerSettings"
  | "providerAction"
  | "providerBrowser"
  | "submitProviderKey"
  | "settings"
> {
  return {
    pluginSettings: async (command, a, b) => {
      const { client: host, online, generation } = connection();
      if (!online || !host) return null;
      try {
        const result =
          command === "list"
            ? await readPluginSettings(host, context)
            : await pluginAction(host, command, a, b, context);
        return generation === connection().generation ? result : null;
      } catch {
        return null;
      }
    },
    machineSettings: async (
      command: string,
      workspace: string,
      machine: string,
      a: string,
      b: string,
      c: string,
    ) => {
      const { client: host, online, generation } = connection();
      if (!online || !host) return null;
      const at = (workspace || PI_WORKSPACE) as WorkspaceId;
      const id = machine as MachineId;
      const active = conversation();
      try {
        if (command === "change") {
          await changeMachinePort(host, at, id, a as ForwardId, b, context);
          return generation === connection().generation;
        }
        const result =
          command === "list"
            ? await readMachines(host, context)
            : command === "ports"
              ? await readMachinePorts(host, at, id, context)
              : command === "conversation" && active
                ? await conversationPorts(
                    host,
                    active.session,
                    active.key,
                    context,
                  )
                : command === "files"
                  ? await browseMachineHome(
                      host,
                      at,
                      id,
                      a,
                      b,
                      Number(c),
                      context,
                    )
                  : null;
        return generation === connection().generation ? result : null;
      } catch {
        return null;
      }
    },
    providerSettings: async () => {
      const { client, online, generation } = connection();
      if (!online || !client) throw new Error("Connect to Roam first");
      const result = await readProviderSettings(client, context);
      if (generation !== connection().generation)
        throw new Error("Connection changed");
      return result;
    },
    providerAction: async (action, value) => {
      const { client, online } = connection();
      if (!online || !client) throw new Error("Connect to Roam first");
      if (action === "default") await writeDefaultModel(client, value, context);
      else if (action === "remove")
        await removeProvider(client, value, context);
    },
    providerBrowser: async (
      action,
      type,
      id,
      name,
      ticket,
      callback,
      origin,
    ) => {
      const { client, online } = connection();
      if (!online || !client) return null;
      try {
        return await providerBrowser(
          client,
          action,
          type,
          id,
          name,
          ticket,
          callback,
          new URL(origin).origin,
          context,
        );
      } catch {
        return null;
      }
    },
    submitProviderKey: async (type, id, key, name, api, baseUrl) => {
      const { client, online } = connection();
      if (!online || !client) return false;
      return submitProviderKey(
        client,
        type,
        id,
        key,
        name,
        api,
        baseUrl,
        context,
      );
    },
    settings: async () => {
      const { client, online, generation } = connection();
      if (!online || !client) throw new Error("Connect to Roam first");
      const result = await readSettings(client, context);
      if (generation !== connection().generation)
        throw new Error("Connection changed");
      return result;
    },
  };
}
