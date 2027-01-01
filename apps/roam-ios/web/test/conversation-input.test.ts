import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as context,
  PI_WORKSPACE,
  until,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { inputMentions } from "@earendil-works/pi-roam/v1/harness";
import { mentionPart } from "@earendil-works/pi-roam/v1/mentions";
import {
  AgentConversation,
  ROOT_MAIN,
  SessionMention,
} from "@earendil-works/pi-roam/v1/sessions";
import {
  builtInPlugin,
  owner,
  TEST_MODEL_PROVIDER,
  testHarness,
  testServer,
  within,
} from "@earendil-works/pi-roam/v1/testing";
import type {
  ConversationView,
  EntryRecord,
} from "@earendil-works/pi-roam/v1/web";
import { fauxAssistantMessage } from "@earendil-works/pi-roam/v1/worker";
import {
  queuedMessages,
  sendInput,
  takeQueueItem,
  watchReturned,
} from "../src/conversation-input.ts";
import { makeSession } from "../src/project-overview.ts";
import { messagesOf } from "../src/transcript.ts";

const workerPlugin = fileURLToPath(
  new URL("./fixtures/conversation-worker/", import.meta.url),
);

it("stores structured session and file mentions sent through the composer bridge", async () => {
  const server = await testServer(
    { plugins: [TEST_MODEL_PROVIDER, workerPlugin], bases: "installed" },
    context,
  );
  try {
    const worker = await testHarness(
      server,
      {
        plugins: [
          workerPlugin,
          builtInPlugin("mentions"),
          builtInPlugin("files"),
        ],
      },
      context,
    );
    try {
      const person = await owner(server, context);
      const client = await server.client(person, context);
      const related = await makeSession(client, PI_WORKSPACE, context).finally(
        () => client.close(context),
      );
      await worker.host.root(
        async (ctx) => {
          const feed = withTicks(
            await ctx.get(AgentConversation, {
              session: worker.session,
              conversation: ROOT_MAIN,
            }),
            "read",
            "send",
          );
          assert.ok(feed);
          const mention = mentionPart(
            SessionMention,
            { session: related },
            "Related session",
          );
          const file = {
            kind: "mention",
            type: "pi.files.file",
            subject: {
              machine: "example-machine",
              path: "/workspace/session.ts",
            },
            label: "session.ts",
          };
          worker.respond([fauxAssistantMessage("Done")]);
          const first = "Compare ";
          const middle = " with ";
          const last = " please";
          const sessionLabel = `@${mention.label}`;
          const fileLabel = `@${file.label}`;
          const text = first + sessionLabel + middle + fileLabel + last;
          const firstEnd = first.length + sessionLabel.length;
          const secondStart = firstEnd + middle.length;
          await sendInput(
            feed,
            text,
            "steer",
            ctx,
            JSON.stringify([
              { ...mention, at: first.length, end: firstEnd },
              { ...file, at: secondStart, end: secondStart + fileLabel.length },
            ]),
          );
          await until(
            feed.view,
            (view) =>
              (view as ConversationView | null)?.entries.some((entry) =>
                inputMentions(entry).some(({ type }) => type === mention.type),
              ) ?? false,
            within("stored mention", ctx),
          );
          const entries = await feed.entries(
            { limit: 20, order: "descending" },
            ctx,
          );
          const saved = (entries.items as readonly EntryRecord[]).flatMap(
            (entry) => inputMentions(entry),
          );
          for (const part of [mention, file]) {
            const stored = saved.find(({ type }) => type === part.type);
            assert.deepEqual(stored?.subject, part.subject);
            assert.equal(stored?.label, part.label);
          }
          const rendered = messagesOf(
            entries.items as readonly EntryRecord[],
          ).find(({ mentions }) => mentions?.length);
          assert.ok(rendered);
          assert.equal(rendered.text, text);
          assert.deepEqual(
            rendered.mentions?.map(({ session }) => session),
            [related, undefined],
          );
          assert.deepEqual(
            rendered.mentions?.map(({ at, end }) =>
              rendered.text.slice(at, end),
            ),
            [`@${mention.label}`, `@${file.label}`],
          );
        },
        context,
        { principal: person },
      );
    } finally {
      await worker.close(context);
    }
  } finally {
    await server.close(context);
  }
});

it("steers and queues on a running Roam conversation, withdraws once, and takes back a stopped input", async () => {
  const server = await testServer(
    { plugins: [TEST_MODEL_PROVIDER, workerPlugin], bases: "installed" },
    context,
  );
  try {
    const worker = await testHarness(
      server,
      { plugins: [workerPlugin, builtInPlugin("mentions")] },
      context,
    );
    const started = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    try {
      const person = await owner(server, context);
      worker.respond([
        async () => {
          started.resolve();
          await gate.promise;
          return fauxAssistantMessage("Stopped");
        },
      ]);
      await worker.host.root(
        async (ctx) => {
          const feed = withTicks(
            await ctx.get(AgentConversation, {
              session: worker.session,
              conversation: ROOT_MAIN,
            }),
            "read",
            "send",
            "stop",
          );
          assert.ok(feed, "the owner can read, send and stop");
          const messages = (value: unknown) =>
            queuedMessages(value as ConversationView | null, person.person);
          const wait = (count: number) =>
            until(
              feed.view,
              (value) => messages(value).length === count,
              within(`${count} pending messages`, ctx),
            );
          const returned = await watchReturned(feed, ctx);
          try {
            await sendInput(feed, "Start the run", "steer", ctx);
            await started.promise;
            await sendInput(feed, "Change course", "steer", ctx);
            const mention = mentionPart(
              SessionMention,
              { session: worker.session },
              "Related session",
            );
            await sendInput(
              feed,
              "@Related session After the run",
              "followUp",
              ctx,
              JSON.stringify([
                { ...mention, at: 0, end: mention.label.length + 1 },
              ]),
            );
            const value = await wait(2);
            assert.match(
              JSON.stringify((value as ConversationView).docs["pi.inbox"]),
              /"mode":"steer"/,
            );
            assert.match(
              JSON.stringify((value as ConversationView).docs["pi.inbox"]),
              /"mode":"followUp"/,
            );
            const items = messages(value);
            assert.deepEqual(
              items.map((item) => item.text),
              ["Change course", "@Related session After the run"],
            );
            const followUp = items[1];
            assert.ok(followUp);
            assert.equal(followUp.canEdit, true);
            assert.equal(followUp.draftText, "@Related session After the run");
            assert.deepEqual(followUp.mentions, [
              { ...mention, at: 0, end: mention.label.length + 1 },
            ]);
            const withdrawn = await takeQueueItem(
              feed,
              followUp.item,
              "queued",
              ctx,
            );
            assert.equal(withdrawn, true);
            await wait(1);
            const gone = await takeQueueItem(
              feed,
              followUp.item,
              "queued",
              ctx,
            );
            assert.equal(gone, false);

            const stopped = feed.abort(ctx);
            await wait(0);
            gate.resolve();
            await stopped;
            const back = await until(
              feed.returned,
              (items) => items.length === 1,
              within("returned input", ctx),
            );
            assert.equal(back[0]?.said, "Change course");
            const item = back[0]?.item;
            assert.ok(item);
            const taken = await takeQueueItem(feed, item, "returned", ctx);
            assert.equal(taken, true);
            const alreadyTaken = await takeQueueItem(
              feed,
              item,
              "returned",
              ctx,
            );
            assert.equal(alreadyTaken, false);
          } finally {
            await returned.stop();
          }
        },
        context,
        { principal: person },
      );
    } finally {
      gate.resolve();
      await worker.close(context);
    }
  } finally {
    await server.close(context);
  }
});
