import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ArchivedPlace,
  BACKGROUND_CONTEXT as context,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import {
  ids,
  owner,
  TEST_MODEL_PROVIDER,
  testHarness,
  testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { mutateRow, readRowActions } from "../src/row-actions.ts";
import { writeReadMark } from "../src/session-marks.ts";

test("row actions update server pins, name, read position and archive placement", async () => {
  const server = await testServer(
    { bases: "installed", plugins: [TEST_MODEL_PROVIDER] },
    context,
  );
  try {
    const worker = await testHarness(
      server,
      { settings: "agent thing", plugins: [] },
      context,
    );
    try {
      const identity = await owner(server, context);
      const client = await server.client(identity, context);
      try {
        const id = worker.session;
        await mutateRow(client, id, "pin", "", context);
        const pinned = await readRowActions(client, id, false, context);
        assert.equal(pinned.pinned, true);
        await mutateRow(client, id, "unpin", "", context);
        const unpinned = await readRowActions(client, id, false, context);
        assert.equal(unpinned.pinned, false);
        await mutateRow(client, id, "rename", "Renamed", context);
        const place = await client.get(Workspace, { workspace: id }, context);
        assert.equal(place.info.value.name, "Renamed");
        const parent = place.info.value.parent;
        assert.ok(parent);
        await writeReadMark(client, id, ids.epochMs(100), context);
        const container = await client.get(
          Workspace,
          { workspace: parent },
          context,
        );
        const watch = await container.children.watch(context);
        try {
          const row = watch.value.rows.find(
            ({ workspace }) => workspace === id,
          );
          assert.equal(row?.presence.kind, "present");
          assert.equal(row.presence.marks[ReadAt.name], 100);
          await assert.rejects(
            writeReadMark(client, id, ids.epochMs(0), context),
            /only rises/,
          );
        } finally {
          await watch.stop();
        }
        await mutateRow(client, id, "archive", "", context);
        const archive = await client.get(
          ArchivedPlace,
          { workspace: id },
          context,
        );
        assert.equal(archive.parent.value, parent);
        await mutateRow(client, id, "restore", "", context);
        const restored = await client.get(
          Workspace,
          { workspace: id },
          context,
        );
        assert.equal(restored.info.value.parent, parent);
        await mutateRow(client, id, "delete", "", context);
        await assert.rejects(client.get(Workspace, { workspace: id }, context));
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
