import type { createHost } from "@earendil-works/chord";
import {
  type Context,
  callerKeyOf,
  checkValue,
  idOf,
  Me,
  obj,
  type SessionId,
  type Static,
  str,
  ThingsList,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { Machines } from "@earendil-works/pi-roam/v1/environments";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import {
  type ChangedFile,
  CommentBody,
  CommentId,
  NewAnchor,
  Vcs,
} from "@earendil-works/pi-roam/v1/vcs";
import { changesReader } from "./changes.ts";

type Client = Pick<ReturnType<typeof createHost>, "get">;

const Create = obj({ anchor: NewAnchor, body: CommentBody });
const Edit = obj({ comment: CommentId, body: CommentBody });
const Remove = obj({ comment: CommentId });
const Send = obj({ requestId: str({ min: 1, max: 100 }) });

function parse<
  S extends typeof Create | typeof Edit | typeof Remove | typeof Send,
>(schema: S, text: string): Static<S> {
  const value = JSON.parse(text);
  if (checkValue(schema, value) !== undefined)
    throw new Error("Invalid review comment");
  return value;
}

export async function conversationLocation(
  client: Client,
  session: SessionId,
  key: ConversationKey,
  context: Context,
) {
  const list = await client.get(
    ThingsList,
    { workspace: session, kind: AgentKind.name, from: "here" },
    context,
  );
  try {
    const rows = await list.list.watch(context);
    try {
      const row = rows.value.rows.find(
        ({ available, letIn }) => available && letIn,
      );
      const thing = row && idOf(AgentKind, row);
      if (!thing) throw new Error("Session agent is unavailable");
      const agent = await client.get(
        AgentKind.contract,
        { workspace: session, thing },
        context,
      );
      try {
        const read = withTicks<typeof AgentKind.contract, ["read"]>(
          agent,
          "read",
        );
        if (!read) throw new Error("Session location is unavailable");
        const settings = await read.settings.watch(context);
        try {
          const chosen = (conversation: ConversationKey) =>
            settings.value.rows.find((row) => row.conversation === conversation)
              ?.location;
          const own = chosen(key);
          if (own !== undefined) return own;
          const main = await read.main.watch(context);
          try {
            const inherited =
              main.value === null ? undefined : chosen(main.value);
            if (inherited !== undefined) return inherited;
          } finally {
            await main.stop();
          }
          const place = await read.location.watch(context);
          try {
            return place.value;
          } finally {
            await place.stop();
          }
        } finally {
          await settings.stop();
        }
      } finally {
        agent.release();
      }
    } finally {
      await rows.stop();
    }
  } finally {
    list.release();
  }
}

export function changesBridge(
  client: Client,
  session: SessionId,
  key: ConversationKey,
  context: Context,
) {
  const reader = changesReader(client, session, context);
  let snapshot: Awaited<ReturnType<typeof reader.read>> | undefined;
  const expanded = new Map<string, ChangedFile>();
  let at: Awaited<ReturnType<typeof conversationLocation>>;
  let working: Awaited<ReturnType<typeof reader.read>> | undefined;
  let generation = 0;
  async function identity() {
    const self = await client.get(Me, {}, context);
    try {
      const me = self.me.value;
      return me?.kind === "person"
        ? callerKeyOf({ kind: "person", person: me.person })
        : "";
    } finally {
      self.release();
    }
  }

  async function comments(command: string, value: string) {
    const review = await client.get(Vcs, { session }, context);
    try {
      switch (command) {
        case "comment": {
          if (!at || !snapshot || !("range" in snapshot) || !snapshot.range)
            throw new Error("Review range unavailable");
          const { anchor, body } = parse(Create, value);
          await review.comment(
            { at, body, anchor: { ...anchor, range: snapshot.range } },
            context,
          );
          break;
        }
        case "edit":
          await review.edit(parse(Edit, value), context);
          break;
        case "remove":
          await review.remove(parse(Remove, value), context);
          break;
        case "send":
          await review.send(parse(Send, value), context);
          break;
      }
      const own = await identity();
      const rows = await review.list({}, context);
      return {
        kind: "comments",
        comments: rows.map((row) => ({
          ...row,
          mine: callerKeyOf(row.author) === own,
        })),
      };
    } finally {
      review.release();
    }
  }

  return async (command: string, value: string) => {
    if (command === "cached") return working ?? { kind: "empty" };
    if (command === "summary" || command === "summary-if-awake") {
      try {
        const place = await conversationLocation(client, session, key, context);
        if (place && command === "summary-if-awake") {
          const machines = await client.get(
            Machines,
            { workspace: session },
            context,
          );
          try {
            const watch = await machines.machines.watch(context);
            try {
              const row = watch.value.rows.find(
                ({ machine }) => machine === place.machine,
              );
              if (!row || row.status === "unavailable") return { kind: "away" };
            } finally {
              await watch.stop();
            }
          } finally {
            machines.release();
          }
        }
        const result = await reader.read(place, "working");
        if (result.kind === "ready" || result.kind === "empty")
          working = result;
        return result;
      } catch {
        return { kind: "failed" };
      }
    }
    if (["comments", "comment", "edit", "remove", "send"].includes(command)) {
      try {
        return await comments(command, value);
      } catch {
        return { kind: "failed" };
      }
    }
    if (command === "patch" || command === "folder") {
      if (!snapshot || !("range" in snapshot) || !snapshot.range || !at)
        return { kind: "failed" };
      if (command === "folder") {
        const current = generation;
        const children = await reader.folder(at, snapshot.range, value);
        if (current !== generation) return { kind: "failed" };
        if ("kind" in children) return children;
        for (const file of children.files) expanded.set(file.path, file);
        return { kind: "ready", ...children };
      }
      const file =
        expanded.get(value) ??
        snapshot.files.find(({ path }) => path === value);
      return file ? reader.patch(at, snapshot.range, file) : { kind: "failed" };
    }
    const request = ++generation;
    try {
      const place = await conversationLocation(client, session, key, context);
      const result = await reader.read(
        place,
        value === "branch" ? "branch" : "working",
      );
      if (request === generation) {
        at = place;
        snapshot = result;
        expanded.clear();
        if (
          value !== "branch" &&
          (result.kind === "ready" || result.kind === "empty")
        )
          working = result;
      }
      return { ...result, machine: place?.machine };
    } catch {
      return { kind: "failed" };
    }
  };
}
