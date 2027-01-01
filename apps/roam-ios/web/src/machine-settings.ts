import type { createHost } from "@earendil-works/chord";
import {
  type Context,
  idOf,
  Me,
  PI_WORKSPACE,
  type SessionId,
  ThingsList,
  Workspace,
  type WorkspaceId,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import {
  type MachineId,
  Machines,
} from "@earendil-works/pi-roam/v1/environments";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
  type ForwardId,
  ForwardsOn,
  PortsKind,
} from "@earendil-works/pi-roam/v1/ports";
import { conversationLocation } from "./changes-bridge.ts";

type Client = Pick<ReturnType<typeof createHost>, "get">;

export async function machineWorkspace(
  client: Client,
  workspace: string,
  context: Context,
): Promise<WorkspaceId> {
  if (workspace && workspace !== PI_WORKSPACE) return workspace as WorkspaceId;
  const pi = await client.get(Workspace, { workspace: PI_WORKSPACE }, context);
  try {
    return pi.info.value.workspace;
  } finally {
    pi.release();
  }
}

export async function readMachines(
  client: Client,
  context: Context,
  workspace = PI_WORKSPACE as WorkspaceId,
) {
  const at = await machineWorkspace(client, workspace, context);
  const ref = await client.get(Machines, { workspace: at }, context);
  try {
    const watch = await ref.machines.watch(context);
    try {
      return [...watch.value.rows];
    } finally {
      await watch.stop();
    }
  } finally {
    ref.release();
  }
}

async function portsThing(
  client: Client,
  workspace: WorkspaceId,
  context: Context,
) {
  const list = await client.get(
    ThingsList,
    { workspace: PI_WORKSPACE, kind: PortsKind.name, from: "here" },
    context,
  );
  try {
    const watch = await list.list.watch(context);
    try {
      const row = watch.value.rows.find(
        ({ available, letIn, hidden }) => available && letIn && !hidden,
      );
      const thing = row && idOf(PortsKind, row);
      if (!thing) throw new Error("Port forwards unavailable");
      return {
        thing,
        ref: await client.get(
          PortsKind.contract,
          { workspace, thing },
          context,
        ),
      };
    } finally {
      await watch.stop();
    }
  } finally {
    list.release();
  }
}

export async function readMachinePorts(
  client: Client,
  workspace: WorkspaceId,
  machine: MachineId,
  context: Context,
) {
  const at = await machineWorkspace(client, workspace, context);
  const tools = await portsThing(client, at, context);
  try {
    return await readForwards(client, at, machine, tools, context);
  } finally {
    tools.ref.release();
  }
}

async function readForwards(
  client: Client,
  workspace: WorkspaceId,
  machine: MachineId,
  tools: Awaited<ReturnType<typeof portsThing>>,
  context: Context,
) {
  const ref = await client.get(
    ForwardsOn,
    { workspace, machine, forwards: tools.thing },
    context,
  );
  try {
    const status = await ref.status.watch(context);
    try {
      const forwards = await ref.forwards.watch(context);
      try {
        const me = await client.get(Me, {}, context);
        try {
          const person = me.me.value;
          const current = status.value;
          const rows = [...forwards.value.rows];
          const noRelay =
            current.kind === "unavailable" &&
            current.problem.message.namespace === "pi.radius" &&
            ["forwardsSignedOut", "forwardsRemoteOff"].includes(
              current.problem.message.key,
            );
          return {
            status: noRelay && rows.length === 0 ? "none" : current.kind,
            canManage:
              status.value.kind === "ready" &&
              person.kind === "person" &&
              person.owner &&
              !!withTicks<typeof PortsKind.contract, ["manage"]>(
                tools.ref,
                "manage",
              ),
            ports: rows,
          };
        } finally {
          me.release();
        }
      } finally {
        await forwards.stop();
      }
    } finally {
      await status.stop();
    }
  } finally {
    ref.release();
  }
}

export async function changeMachinePort(
  client: Client,
  workspace: WorkspaceId,
  machine: MachineId,
  forward: ForwardId,
  action: string,
  context: Context,
) {
  const at = await machineWorkspace(client, workspace, context);
  const { ref } = await portsThing(client, at, context);
  try {
    const manage = withTicks<typeof PortsKind.contract, ["manage"]>(
      ref,
      "manage",
    );
    if (!manage) throw new Error("Port changes are unavailable");
    if (action === "close") await manage.close({ machine, forward }, context);
    else if (action === "public" || action === "private")
      await manage.setPublic(
        { machine, forward, public: action === "public" },
        context,
      );
    else throw new Error("Unknown port action");
  } finally {
    ref.release();
  }
}

export async function conversationPorts(
  client: Client,
  session: SessionId,
  key: ConversationKey,
  context: Context,
) {
  const location = await conversationLocation(client, session, key, context);
  if (!location) return null;
  const snapshot = await readMachinePorts(
    client,
    session,
    location.machine,
    context,
  );
  const count = snapshot.ports.filter(
    ({ opened }) =>
      opened?.kind === "agent" &&
      opened.session === session &&
      opened.conversation === key,
  ).length;
  if (!count) return null;
  const machines = await readMachines(client, context, session);
  const machine = machines.find(({ machine }) => machine === location.machine);
  return machine ? { count, machine, workspace: session } : null;
}
