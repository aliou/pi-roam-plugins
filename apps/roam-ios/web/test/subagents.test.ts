import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
  type ConversationKey,
  conversationId,
} from "@earendil-works/pi-roam/v1/harness";
import {
  owner,
  TEST_MODEL_PROVIDER,
  testHarness,
  testServer,
} from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage,
  fauxToolCall,
} from "@earendil-works/pi-roam/v1/worker";
import { type Helper, watchSubagents } from "../src/subagents.ts";
import { conversationFailure } from "../src/transcript.ts";

const plugin = fileURLToPath(
  new URL(
    "../../node_modules/@earendil-works/pi-roam/plugins/subagents/",
    import.meta.url,
  ),
);

async function beforeTimeout<T>(value: Promise<T>, stage: string) {
  return Promise.race([
    value,
    setTimeout(8000, undefined, { ref: false }).then(() => {
      throw new Error(stage);
    }),
  ]);
}

it("follows a real helper from registration to its answer and stops its next run", {
  timeout: 20_000,
}, async () => {
  const server = await testServer(
    { bases: "installed", plugins: [TEST_MODEL_PROVIDER] },
    context,
  );
  try {
    const worker = await testHarness(
      server,
      { settings: "agent thing", plugins: [plugin] },
      context,
    );
    try {
      const person = await owner(server, context);
      const client = await server.client(person, context);
      try {
        const found = Promise.withResolvers<Helper>();
        const shelf = watchSubagents(
          client,
          worker.session,
          false,
          "",
          context,
          (rows) => {
            const reviewer = rows.find(({ name }) => name === "reviewer");
            if (reviewer) found.resolve(reviewer);
          },
          () => {},
          found.reject,
        );
        try {
          let spawned = false;
          worker.respond(
            Array.from({ length: 10 }, () => (request) => {
              const last = request.messages.at(-1);
              const parts = last?.content;
              const text =
                typeof parts === "string"
                  ? parts
                  : (parts
                      ?.flatMap((part) =>
                        part.type === "text" ? [part.text] : [],
                      )
                      .join(" ") ?? "");
              if (!spawned && text.includes("Spawn the reviewer")) {
                spawned = true;
                return fauxAssistantMessage(
                  [
                    fauxToolCall("codemode", {
                      code: 'return await tools.pi__subagents__tools__spawn({ name: "reviewer", task: "Review the wording" });',
                    }),
                  ],
                  { stopReason: "toolUse" },
                );
              }
              return fauxAssistantMessage("The review is complete.");
            }),
          );
          const result = await worker.ask("Spawn the reviewer", context);
          assert.equal(result.status, "done");
          const reviewer = await beforeTimeout(
            found.promise,
            "Helper was not registered",
          );
          assert.notEqual(reviewer.conversation, "1");
          const harness = await worker.harness(context);
          const helper = await harness.durable.conversation(
            conversationId(reviewer.conversation as ConversationKey),
            context,
          );
          assert.ok(helper, JSON.stringify(worker.results()));
          let answered = false;
          for (let attempt = 0; attempt < 30; attempt++) {
            const page = await helper.entries(
              { order: "ascending" },
              100,
              undefined,
              context,
            );
            if (
              JSON.stringify(page.items).includes("The review is complete.")
            ) {
              answered = true;
              break;
            }
            await setTimeout(100);
          }
          assert.ok(answered, "The real helper did not answer");
          const entered = Promise.withResolvers<void>();
          const release =
            Promise.withResolvers<ReturnType<typeof fauxAssistantMessage>>();
          worker.respond([
            (_request, options) => {
              options?.signal?.addEventListener(
                "abort",
                () => {
                  release.resolve(fauxAssistantMessage("Done"));
                },
                { once: true },
              );
              entered.resolve();
              return release.promise;
            },
          ]);
          const stopped = Promise.withResolvers<string>();
          const watched = await harness.durable.observeConversation(
            conversationId(reviewer.conversation as ConversationKey),
            {
              advance: (call) => {
                if (call.kind !== "value") return;
                const reason = conversationFailure(call.value);
                if (reason) stopped.resolve(reason);
              },
              end: () => {},
            },
            context,
          );
          try {
            await harness.submit(
              reviewer.conversation as ConversationKey,
              {
                text: "Review again",
                requestId: randomUUID(),
                author: {
                  kind: "person",
                  person: person.person,
                  name: person.name,
                },
              },
              context,
            );
            await beforeTimeout(
              entered.promise,
              "Helper did not start its second run",
            );
            await helper.abort(context);
            const reason = await beforeTimeout(
              stopped.promise,
              "Helper did not publish its stop",
            );
            assert.equal(reason, "aborted");
          } finally {
            release.resolve(fauxAssistantMessage("Done"));
            watched.detach();
          }
        } finally {
          shelf();
        }
      } finally {
        await client.close(context);
      }
    } finally {
      await worker.close(context);
    }
  } finally {
    await server.close(context);
  }
});
