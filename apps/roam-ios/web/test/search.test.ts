import assert from "node:assert/strict";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as context,
  PI_WORKSPACE,
  Workspace,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
  owner,
  TEST_MODEL_PROVIDER,
  testHarness,
  testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage } from "@earendil-works/pi-roam/v1/worker";
import { searchRoam } from "../src/search.ts";

const searchPlugin = fileURLToPath(
  new URL(
    "../../node_modules/@earendil-works/pi-roam/plugins/search/",
    import.meta.url,
  ),
);

it("finds indexed messages and their real conversation and entry anchors on Roam", async () => {
  const server = await testServer(
    { plugins: [TEST_MODEL_PROVIDER], bases: "installed" },
    context,
  );
  try {
    const worker = await testHarness(
      server,
      { plugins: [searchPlugin], settings: "agent thing" },
      context,
    );
    try {
      const person = await owner(server, context);
      worker.respond([fauxAssistantMessage("The lapwing clocks the tide.")]);
      const answer = await worker.ask("Watch the lapwing", context);
      assert.equal(answer.status, "done");
      const client = await server.client(person, context);
      try {
        for (let attempt = 0; attempt < 30; attempt++) {
          const result = await searchRoam(
            client,
            undefined,
            "lapwing",
            context,
          );
          assert.deepEqual(result.unavailable, []);
          if (result.messages.length < 2) {
            await setTimeout(100);
            continue;
          }
          assert.ok(
            result.messages.every(
              ({ session, conversation, entry }) =>
                session === worker.session && conversation === "1" && entry > 0,
            ),
          );
          assert.ok(
            result.messages.some(({ text }) =>
              text.includes("Watch the lapwing"),
            ),
          );
          assert.ok(
            result.messages.some(({ text }) =>
              text.includes("clocks the tide"),
            ),
          );
          return;
        }
        assert.fail("The worker did not index both messages");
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

it("searches the selected project's configured folder on Roam", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "roam-ios-search-"));
  try {
    const folder = await realpath(tmp);
    const path = join(folder, "clock.test.ts");
    await writeFile(path, "export const clock = 0;");
    const server = await testServer({ bases: "installed" }, context);
    try {
      const person = await owner(server, context);
      const client = await server.client(person, context);
      try {
        const pi = await client.get(
          Workspace,
          { workspace: PI_WORKSPACE },
          context,
        );
        const maker = withTicks<typeof Workspace, ["make"]>(pi, "make");
        assert.ok(maker);
        const project = await maker.makeWorkspace(
          { kind: Project.name, name: "Webshop", input: { folder } },
          context,
        );
        const found = await searchRoam(
          client,
          project.workspace,
          "clock",
          context,
        );
        assert.deepEqual(found.unavailable, []);
        assert.ok(found.files[0]?.machine);
        assert.deepEqual(found.files, [
          {
            path,
            name: "clock.test.ts",
            folder: ".",
            machine: found.files[0].machine,
            workspace: project.workspace,
          },
        ]);
      } finally {
        await client.close(context);
      }
    } finally {
      await server.close(context);
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
